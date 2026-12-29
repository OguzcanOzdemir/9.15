import { Matrix4, Quaternion, Sphere, Vector3, type Frustum } from 'three';
import { RUNUP } from '../core/game';
import { JUMP_TIME, TAKEOFF, jumpHeight } from '../physics/bodies';
import { along, at, J, joints, shape, type Frame, type Joints } from '../physics/body';
import { stance } from '../physics/keeper';
import { makeRng, range } from '../physics/rng';
import type { Setup } from '../physics/setup';
import { sampleKeeper, type Flight } from '../physics/simulate';
import { clamp, lerp, smooth, sub, type Vec3 } from '../physics/vec';
import type { Character } from './character';
import { dodge, fadeIn, RUN_SPEED, spotAt, type Spot } from './field';
import { arms, gait, lift, plant, put, settle, travel, type Mood } from './moves';
import { KEEPER } from './efsane';
import { ACTS, cheer, gatherAt, matePose, partyPose, partyRun, sizeOf, turnIn, watch, type Party, type Cheer } from './party';
import { Rig } from './rig';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const Y = V(0, 1, 0);
const FPS = 60;
const HEAD = Rig.id('head');

/** Başı, model uzayındaki bir noktaya çevirir (boyun sınırı içinde). */
function lookAt(rig: Rig, target: Vector3, w = 0.8): void {
  const p = rig.pos[HEAD]!;
  const fwd = V(0, 0, 1).applyQuaternion(rig.world[HEAD]!);
  const d = target.clone().sub(p).normalize();
  const q = new Quaternion().setFromUnitVectors(fwd, d);
  const a = 2 * Math.acos(clamp(q.w, -1, 1));
  if (a < 1e-3) return;
  const lim = Math.min(1, 1.05 / a) * w;
  const half = new Quaternion().slerp(q, lim / 2);
  const neck = Rig.id('neck');
  rig.setWorld(neck, half.clone().multiply(rig.world[neck]!));
  rig.fk(neck);
  rig.setWorld(HEAD, half.multiply(rig.world[HEAD]!));
  rig.fk(HEAD);
}

/** Golcünün sevinci: s, golden beri geçen süre; yaw, koştuğu yön (dünya) */
export interface Celebration {
  /** Sahne belli bir yerde kurulacaksa orası */
  at?: { x: number; z: number };
  kind: Party;
  s: number;
  decided: number;
  yaw: number;
}
/** Açılışta saha kenarından koşarak yerini alır. Oyuncunun o anki duruşu varacağı yerdir; way: koştuğu yön (±x). */
export function arrive(c: Character, way: number, s: number): void {
  const { rig, temp, group } = c;
  const D = 11;
  const { d, v, p } = travel(D, 6.2, s + 0.55);
  if (D - d < 1e-3) return;
  const turn = (way * Math.PI) / 2 - group.rotation.y;
  rig.root.add(V(way * (d - D), 0, 0).applyAxisAngle(Y, -group.rotation.y));
  gait(temp, p, v);
  put(temp, rig.root.x, rig.root.z, Math.atan2(Math.sin(turn), Math.cos(turn)));
  rig.blend(temp, smooth(0.15, 1.6, v));
  rig.apply();
}

export function boneAt(c: Character, name: string, off?: Vector3): Vector3 {
  c.group.updateMatrixWorld(true);
  return c.rig.bones[Rig.id(name)]!.localToWorld(off ? off.clone() : V(0, 0, 0));
}

export interface Star {
  x: number;
  z: number;
  yaw: number;
  /** Sahne sabit bir yerde kurulu: kimse koşarak gelmez */
  still?: boolean;
}

/** Topa geliş hareketinin süresi ve ayağın gerili beklediği an, temasa göre s */
const APPROACH = 0.58;
const COCKED = -0.12;

/** Frikiği kullanan oyuncu */
export class Kicker {
  private readonly from: number;
  private readonly contact: number;
  private readonly rate: number;
  /** 0 bekliyor, 1 ayağı gerili */
  private wind = 0;
  /** Dik ekranda kadraja girsin diye topa bu kadar yakın bekler, m; koşarken gerçek yoluna döner */
  shift = 0;
  /** Kamera topun çevresinde dönünce topu kapatmasın diye beklediği yer de döner, radyan; koşarken gerçek yoluna döner */
  turn = 0;

