import { Quaternion, Vector3 } from 'three';
import { RUNUP } from '../core/game';
import { JUMP_TIME, TAKEOFF, jumpHeight } from '../physics/bodies';
import { HIP_READY, keeperPose, type KeeperPlan } from '../physics/keeper';
import { makeRng, range } from '../physics/rng';
import type { Setup } from '../physics/setup';
import { clamp, smooth } from '../physics/vec';
import type { Character } from './character';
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

/** Frikiği kullanan oyuncu */
export class Kicker {
  private readonly from: number;
  private readonly contact: number;
  private readonly rate: number;

  constructor(readonly c: Character) {
    this.contact = c.clips.info.kick!.contact!;
    this.from = this.contact - 52;
    this.rate = (this.contact - this.from) / FPS / RUNUP;
  }

  place(setup: Setup, yaw: number): void {
    const { x, z } = setup.ball;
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
    rig.copy(temp);
    rig.fk();
    void group;
    lookAt(rig, V(0, 1.2, 14), 0.7);
    rig.apply();
  }

  /** t: temasa göre zaman (negatif = koşu) */
  update(t: number, clock: number, happy: boolean): void {
    const { rig, temp, clips } = this.c;
    const f = t < 0 ? this.contact + t * FPS * this.rate : this.contact + t * FPS;
    const last = clips.info.kick!.frames - 1;
    if (f <= last) {
      clips.sample('kick', f, rig);
      const w = 1 - smooth(-RUNUP, -RUNUP + 0.12, t);
      if (w > 0) {
        const root = rig.root.clone();
        clips.sample('idle2', clock * FPS, temp, true);
        temp.root.set(root.x, temp.root.y, root.z);
        rig.blend(temp, w);
      }
      rig.fk();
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

  /** eye: kamera; topu kovalarken barajın içinden geçerse önünü kapatan oyuncu gizlenir */
  update(t: number, clock: number, ball: Vector3, eye: Vector3): void {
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
      const w = smooth(-0.35 - TAKEOFF, -0.12 - TAKEOFF, a) * (1 - smooth(JUMP_TIME + 0.45, JUMP_TIME + 0.8, a));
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
    lookAt(rig, b, 0.75);
    rig.apply();
  }
}

/** Kaleci: duruşu fizikteki planla birebir aynı */
export class Keeper {
  private plan: KeeperPlan | null = null;
  private home = { x: 0, z: 0 };

  constructor(readonly c: Character) {}

  place(setup: Setup): void {
    this.home = setup.keeper;
    this.plan = null;
    this.c.place(0, 0, 0);
  }

  follow(plan: KeeperPlan): void {
    this.plan = plan;
  }

  update(t: number, clock: number, ball: Vector3): void {
    const { rig, clips } = this.c;
    const k = this.plan && keeperPose(this.plan, t);
    const active = this.plan ? smooth(this.plan.react - 0.06, this.plan.react + 0.14, t) : 0;
    const { x, z } = this.home;
    // Hazır duruş: parmak uçlarında yaylanır
    clips.sample('ready', 80, rig);
    const bob = Math.sin(clock * 5.2) * 0.018 + Math.sin(clock * 2.1) * 0.012;
    const sway = Math.sin(clock * 1.7) * 0.05;
    rig.root.set(x + sway, HIP_READY - 0.02 + bob, z);
    rig.fk();
    const ground = 0.095;
    const plant = { L: V(x + 0.34, ground, z + 0.02), R: V(x - 0.34, ground, z + 0.02) };
    const restHands = { L: V(x + sway + 0.42, 0.98 + bob, z + 0.42), R: V(x + sway - 0.42, 0.98 + bob, z + 0.42) };

    if (k && active > 0) {
      const lean = new Quaternion().setFromAxisAngle(V(0, 0, 1), -k.side * k.tilt);
      // Uzandıkça gövde doğrulur, göğüs topa döner
      const open = new Quaternion().setFromAxisAngle(Y, k.side * 0.35 * k.reach);
      const crouch = new Quaternion().setFromAxisAngle(V(1, 0, 0), 0.35 * (1 - k.reach));
      const want = lean.multiply(open).multiply(crouch);
      rig.root.lerp(V(k.hip.x, k.hip.y, k.hip.z), active);
      rig.local[0]!.slerp(want, active);
      for (const b of ['spine', 'chest', 'upperChest', 'neck']) {
        const q = rig.local[Rig.id(b)]!;
        q.slerp(new Quaternion().setFromAxisAngle(V(0, 0, 1), -k.side * 0.09 * k.reach * (1 - k.down)), active * k.reach);
      }
      rig.fk();
    }
    const up = V(0, 1, 0).applyQuaternion(rig.world[0]!);
    const right = V(1, 0, 0).applyQuaternion(rig.world[0]!);
    const hip = rig.pos[0]!;
    // Bacaklar: iten ayak yerde kalır, sonra gövdenin arkasından gelir
    for (const s of ['L', 'R'] as const) {
      const sg = s === 'L' ? 1 : -1;
      const target = plant[s].clone();
      let pole = V(sg * 0.35, 0.1, 1);
      if (k && k.side !== 0) {
        const outer = sg === k.side; // dalış yönündeki bacak
        const trail = hip.clone().addScaledVector(up, outer ? -0.52 : -0.84).addScaledVector(right, sg * 0.14);
        trail.z += outer ? 0.22 : -0.12;
        trail.y = Math.max(0.1, trail.y);
        const leave = outer ? smooth(0.15, 0.5, k.reach) : smooth(0.62, 0.98, k.reach);
        target.lerp(trail, leave * active);
        pole = V(sg * 0.2, 0.1, 1).lerp(V(k.side * 0.5, 0.4, 0.9), leave);
      } else if (k) {
        target.x += (hip.x - x) * 0.85 * active;
      }
      rig.limb('leg', s, target, pole);
      // Ayak tabanı yere paralel
      const foot = Rig.id('foot' + s);
      const level = new Quaternion().setFromAxisAngle(Y, sg * 0.35);
      const flat = k && k.side !== 0 ? 1 - smooth(0.4, 0.9, k.reach) * active : 1;
      rig.setWorld(foot, rig.world[foot]!.clone().slerp(level, flat));
      rig.fk(foot);
      const hand = restHands[s];
      if (k) hand.lerp(s === 'L' ? V(k.handR.x, k.handR.y, k.handR.z) : V(k.handL.x, k.handL.y, k.handL.z), active);
      rig.limb('arm', s, hand, V(sg * 0.7, -0.6, -0.3));
      this.palm(s, k ? k.reach * active : 0);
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
