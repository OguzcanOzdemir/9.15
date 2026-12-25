import { Quaternion, Raycaster, Vector2, Vector3, type Texture } from 'three';
import { Character, type Look } from '../actors/character';
import { Keeper, Kicker, WallMan } from '../actors/players';
import { HOME, RIVALS } from '../actors/teams';
import type { Game } from '../core/game';
import { RUNUP } from '../core/strike';
import type { BallSkin } from '../core/progress';
import { BALL_R } from '../physics/constants';
import type { Setup } from '../physics/setup';
import { clamp } from '../physics/vec';
import { FIRE } from '../core/scoring';
import { sampleFlight, type Flight, type FlightEvent } from '../physics/simulate';
import type { Assets } from './assets';
import { makeBallMesh, type BallView } from './ball';
import { CameraRig } from './camera';
import { makeGoal, type Goal } from './goal';
import { ShotGuide } from './guide';
import { makeConfetti, makeWind, Particles, Target, Trail } from './juice';
import { makePitch, type Pitch } from './pitch';
import { makeStadium, type Stadium } from './stadium';
import type { Stage } from './stage';

const NUMBERS = [5, 8, 6, 9, 4, 3];
/** Bir rakibin kaldığı atış sayısı */
const STAY = 5;

/** Bütün sahne: tek bir "atış zamanı"ndan her şeyin duruşunu üretir. */
export class World {
  readonly ball: BallView;
  readonly rig: CameraRig;
  private readonly pitch: Pitch;
  private readonly goal: Goal;
  private readonly stadium: Stadium;
  private readonly kicker: Kicker;
  private readonly wall: WallMan[];
  private readonly keeper: Keeper;
  private readonly guide = new ShotGuide();
  private readonly target = new Target();
  private readonly trail = new Trail();
  private readonly confetti: ReturnType<typeof makeConfetti>;
  private readonly wind = makeWind();
  private readonly bits: Particles;
  private clock = 0;
  private flight: Flight | null = null;
  private readonly at = { p: { x: 0, y: BALL_R, z: 20 }, q: [0, 0, 0, 1] as [number, number, number, number] };
  private readonly spinRest = new Quaternion();
  private hype = 0;
  private hypeTo = 0;
  private yaw = 0;
  /** Mercek durumları: hız, zaman bükme ve çarpma */
  private rush = 0;
  private bend = 0;
  private jolt = 0;
  private party = 0;
  private partyTint = '#d8ff3e';
  private ember = 0;
  private readonly ray = new Raycaster();
  /** Sahadaki rakip ve bu oyunun ilk rakibi */
  private rival = 0;
  private first = -1;
  /** Sıradaki rakibin önceden dikilen formaları */
  private readonly sewn = new Map<number, Texture>();
  private sewnFor = -1;

  constructor(private readonly stage: Stage, assets: Assets, private readonly calm: boolean) {
    const { scene, q } = stage;
    this.pitch = makePitch(assets.texture('grass'), assets.texture('grass-normal'), q.tufts);
    this.goal = makeGoal();
    this.stadium = makeStadium(q.crowd);
    this.ball = makeBallMesh(q.name === 'low' ? 512 : 1024);
    scene.add(this.pitch.group, this.goal.group, this.stadium.group, this.ball.mesh);
    this.kicker = new Kicker(new Character(assets, 'c', { ...HOME, number: 10 }));
    const looks: Look[] = ['b', 'a', 'c', 'b', 'a', 'c'];
    this.wall = looks.map((l, i) => new WallMan(new Character(assets, l, { ...RIVALS[0]!.team, number: NUMBERS[i]! }, 512)));
    this.keeper = new Keeper(new Character(assets, 'keeper', { ...RIVALS[0]!.keeper, number: 1 }));
    scene.add(this.kicker.c.group, this.keeper.c.group, ...this.wall.map((w) => w.c.group));
    this.confetti = makeConfetti(calm ? 0 : q.name === 'low' ? 120 : 260);
    this.bits = new Particles(q.particles);
    scene.add(this.guide.group, this.target.mesh, this.trail.mesh, this.confetti.mesh, this.wind.mesh, this.bits.points);
    this.rig = new CameraRig(stage.camera, calm);
    this.stadium.away(RIVALS[0]!.fans);
  }

  dress(skin: BallSkin): void {
    this.ball.dress(skin);
    this.trail.dress(skin.trail);
    this.partyTint = skin.trail;
  }

  /** Topun ekrandaki yeri, piksel */
  /** Topun ekrandaki yeri ve yarıçapı, piksel */
  ballOnScreen(): { x: number; y: number; r: number } {
    const { camera } = this.stage;
    const b = this.ball.mesh.position;
    const r = (BALL_R * innerHeight) / (2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.distanceTo(b));
    const p = b.clone().project(camera);
    return { r, x: (p.x * 0.5 + 0.5) * innerWidth, y: (0.5 - p.y * 0.5) * innerHeight };
  }