  constructor(readonly c: Character) {
    this.contact = c.clips.info.kick!.contact!;
    this.from = this.contact - 52;
    this.rate = (this.contact - this.from) / FPS / APPROACH;
  }

  place(setup: Setup, yaw: number): void {
    const { x, z } = setup.ball;
    this.c.group.scale.setScalar(1);
    this.c.place(x, z, Math.atan2(-x, -z) - yaw);
  }

  /** Bekleme: topun gerisinde nefes alır, kaleye bakar. */
  idle(clock: number): void {
    const { rig, temp, clips, group } = this.c;
    clips.sample('kick', this.from, rig);
    const start = rig.root.clone();
    clips.sample('idle2', clock * FPS, temp, true);
    const p = temp.root;
    p.set(start.x + p.x * 0.4, p.y, start.z + p.z * 0.4);
    this.aside(p, 1);
    rig.copy(temp);
    rig.fk();
    void group;
    lookAt(rig, V(0, 1.2, 14), 0.7);
    rig.apply();
  }

  /** Beklediği yer; k: koştukça 1'den 0'a iner */
  private aside(p: Vector3, k: number): void {
    const x = p.x - this.shift * k;
    const [sin, cos] = [Math.sin(this.turn * k), Math.cos(this.turn * k)];
    p.set(x * cos - p.z * sin, p.y, p.z * cos + x * sin);
  }

  /** Hareket yakalamanın üstüne gerçek bir şutun geriniş ve savruluşu eklenir. */
  private swing(t: number): void {
    const { rig } = this.c;
    const back = smooth(-0.2, -0.09, t) * (1 - smooth(-0.07, -0.015, t));
    const through = smooth(0.0, 0.13, t) * (1 - smooth(0.24, 0.6, t));
    if (back < 0.01 && through < 0.01) return;
    const X = V(1, 0, 0);
    // Gövde önce geriye yaylanır, sonra topun üstüne kapanır ve kalça döner
    rig.turn('spine', X, -0.22 * back + 0.2 * through);
    rig.turn('hips', Y, -0.18 * back + 0.3 * through);
    const hip = rig.pos[Rig.id('upperLegR')]!;
    if (back > 0) rig.limb('leg', 'R', V(hip.x - 0.12, 0.62, hip.z - 0.62), V(-0.1, -0.2, 1), back * 0.75);
    if (through > 0) rig.limb('leg', 'R', V(hip.x + 0.2, 0.55, hip.z + 0.84), V(0, 0.8, 1), through * 0.85);
    // Karşı kol dengelemek için açılır
    const arm = rig.pos[Rig.id('upperArmL')]!;
    const k = Math.max(back, through * 0.8);
    rig.limb('arm', 'L', V(arm.x + 0.46, arm.y + 0.08 + 0.1 * back, arm.z - 0.12 * back + 0.3 * through), V(0.3, -0.6, -0.6), k);
  }

  /** Nişan sırasında: parmak topa değince topa girer ve ayağını gerer, çizim bitene dek öyle süzülür. */
  aim(armed: boolean, dt: number, clock: number): void {
    this.wind += ((armed ? 1 : 0) - this.wind) * (1 - Math.exp(-dt * (armed ? 24 : 6)));
    if (this.wind < 0.01) return this.idle(clock);
    this.pose(this.cocked(clock), clock, false);
  }

  private cocked(clock: number): number {
    return -APPROACH + (APPROACH + COCKED) * this.wind + 0.008 * Math.sin(clock * 2.6) * this.wind;
  }

  /** Bir kemiğin dünyadaki yeri; off: kemiğin kendi eksenlerinde kayma */
  bone(name: string, off?: Vector3): Vector3 {
    return boneAt(this.c, name, off);
  }

  /** Sağ elinin parmak uçları, dünyada */
  fingers(): Vector3 {
    const { rig, group } = this.c;
    group.updateMatrixWorld(true);
    const hand = Rig.id('handR');
    return rig.bones[hand]!.localToWorld(rig.offset[hand]!.clone().setLength(0.09));
  }

  /** Golcünün s anında bulunacağı yer */
  star(p: Celebration, s = p.s): Star {
    if (p.at) return { ...p.at, yaw: p.yaw, still: true };
    const { group, clips, temp } = this.c;
    const last = clips.info.kick!.frames - 1;
    clips.sample('kick', Math.min(this.contact + p.decided * FPS, last), temp);
    const at = V(temp.root.x, 0, temp.root.z).applyAxisAngle(Y, group.rotation.y).add(group.position);
    const { d } = partyRun(p.kind, s);
    return { x: at.x + Math.sin(p.yaw) * d, z: at.z + Math.cos(p.yaw) * d, yaw: p.yaw };
  }

  /** Golden sonra: vuruşun sonundan koşuya geçer ve sevincini yapar. */
  celebrate(t: number, clock: number, p: Celebration, eye: Vector3): void {
    const { rig, temp, spare, group } = this.c;
    this.wind = 0;
    this.pose(t, clock, false);
    const turn = p.yaw - group.rotation.y;
    const yaw = Math.atan2(Math.sin(turn), Math.cos(turn));
    const size = sizeOf(p.kind, p.s);
    group.scale.setScalar(size);
    const local = (x: number, z: number, y = 0) => V(x - group.position.x, y, z - group.position.z).applyAxisAngle(Y, -group.rotation.y).divideScalar(size);
    const { x, z } = this.star(p);
    const at = local(x, z);
    const spin = partyPose(spare, temp, p.kind, p.s);
    put(spare, at.x, at.z, yaw * smooth(0, 0.35, p.s) + spin);
    rig.blend(spare, smooth(0, 0.3, p.s));
    rig.fk();
    if (!spin || spin > 6.2) lookAt(rig, local(eye.x, eye.z, eye.y), lerp(0.6, ACTS[p.kind].look, smooth(0, 0.3, p.s - ACTS[p.kind].act)) * smooth(0.4, 0.8, p.s));
    rig.apply();
  }

  /** t: temasa göre zaman. Koşu payı, ayağın o an gerildiği yerden topa iner. */
  update(t: number, clock: number, happy: boolean, replay: boolean): void {
    if (t < 0 && !replay) return this.pose(this.cocked(clock) * clamp(-t / RUNUP, 0, 1), clock, happy);
    if (t >= 0) this.wind = 0;
    this.pose(t, clock, happy);
  }

  /** t: vuruş hareketinin zamanı (negatif = geliş) */
  private pose(t: number, clock: number, happy: boolean): void {
    const { rig, temp, clips } = this.c;
    const f = t < 0 ? this.contact + t * FPS * this.rate : this.contact + t * FPS;
    const last = clips.info.kick!.frames - 1;
    if (f <= last) {
      clips.sample('kick', f, rig);
      const w = 1 - smooth(-APPROACH, -APPROACH + 0.12, t);
      if (w > 0) {
        const root = rig.root.clone();
        clips.sample('idle2', clock * FPS, temp, true);
        temp.root.set(root.x, temp.root.y, root.z);
        rig.blend(temp, w);
      }
      this.aside(rig.root, 1 - smooth(-APPROACH, -0.16, t));
      rig.fk();
      this.swing(t);
      if (t > 0.45) lookAt(rig, V(0, 1.5, 20), smooth(0.45, 0.8, t) * 0.8);
      rig.apply();
      return;
    }
    clips.sample('kick', last, rig);
    const end = rig.root.clone();
    const s = (f - last) / FPS;
    const w = smooth(0, 0.35, s);
    if (happy) clips.sample('cheer', 8 + s * FPS, temp);
    else clips.sample('idle', 40 + s * FPS, temp, true);
    const base = temp.root.y;
    temp.root.set(end.x, base, end.z);
    rig.blend(temp, w);
    rig.fk();
    if (happy) {
      const up = smooth(0.1, 0.5, s);
      const wave = Math.sin(s * 11) * 0.05;
      const top = rig.pos[HEAD]!.y;
      rig.limb('arm', 'L', V(rig.pos[HEAD]!.x + 0.42 + wave, top + 0.4, rig.pos[HEAD]!.z + 0.1), V(1, 0, -0.3), up);
      rig.limb('arm', 'R', V(rig.pos[HEAD]!.x - 0.42 + wave, top + 0.4, rig.pos[HEAD]!.z + 0.1), V(-1, 0, -0.3), up);
    }
    rig.apply();
  }
}

/** Barajdaki tek oyuncu */
export class WallMan {
  private spec: Setup['wall'][number] | null = null;
  private phase = 0;
  private slot = 0;

  constructor(readonly c: Character) {}