  /** Ekrandaki noktanın kale düzlemindeki karşılığı. Kalenin önüne, yere düşen nokta topun oradan geçip gideceği yere uzatılır. */
  goalPoint(px: number, py: number): { x: number; y: number } | null {
    const { x, z } = this.at.p;
    this.ray.setFromCamera(new Vector2((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2), this.stage.camera);
    const { origin: o, direction: d } = this.ray.ray;
    if (d.z > -0.01) return null;
    const k = -o.z / d.z;
    const y = o.y + d.y * k;
    if (y >= 0.12) return { x: o.x + d.x * k, y };
    const g = -o.y / d.y;
    const gz = o.z + d.z * g;
    if (z - gz < 1.2) return null;
    return { x: x + ((o.x + d.x * g - x) * z) / (z - gz), y: 0.1 };
  }

  /** i. oyuncunun (altıncı: kaleci) o rakipteki forması */
  private sew(rival: number, i: number): Texture {
    if (this.sewnFor !== rival) {
      for (const t of this.sewn.values()) t.dispose();
      this.sewn.clear();
      this.sewnFor = rival;
    }
    let t = this.sewn.get(i);
    if (!t) {
      const r = RIVALS[rival]!;
      const man = this.wall[i];
      t = man ? man.c.sew({ ...r.team, number: NUMBERS[i]! }) : this.keeper.c.sew({ ...r.keeper, number: 1 });
      this.stage.renderer.initTexture(t);
      this.sewn.set(i, t);
    }
    return t;
  }

  /** Her oyun başka rakiple başlar, her beş atışta rakip değişir. Formalar takılma olmasın diye atış atış hazırlanır. */
  private meet(index: number): void {
    if (index === 0) this.first++;
    const n = RIVALS.length;
    const now = (Math.max(0, this.first) + Math.floor(index / STAY)) % n;
    if (now !== this.rival) {
      this.wall.forEach((w, i) => w.c.wear(this.sew(now, i)));
      this.keeper.c.wear(this.sew(now, this.wall.length));
      // Giyilen dokular artık oyuncuların malıdır
      this.sewn.clear();
      this.rival = now;
      this.stadium.away(RIVALS[now]!.fans);
    }
    const next = (now + 1) % n;
    const step = index % STAY;
    for (let i = 0; i <= this.wall.length; i++) if (i % STAY === step) this.sew(next, i);
  }

  setSetup(s: Setup): void {
    this.flight = null;
    this.meet(s.index);
    this.pitch.setup(s);
    this.stage.focus(s.ball);
    this.keeper.place(s);
    this.target.setup(s);
    this.wall.forEach((w, i) => w.place(s, i));
    this.goal.net.reset();
    this.at.p = { x: s.ball.x, y: BALL_R, z: s.ball.z };
    this.spinRest.setFromAxisAngle(new Vector3(0.4, 0.8, 0.45).normalize(), (s.seed % 628) / 100);
    this.hypeTo = 0.16;
    this.party = 0;
    this.rig.snap();
  }

  shoot(f: Flight): void {
    this.flight = f;
    this.yaw = f.shot.yaw;
    this.hypeTo = 0.45;
  }

  startReplay(f: Flight): void {
    this.goal.net.reset();
    this.rig.chooseReplay(f);
  }

  /** Çarpma anlarının görüntüsü: çim, kıvılcım, sarsıntı */
  impact(e: FlightEvent, replay: boolean, fire: boolean, sweet = false): void {
    const k = Math.min(1, e.speed / 30);
    const back = { x: 0, y: 0.6, z: 0.5 };
    if (e.type === 'kick') {
      this.bits.burst('grass', e.p, 46, { x: -e.p.x / 40, y: 0.8, z: -0.7 });
      if (fire) this.bits.burst('spark', e.p, 30, back, '#ff8a2a');
      if (sweet) this.bits.burst('spark', e.p, 44, back, '#d8ff3e');
      if (!replay) this.rig.kick((sweet ? 0.07 : 0.03) + 0.04 * k, (sweet ? 9 : 5) * k);
      if (sweet && !replay) this.jolt = 0.7;
      this.rush = 1;
    } else if (e.type === 'post') {
      this.bits.burst('spark', e.p, 60, back);
      this.rig.kick(0.09, 3);
      this.jolt = 1;
    } else if (e.type === 'wall' || e.type === 'keeper') {
      this.bits.burst('hit', e.p, 14, back, '#cfe6ff');
      this.rig.kick(0.03);
    } else if (e.type === 'goal') {
      this.bits.burst('spark', e.p, fire ? 70 : 36, { x: 0, y: 0.5, z: 0.7 }, fire ? '#ff8a2a' : this.partyTint);
      this.rig.kick(0.07, 4);
      this.jolt = 0.8;
      this.cheer(1);
      this.party = 1;
    } else if (e.type === 'ground' && e.speed > 3) this.bits.burst('grass', e.p, 8);
  }

  scoreboard(big: string, small: string): void {
    this.stadium.board(big, small);
  }

  celebrate(bullseye: boolean): void {
    this.confetti.fire(this.clock);
    if (bullseye) this.target.hit(this.clock);
  }

  cheer(level: number): void {
    this.hypeTo = level;
  }

  /** dt gerçek zaman, sdt sahne zamanı (ağır çekimde daha küçük) */
  update(game: Game, dt: number, sdt: number, clock: number): void {
    const { phase, setup, t } = game;
    this.clock = clock;
    const f = this.flight;
    const ball = this.ball.mesh;
    const eye = this.stage.camera.position;
    if (f && t >= 0) sampleFlight(f, t, this.at);
    else {
      this.at.p = { x: setup.ball.x, y: BALL_R, z: setup.ball.z };
      this.at.q = [0, 0, 0, 1];
    }
    const { p, q } = this.at;
    ball.position.set(p.x, p.y, p.z);
    ball.quaternion.set(...q).multiply(this.spinRest);

    // Çizim sürerken oyuncu gövdesini nişana çevirir
    const aimX = game.stroke ? game.stroke.x : 0;
    const want = Math.atan2(aimX - setup.ball.x, setup.ball.z) - Math.atan2(-setup.ball.x, setup.ball.z);
    if (!f) this.yaw += (want - this.yaw) * (1 - Math.exp(-dt * 12));
    this.kicker.place(setup, this.yaw);
    const scored = !!f && f.outcome === 'goal' && t > f.decided;
    if (f && t > -RUNUP) this.kicker.update(t, clock, scored || phase === 'replay');
    else this.kicker.idle(clock);
    // Kamera topun peşine takılırken vuranın içinden geçmez
    const k = this.kicker.c.group;
    k.visible = !f || t < 0.12 || Math.hypot(eye.x - k.position.x, eye.z - k.position.z) > 5;
    const pre = f ? t : -9;
    for (const w of this.wall) w.update(pre, clock, ball.position, eye);
    // Kaleci nereye atlayacağına uçuş sırasında karar verir
    if (f) this.keeper.follow(f.keeper);
    this.keeper.update(pre, clock, ball.position);
    this.goal.net.update(sdt, p);

    this.guide.update(phase === 'aim' ? game.preview : null, game.stroke?.power ?? 0, setup.skill, clock, eye);
    this.target.update(clock, f ? f.age + t : game.age);
    const fire = game.fire || (phase === 'replay' && game.streak > FIRE);
    this.trail.update(f, t, fire, clock, eye);
    this.confetti.update(clock);
    this.wind.update(clock, setup.wind);
    if (fire && f && t > 0 && t < f.decided && sdt > 0) {
      this.ember += sdt * 130;
      const n = Math.floor(this.ember);
      this.ember -= n;
      // Korlar topun bu karede geçtiği yola eşit dağılır
      const spot = { p: { x: 0, y: 0, z: 0 }, q: [0, 0, 0, 1] as typeof this.at.q };
      for (let i = 0; i < n; i++) {
        sampleFlight(f, Math.max(0, t - (sdt * i) / n), spot);
        this.bits.burst('ember', spot.p, 1);
      }
    }
    this.bits.update(sdt);
    this.hype += (this.hypeTo - this.hype) * (1 - Math.exp(-dt * 3));
    this.stadium.update(clock, this.hype);
    this.party = Math.max(0, this.party - dt * 0.5);
    this.stadium.party(Math.min(1, this.party * 2), fire ? '#ff5a1f' : this.partyTint);
    this.pitch.update(clock);
    this.rig.update({ phase, setup, t, ball: ball.position, bending: game.bending, scored }, dt, clock);

    // Mercek: uçuşta hız, bükmede ağır zaman, çarpmada renk saçılması
    const flying = phase === 'flight' && !!f && t < f.decided && !game.bending;
    this.rush += ((flying ? 0.45 : 0) - this.rush) * (1 - Math.exp(-dt * 6));
    this.bend += ((game.bending ? 1 : 0) - this.bend) * (1 - Math.exp(-dt * 14));
    this.jolt *= Math.exp(-dt * 6);
    const c = ball.position.clone().project(this.stage.camera);
    const calm = this.calm ? 0 : 1;
    this.stage.lens.set(this.rush * calm, this.bend, this.jolt * calm, { x: clamp(c.x * 0.5 + 0.5, 0.2, 0.8), y: clamp(c.y * 0.5 + 0.5, 0.2, 0.8) });
  }

  resize(): void {
    this.bits.resize(this.stage.renderer.domElement.height);
  }
}