  place(setup: Setup, i: number): void {
    const s = setup.wall[i];
    this.c.group.visible = !!s;
    this.spec = s ?? null;
    if (!s) return;
    const r = makeRng(setup.seed + i * 31);
    this.phase = range(r, 0, 400);
    this.slot = i;
    this.c.place(s.x, s.z, Math.atan2(setup.ball.x - s.x, setup.ball.z - s.z));
  }

  /** eye: kamera; topu kovalarken barajın içinden geçerse önünü kapatan oyuncu gizlenir. lost: yenen golden beri geçen süre */
  update(t: number, clock: number, ball: Vector3, eye: Vector3, lost: number): void {
    const s = this.spec;
    if (!s) return;
    this.c.group.visible = t < 0 || Math.hypot(eye.x - s.x, eye.z - s.z) > 2.3;
    const { rig, temp, clips, group } = this.c;
    clips.sample(this.slot % 2 ? 'idle' : 'idle2', clock * FPS * 0.8 + this.phase, rig, true);
    rig.straighten(0.6);
    rig.root.x *= 0.25;
    rig.root.z *= 0.25;
    const jump = clips.info.jump!;
    const tense = smooth(-0.8, -0.2, t) * (1 - smooth(1.6, 2.4, t));
    if (s.jump && t > s.delay - 0.35) {
      // Klibin havada geçen bölümü fizikteki sıçramayla aynı süreye uydurulur
      const a = t - s.delay - TAKEOFF;
      const air = (jump.landing! - jump.takeoff!) / FPS;
      const f = a < 0 ? jump.takeoff! + a * FPS * 1.15 : a < JUMP_TIME ? jump.takeoff! + (a / JUMP_TIME) * air * FPS : jump.landing! + (a - JUMP_TIME) * FPS;
      clips.sample('jump', f, temp);
      const w = smooth(-RUNUP, 0.05, t) * (1 - smooth(JUMP_TIME + 0.45, JUMP_TIME + 0.8, a));
      const h = jumpHeight(s, t);
      if (a >= 0 && a < JUMP_TIME) temp.root.y = 0.95 * temp.scale + h;
      temp.root.x = rig.root.x;
      temp.root.z = rig.root.z;
      rig.blend(temp, w);
    }
    rig.fk();
    // Eller önde birleşik
    const hip = rig.pos[0]!;
    // Gergin anda eller iyice kapanır; ağırlık tam olduğu için parmaklar kumaşa girmez
    const close = 0.1 - 0.035 * tense;
    const y = hip.y + 0.045;
    const side = V(1, 0, 0).applyQuaternion(rig.world[0]!);
    const front = V(0, 0, 1).applyQuaternion(rig.world[0]!);
    const at = (k: number) => V(hip.x, y, hip.z).addScaledVector(front, 0.245).addScaledVector(side, k);
    rig.limb('arm', 'L', at(close), V(0.9, 0.1, -0.5));
    rig.limb('arm', 'R', at(-close), V(-0.9, 0.1, -0.5));
    const b = ball.clone().sub(group.position).applyAxisAngle(Y, -group.rotation.y);
    const sad = smooth(0.15, 0.6, lost + this.slot * -0.05);
    if (sad > 0) arms(rig, this.slot % 3 ? 'bas' : 'bel', clock, sad);
    lookAt(rig, b, 0.75 * (1 - 0.7 * sad));
    rig.apply();
  }
}

const ball3 = new Sphere();
const turnTo = (a: number, b: number, k: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

/** Sahadaki öteki oyuncular: vuruşla kaleye koşar, sonuca sevinir ya da üzülür. Topa dokunmazlar. */
export class FieldMan {
  private spot: Spot | null = null;
  private flight: Flight | null = null;

  constructor(readonly c: Character, readonly home: boolean, private readonly i: number, readonly rank: number, private readonly tail: boolean) {}

  place(s: Spot | undefined): void {
    this.spot = s ?? null;
    this.flight = null;
    this.c.group.visible = !!s;
  }

  /** Ekrana girmeyen oyuncu çizilmez; pay, gölgesi görünenler için */
  cull(view: Frustum): void {
    const { group } = this.c;
    if (group.visible) group.visible = view.intersectsSphere(ball3.set(group.position.clone().setY(1), 2.2));
  }

  follow(f: Flight): void {
    this.flight = f;
    if (this.spot) this.spot = dodge(this.spot, f);
  }

  /** Golcünün hemen yanındaki: oltaya takılan */
  get first(): boolean {
    return this.home && this.rank === 0;
  }

  bone(name: string, off?: Vector3): Vector3 {
    return boneAt(this.c, name, off);
  }

  /** Ağzı, dünyada */
  mouth(): Vector3 {
    const { rig, group } = this.c;
    group.updateMatrixWorld(true);
    return rig.bones[HEAD]!.localToWorld(V(-0.05, 0.03, 0.11));
  }

  /** t: vuruştan beri geçen süre; star: golcünün duracağı yer ve sevinci (gol olduysa); cut: kamera golcüye döndü */
  update(t: number, clock: number, ball: Vector3, eye: Vector3, star: (Star & { kind: Party }) | null, cut: boolean): void {
    const { spot, i, rank, flight: f } = this;
    if (!spot) return;
    const { rig, temp, clips, group } = this.c;
    const run = spotAt(spot, t);
    let { x, z, v, p } = run;
    const s = f ? t - f.decided : -1;
    const kicked = Math.atan2(spot.tx - spot.x, spot.tz - spot.z);
    let face = Math.atan2(ball.x - x, ball.z - z);
    let way = kicked;
    let mood: Mood = 'kollar';
    let w = 0;
    let join = 0;
    /** Sevinen bacakların payı ve biçimi */
    let glad = 0;
    let how: Cheer = 'adim';
    if (star && this.home && s > 0) {
      // Golcüye koşar: başlangıcı, o anki koşusundan yumuşakça ayrılır
      const g = gatherAt(star, star.kind, rank);
      const { team, act, stop } = ACTS[star.kind];
      const from = spotAt(spot, f!.decided);
      const D = Math.hypot(g.x - from.x, g.z - from.z);
      // Kamera golcüye kesilince golcünün arkasından girerler: önünü kapatmaz, sevince yetişirler
      const far = star.still ? 0 : cut ? (team === 'hilal' || team === 'sira' || team === 'sahne' ? 2.3 + rank * 0.25 : 4.4 + rank * 0.8) : D;
      const go = travel(far, RUN_SPEED + 0.9, s - 0.05 - rank * 0.04 - (cut ? Math.max(0, act + stop - 1.6) : 0));
      const m = fadeIn(s);
      if (cut) {
        way = star.yaw - g.side * 0.45;
        x = g.x - Math.sin(way) * (far - go.d);
        z = g.z - Math.cos(way) * (far - go.d);
      } else {
        const k = D ? go.d / D : 0;
        x += (from.x + (g.x - from.x) * k - x) * m;
        z += (from.z + (g.z - from.z) * k - z) * m;
        way = turnTo(kicked, Math.atan2(g.x - from.x, g.z - from.z), m);
      }
      p += go.p;
      v += (go.v - v) * m;
      face = Math.atan2(star.x - x, star.z - z);
      const near = 1 - smooth(0.05, 1.1, far - go.d);
      if (team !== 'halka') {
        // Golcünün yanına dizilip onunla aynı hareketi yaparlar
        join = near;
        face = star.yaw - (team === 'hilal' ? g.side * turnIn(star.kind, s, rank) : 0);
        w = smooth(0.05, 0.3, s) * (1 - near);
      } else {
        const then: Mood = rank % 2 ? 'alkis' : 'kollar';
        glad = m;
        how = rank % 2 ? 'adim' : rank ? 'diz' : 'zipla';
        mood = near > 0.5 ? then : star.kind === 'ucak' ? 'kanat' : 'kollar';
        w = smooth(0.05, 0.3, s) * (mood === then && mood !== 'kollar' ? smooth(0.5, 0.9, near) : then === 'kollar' ? 1 : 1 - smooth(0.2, 0.5, near));
      }
    } else if (s > 0) {
      // Kendi takımının işine gelmeyen sonuçta elleri başında ya da belinde kalır, gelen sonuçta alkışlar
      mood = (f!.outcome === 'goal') !== this.home ? (i % 2 ? 'bas' : 'bel') : 'alkis';
      w = smooth(0.2, 0.6, s - 0.06 * i);
      glad = mood === 'alkis' ? w : 0;
    }
    const moving = smooth(0.15, 1.3, v);
    this.c.place(x, z, turnTo(face, way, moving));
    group.visible = Math.hypot(eye.x - x, eye.z - z) > (t < 0 ? 0.8 : 1.7);
    if (!group.visible) return;
    clips.sample(i % 2 ? 'idle' : 'idle2', clock * FPS * 0.85 + i * 97, rig, true);
    if (i && w < 1) {
      // Ceza sahasındakiler kaleciye benzer hafif çömelik bir duruşta tetiktedir
      clips.sample('ready', clock * FPS * 0.7 + i * 31, temp, true);
      rig.blend(temp, 0.45 * (1 - w));
    }
    rig.root.x *= 0.25;
    rig.root.z *= 0.25;
    settle(rig);
    let up = 0;
    if (glad > 0) {
      up = glad * cheer(temp, how, clock + i * 0.31);
      rig.blend(temp, glad);
    }
    if (moving > 0) {
      gait(temp, p + i * 0.26, v);
      rig.blend(temp, moving);
      // Koşudan duruşa geçerken taban ne çimin üstünde kalır ne altına girer
      if (moving < 1) plant(rig, up * (1 - moving));
    }
    if (join > 0) {
      matePose(temp, star!.kind, s, rank + 1, this.tail);
      rig.blend(temp, join);
    }
    rig.fk();
    if (join > 0) lift(rig);
    if (w > 0) arms(rig, mood, clock + i * 0.37, w);
    const low = join > 0.5 ? watch(star!.kind, s) : 1.4;
    const look = !low ? eye.clone() : star && this.home && s > 0.3 ? V(star.x, low, star.z) : ball.clone();
    lookAt(rig, look.sub(group.position).applyAxisAngle(Y, -group.rotation.y), mood === 'bas' && w > 0.5 ? 0.2 : join > 0.5 ? ACTS[star!.kind].look : 0.7);
    rig.apply();
  }
}

const three = (p: Vec3): Vector3 => V(p.x, p.y, p.z);
const M = new Matrix4();
const turnOf = (f: Frame): Quaternion => new Quaternion().setFromRotationMatrix(M.makeBasis(three(f.l), three(f.u), three(f.f)));

/** Golcünün sahnesine katılan konuk: kaleci ya da yan hakem */
export function guest(c: Character, kind: Party, at: Star, s: number, eye: Vector3, look = 0.25): void {
  c.place(at.x, at.z, at.yaw);
  matePose(c.rig, kind, s, KEEPER);
  lookAt(c.rig, eye.clone().sub(c.group.position).applyAxisAngle(Y, -at.yaw), look);
  c.rig.apply();
}

/** Kaleci: vuruştan önce kendi kendine hareket eder, sonra fizikteki gövdeyi birebir giyer */
export class Keeper {
  private home = { x: 0, z: 0 };
  private flight: Flight | null = null;
  private readonly now = joints();
  /** Vuruş anında beklerkenki duruşla fizikteki duruş arasındaki fark; hızla erir */
  private readonly rest = joints();
  private fade = 0;
  private last = 0;
  private readonly elbow = { L: V(0, -1, 0), R: V(0, -1, 0) };
  /** 0 rahat, 1 vuruşa hazır */
  private set = 0;

  constructor(readonly c: Character) {}

  place(setup: Setup): void {
    this.home = setup.keeper;
    this.flight = null;
    this.set = 0;
    this.c.place(0, 0, 0);
  }

  follow(f: Flight | null): void {
    this.flight = f;
  }

  /** Beklerken: yan adımlarla gidip gelir, arada eldivenlerini çarpar, kollarını açıp kaleyi büyütür. Vuran gerilince olduğu yere çöker. */
  private wait(clock: number): Joints {
    const calm = 1 - this.set;
    const pace = clock * 1.9;
    const cycle = clock % 6;
    const claps = cycle < 0.95 ? Math.abs(Math.sin((cycle / 0.95) * Math.PI * 2)) ** 3 : 0;
    const wide = smooth(2.6, 2.95, cycle) * (1 - smooth(4, 4.4, cycle));
    const bounce = wide * Math.abs(Math.sin(clock * 6.5)) * 0.45;
    return shape(stance(this.home, {
      sway: Math.sin(pace) * 0.24 * calm, step: Math.cos(pace) * 0.1 * calm, clap: claps * calm, wide: Math.max(wide, 0.35 * this.set) * (calm + this.set),
      hop: bounce * calm, low: -0.05 * calm + 0.012 * Math.sin(clock * 2.3),
    }));
  }

  /** t: temasa göre zaman, uçuş yoksa -9 */
  update(t: number, clock: number, dt: number, armed: boolean, ball: Vector3): void {
    const { now, rest, flight: f } = this;
    this.c.place(0, 0, 0);
    this.set += ((armed || f ? 1 : 0) - this.set) * (1 - Math.exp(-dt * 14));
    if (!f || t < 0) {
      now.set(this.wait(clock));
      this.fade = 1;
    } else {
      if (this.fade === 1 && this.last < 0) {
        sampleKeeper(f, t, rest);
        for (let i = 0; i < rest.length; i++) rest[i] = now[i]! - rest[i]!;
      } else if (t < this.last) this.fade = 0;
      sampleKeeper(f, t, now);
      this.fade = Math.min(this.fade, 1 - smooth(0, 0.2, t));
      if (this.fade > 0) for (let i = 0; i < now.length; i++) now[i]! += rest[i]! * this.fade;
    }
    this.last = t;
    this.wear(now, ball);
  }

  /** Eklem yerlerini iskelete giydirir. */
  private wear(x: Joints, ball: Vector3): void {
    const { rig } = this.c;
    const hips = turnOf(along(x, sub(at(x, J.hipL), at(x, J.hipR))));
    const chest = turnOf(along(x, sub(at(x, J.shL), at(x, J.shR))));
    for (const q of rig.local) q.identity();
    rig.root.copy(three(at(x, J.hips)));
    rig.local[0]!.copy(hips);
    rig.fk();
    // Bel, kalçayla göğüs arasındaki dönüşü omurgaya dağıtır
    for (const [name, k] of [['spine', 0.3], ['chest', 0.65], ['upperChest', 1]] as const) {
      rig.setWorld(Rig.id(name), hips.clone().slerp(chest, k));
      rig.fk();
    }
    for (const s of ['L', 'R'] as const) {
      const sg = s === 'L' ? 1 : -1;
      const hip = three(at(x, J[`hip${s}`]));
      const knee = three(at(x, J[`kn${s}`]));
      const ankle = three(at(x, J[`ft${s}`]));
      const wrist = three(at(x, J[`ha${s}`]));
      const pole = (joint: Vector3, a: Vector3, b: Vector3) => joint.clone().sub(a.clone().add(b).multiplyScalar(0.5));
      rig.limb('leg', s, ankle, pole(knee, hip, ankle));
      // Basan ayağın tabanı yere paralel, havadaki ayağın burnu uzanır
      const foot = Rig.id('foot' + s);
      const flat = smooth(0.24, 0.12, ankle.y) * smooth(0.45, 0.8, (knee.y - ankle.y) / 0.484);
      const free = rig.world[Rig.id('lowerLeg' + s)]!.clone().multiply(new Quaternion().setFromAxisAngle(V(1, 0, 0), 0.55));
      rig.setWorld(foot, free.slerp(new Quaternion().setFromAxisAngle(Y, sg * 0.3), flat));
      rig.fk(foot);
      const shoulder = three(at(x, J[`sh${s}`]));
      // Düz kolun dirseği yön bildirmez: o anda bir önceki yönünü korur
      const e = this.elbow[s];
      e.multiplyScalar(0.05).add(pole(three(at(x, J[`el${s}`])), shoulder, wrist)).normalize();
      rig.limb('arm', s, wrist, e.clone());
      this.palm(s, smooth(0.36, 0.52, wrist.distanceTo(shoulder)));
    }
    lookAt(rig, ball, 0.9);
    rig.apply();
  }

  /** Avuç içi topa bakacak şekilde eli çevirir. */
  private palm(s: 'L' | 'R', open: number): void {
    const { rig } = this.c;
    const i = Rig.id('hand' + s);
    const fore = Rig.id('foreArm' + s);
    const dir = rig.pos[i]!.clone().sub(rig.pos[fore]!).normalize();
    // Dinlenmede el (±1,-0.6,0) yönüne uzanır, avuç içeri/aşağı bakar
    const sg = s === 'L' ? 1 : -1;
    const rest = rig.offset[i]!.clone().normalize();
    const q = new Quaternion().setFromUnitVectors(rest, dir);
    const palm = V(-sg * 0.6, -0.8, 0).applyQuaternion(q);
    palm.addScaledVector(dir, -palm.dot(dir)).normalize();
    const want = V(0, 0, 1).addScaledVector(dir, -dir.z).normalize();
    const twist = new Quaternion().setFromUnitVectors(palm, want);
    rig.setWorld(i, rig.world[i]!.clone().slerp(twist.multiply(q), 0.5 + 0.5 * open));
    rig.fk(i);
  }
}
