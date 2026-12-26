import { bounce, flyStep, ground, makeBall, spinStep, type Ball } from './ball';
import { wallCapsules, type Capsule } from './bodies';
import { J, JOINTS, palmOf, partsOf, type Joints } from './body';
import {
  BALL_M, BALL_R, BAR_Y, GOAL_D, GOAL_H, GOAL_PLANE, POST_R, POST_X, RECORD_DT, RECORD_EVERY, STEP,
} from './constants';
import { Keeper, type Crossing } from './keeper';
import { makeRng } from './rng';
import type { Setup } from './setup';
import { Path, type Strike } from './strike';
import { add, clamp, dot, len, mix, scale, sub, v3, type Vec3 } from './vec';
import { hypot } from './num';

export type Outcome = 'goal' | 'saved' | 'wall' | 'post' | 'over' | 'wide' | 'short';
export type EventType = 'kick' | 'wall' | 'post' | 'keeper' | 'catch' | 'net' | 'ground' | 'goal' | 'land';

export interface FlightEvent {
  t: number;
  type: EventType;
  /** Çarpma hızı, m/s */
  speed: number;
  p: Vec3;
}

export interface Flight {
  setup: Setup;
  strike: Strike;
  /** Topun ilk çarpmaya kadarki yolu */
  path: Path;
  /** Kare başına x y z qx qy qz qw, RECORD_DT aralıkla */
  samples: Float32Array;
  frames: number;
  duration: number;
  events: FlightEvent[];
  outcome: Outcome;
  /** Sonucun belli olduğu an */
  decided: number;
  /** Topun kale düzleminden geçtiği yer (gol ya da ıska) */
  crossing: { x: number; y: number; t: number } | null;
  launchSpeed: number;
  /** Kare başına kalecinin eklemleri (x y z), topla aynı aralıkla */
  keeper: Float32Array;
  /** Barajın ayakları altından geçti */
  under: boolean;
  /** Kalecinin elinin topa en çok yaklaştığı an ve aradaki boşluk, m */
  tip: { gap: number; t: number };
  /** Uçuş başlarken hedefin yaşı; gezen hedefin yeri bununla bulunur */
  age: number;
}

const POSTS: Capsule[] = [
  { a: v3(-POST_X, 0, -POST_R), b: v3(-POST_X, BAR_Y, -POST_R) },
  { a: v3(POST_X, 0, -POST_R), b: v3(POST_X, BAR_Y, -POST_R) },
  { a: v3(-POST_X, BAR_Y, -POST_R), b: v3(POST_X, BAR_Y, -POST_R) },
].map((c) => ({ ...c, r: POST_R, v: v3(), e: 0.68, mu: 0.25, tag: 'post' as const }));

/** Topa çarparsa çarpma hızını döndürür. */
export function hitCapsule(b: Ball, c: Capsule): number {
  const ab = sub(c.b, c.a);
  const l2 = dot(ab, ab);
  const t = l2 > 0 ? clamp(dot(sub(b.p, c.a), ab) / l2, 0, 1) : 0;
  const q = add(c.a, ab, t);
  const d = sub(b.p, q);
  const dist = len(d);
  const R = c.r + BALL_R;
  if (dist >= R || dist < 1e-6) return 0;
  const n = scale(d, 1 / dist);
  b.p = add(q, n, R);
  return bounce(b, n, c.v, c.e, c.mu);
}

/** File panelleri: yay ve sönümle topu yakalar, iki taraftan da çalışır. */
interface Panel {
  n: Vec3;
  d: number;
  inside: (p: Vec3) => boolean;
  side: number;
}

const inZ = (p: Vec3) => p.z < 0.05 && p.z > -GOAL_D - 0.7;
const makePanels = (): Panel[] => [
  { n: v3(0, 0, 1), d: GOAL_D, inside: (p) => Math.abs(p.x) < POST_X && p.y < BAR_Y, side: 0 },
  { n: v3(1, 0, 0), d: POST_X, inside: (p) => inZ(p) && p.z > -GOAL_D && p.y < BAR_Y, side: 0 },
  { n: v3(-1, 0, 0), d: POST_X, inside: (p) => inZ(p) && p.z > -GOAL_D && p.y < BAR_Y, side: 0 },
  { n: v3(0, -1, 0), d: BAR_Y, inside: (p) => inZ(p) && p.z > -GOAL_D && Math.abs(p.x) < POST_X, side: 0 },
];

/** captured: top gol oldu; köşelerde bile bütün paneller onu içeride tutar. */
function netStep(b: Ball, prev: Vec3, panels: Panel[], captured: boolean): number {
  let hit = 0;
  for (const p of panels) {
    const now = dot(b.p, p.n) + p.d;
    if (captured) {
      if (now < 0 && p.side === 0) hit = Math.max(hit, Math.abs(dot(b.v, p.n)));
      p.side = 1;
    } else if (p.side === 0) {
      const was = dot(prev, p.n) + p.d;
      if (was > 0 === now > 0 || !p.inside(b.p)) continue;
      p.side = was > 0 ? 1 : -1;
      hit = Math.max(hit, Math.abs(dot(b.v, p.n)));
    }
    const depth = -now * p.side;
    if (depth <= 0) {
      p.side = 0;
      continue;
    }
    const n = scale(p.n, p.side);
    const vn = dot(b.v, n);
    const a = 420 * depth - (vn < 0 ? 18 : captured ? 60 : 30) * vn;
    const vt = add(b.v, n, -vn);
    b.v = add(add(b.v, n, a * STEP), vt, -5 * STEP);
    b.w = scale(b.w, 1 - 5 * STEP);
  }
  return hit;
}

/** Topun kaleci hizasını keseceği yer; kaleci tepki anında topun gidişine bakıp düz çizgiyi de görür. */
function read(path: Path, z: number, now: number): Crossing | null {
  const p = path.at(now);
  const v = path.velocity(now);
  for (let t = now; t < path.time + 0.1; t += STEP) {
    const q = path.at(t);
    if (q.z <= z) return { t, x: q.x, y: q.y, straightX: p.x + (v.x * (p.z - z)) / -v.z };
  }
  return null;
}

const inGoal = (p: Vec3) => p.z < GOAL_PLANE && Math.abs(p.x) < POST_X && p.y < BAR_Y && p.z > -GOAL_D - 0.8;
const MAX_TIME = 7;

/**
 * Bir atış. Top ilk çarpmaya ya da kale çizgisine kadar vuruşun yolunu izler, sonrası fiziğe kalır.
 * Sabit adımlarla ilerler: aynı vuruş her cihazda aynı sonucu verir.
 */
class FlightSim {
  readonly flight: Flight;
  done = false;
  private readonly b: Ball;
  private readonly rng: () => number;
  private readonly holds: number;
  private readonly panels = makePanels();
  private readonly last: Partial<Record<EventType, number>> = {};
  private readonly touched = { wall: false, keeper: false, post: false };
  private readonly wallZ: number;
  private readonly wallNear: number;
  private data = new Float32Array(Math.ceil(MAX_TIME / RECORD_DT + 4) * 7);
  private readonly keeper: Keeper;
  private readonly moves = new Float32Array(Math.ceil(MAX_TIME / RECORD_DT + 4) * JOINTS * 3);
  private outcome: Outcome | null = null;
  private caught = false;
  /** Kalecinin en son ilerletildiği an */
  private moved = 0;
  private planned = false;
  /** Top yolundan çıktı: çarptı ya da çizgiyi geçti */
  private free = false;
  private i = 0;
  private end = MAX_TIME;

  constructor(private readonly setup: Setup, strike: Strike, age = 0) {
    this.rng = makeRng(setup.seed ^ 0x5eed);
    this.holds = this.rng();
    const path = new Path(setup.ball, strike, setup.wind);
    this.keeper = new Keeper(setup, this.rng);
    this.b = makeBall(path.at(0), path.velocity(0), path.spin);
    const launchSpeed = path.speed;
    this.wallZ = setup.wall[0]!.z;
    this.wallNear = Math.max(...setup.wall.map((w) => Math.abs(w.z - this.wallZ))) + 1.2;
    this.flight = {
      setup, strike: path.strike, path, samples: this.data, frames: 0, duration: 0, events: [{ t: 0, type: 'kick', speed: launchSpeed, p: { ...this.b.p } }],
      outcome: 'short', decided: Infinity, crossing: null, launchSpeed, keeper: this.moves, under: false, tip: { gap: 9, t: 0 }, age,
    };
    this.record();
  }

  private record(): void {
    const { p, q } = this.b;
    this.data.set([p.x, p.y, p.z, q[0], q[1], q[2], q[3]], this.flight.frames * 7);
    this.moves.set(this.keeper.body.x, this.flight.frames * JOINTS * 3);
    this.flight.frames++;
    this.flight.duration = (this.flight.frames - 1) * RECORD_DT;
  }

  private emit(t: number, type: EventType, speed: number): void {
    if (speed < 0.6 && type !== 'goal' && type !== 'catch') return;
    if (t - (this.last[type] ?? -9) < 0.09) return;
    this.last[type] = t;
    this.flight.events.push({ t, type, speed, p: { ...this.b.p } });
  }

  private decide(o: Outcome, t: number, tail: number): void {
    this.outcome = this.flight.outcome = o;
    this.flight.decided = t;
    this.keeper.mood = o === 'goal' ? -1 : o === 'saved' ? 1 : 0;
    this.end = Math.min(MAX_TIME, t + tail);
  }

  /** Simülasyonu t anına getirir; brief ise sonuç belli olunca durur. */
  advance(t: number, brief: boolean): void {
    while (!this.done && this.i * STEP < t && !(brief && this.outcome)) {
      this.step((this.i + 1) * STEP);
      this.i++;
      if (this.i % RECORD_EVERY === 0) this.record();
      if (this.i * STEP >= this.end) this.done = true;
    }
  }

  private step(t: number): void {
    const { b, setup, flight: f, touched } = this;
    const prev = b.p;
    this.moveKeeper(t);
    if (this.caught) {
      const p = this.keeper.holding;
      p.y = Math.max(BALL_R, p.y);
      // Top avuçlara yumuşakça oturur
      b.p = mix(b.p, p, 0.12);
      return;
    }
    if (this.free) {
      flyStep(b);
      const g = ground(b);
      if (g > 0) this.emit(t, 'ground', g);
    } else {
      b.p = f.path.at(t);
      b.v = f.path.velocity(t);
      this.free = b.p.z <= 0;
    }
    spinStep(b);
    // Filenin yere serili eteği golün geri yuvarlanmasını keser
    if (this.outcome === 'goal' && b.p.y < BALL_R + 0.05) b.v = scale(b.v, 1 - 2.2 * STEP);

    if (Math.abs(b.p.z - this.wallZ) < this.wallNear) {
      for (const c of wallCapsules(setup, t)) {
        const s = hitCapsule(b, c);
        if (s > 0) {
          touched.wall = this.free = true;
          this.emit(t, 'wall', s);
        }
      }
      if (b.p.y < 0.6 && !touched.wall) for (const w of setup.wall) if (hypot(b.p.x - w.x, b.p.z - w.z) < 0.27) f.under = true;
    }
    if (this.close) this.keeperHits(t);
    if (this.caught) return;
    for (const c of POSTS) {
      const s = hitCapsule(b, c);
      if (s > 0) {
        touched.post = this.free = true;
        this.emit(t, 'post', s);
      }
    }
    const n = netStep(b, prev, this.panels, this.outcome === 'goal');
    if (n > 0) this.emit(t, 'net', n);

    if (!f.crossing && prev.z > 0 && b.p.z <= 0) f.crossing = { x: b.p.x, y: b.p.y, t };
    if (!this.outcome) this.judge(t);
  }

  /** Top kalecinin yetişebileceği kadar yakında mı */
  private get close(): boolean {
    const { p } = this.b;
    const { x } = this.keeper.body;
    return p.z < 2 && p.z > -1 && Math.abs(p.x - x[0]!) < 1.8 && Math.abs(p.y - x[1]!) < 1.8;
  }

  private moveKeeper(t: number): void {
    const { keeper: k, flight: f } = this;
    if (!this.planned && t >= k.react - 0.07) {
      this.planned = true;
      k.decide(t, (z) => (this.free ? null : read(f.path, z, t)), this.rng);
    }
    // Top uzaktayken gövdeyi kayıt aralığıyla ilerletmek yeter; yakındayken her adımda
    const near = !this.caught && this.close;
    if (!near && (this.i + 1) % RECORD_EVERY) return;
    const before = k.landed;
    k.step(t, t - this.moved);
    this.moved = t;
    if (k.diving && before === Infinity && k.landed < Infinity) {
      const p = v3(k.body.x[0], 0.05, k.body.x[2]);
      f.events.push({ t, type: 'land', speed: Math.max(1, k.body.impact), p });
    }
  }

  /** Top ile kaleci karşılıklı itişir: top seker, çarptığı kol ya da gövde de geriye gider. */
  private keeperHits(t: number): void {
    const { b, flight: f, keeper: k } = this;
    const L = palmOf(k.body.x, 'L');
    const R = palmOf(k.body.x, 'R');
    for (const c of partsOf(k.body, k.firm)) {
      if (c.hand && b.p.z > 0) {
        const gap = len(sub(b.p, c.a)) - c.r - BALL_R;
        if (gap < f.tip.gap) f.tip = { gap: Math.max(0, gap), t };
      }
      const speed = len(b.v);
      const ab = sub(c.b, c.a);
      const s = clamp(dot(sub(b.p, c.a), ab) / Math.max(1e-9, dot(ab, ab)), 0, 1);
      const before = b.v;
      // Hafif parça topu tam çeviremez: sert şut parmakları büküp geçer
      const share = c.mass / (c.mass + BALL_M);
      const hit = hitCapsule(b, { a: c.a, b: c.b, r: c.r, v: mix(c.va, c.vb, s), e: (1 + c.e) * share - 1, mu: c.mu, tag: 'keeper' });
      if (hit <= 0) continue;
      const both = c.hand && b.p.z > 0 && len(sub(b.p, L)) < 0.34 && len(sub(b.p, R)) < 0.34;
      // Yan yana iki avuç düz bir duvar gibidir: topun kaleye giden hızını keser. Sert şut elleri yine de iter.
      if (both && b.v.z < 0) b.v.z *= 1 - 1.15 * k.firm * clamp((46 - speed) / 14, 0, 1);
      this.touched.keeper = this.free = true;
      k.hit(t);
      k.body.push(c.i, c.j, s, scale(sub(before, b.v), BALL_M));
      this.emit(t, 'keeper', hit);
      // İki elinin arasına gelen, çok sert olmayan topu tutar
      if (!both || this.outcome || this.holds >= clamp((34 - speed) / 12, 0, 0.92)) continue;
      this.caught = true;
      k.caught = t;
      // Topun kalan hızını kollar emer
      for (const i of [J.haL, J.haR]) k.body.push(i, i, 0, scale(b.v, BALL_M / 2));
      b.v = v3();
      this.emit(t, 'catch', 1);
      this.decide('saved', t, 2.6);
      return;
    }
  }

  private judge(t: number): void {
    const { b, touched, flight: f } = this;
    const slow = len(b.v) < 0.7 && b.p.y < BALL_R + 0.02;
    if (inGoal(b.p) && Math.abs(b.p.x) < POST_X - POST_R && b.p.y < GOAL_H) {
      this.decide('goal', t, 2.6);
      this.emit(t, 'goal', len(b.v));
      return;
    }
    const failed = touched.keeper ? 'saved' : touched.post ? 'post' : touched.wall ? 'wall' : null;
    if (b.p.z < -POST_R * 2 - BALL_R) {
      const over = Math.abs(b.p.x) < POST_X + 0.4 && b.p.y > GOAL_H;
      this.decide(failed ?? (over ? 'over' : 'wide'), t, 1.6);
    } else if (failed && ((b.v.z > 0.3 && failed) || slow) && t - (f.events[f.events.length - 1]?.t ?? 0) > 0.35) this.decide(failed, t, 1.6);
    else if (slow || t > 4.6) this.decide(failed ?? 'short', t, 1.6);
  }
}

/** Atışın tamamını vuruş anında hesaplar; ekran ve tekrar bu kaydı oynatır. brief: yalnızca sonucu isteyen sunucu için */
export function simulate(setup: Setup, strike: Strike, age = 0, brief = false): Flight {
  const s = new FlightSim(setup, strike, age);
  s.advance(MAX_TIME, brief);
  return s.flight;
}

/** Kayıttan t anındaki topu okur (aradaki kareleri karıştırır). */
export function sampleFlight(f: Flight, t: number, out: { p: Vec3; q: Ball['q'] }): void {
  const x = clamp(t / RECORD_DT, 0, f.frames - 1);
  const i = Math.max(0, Math.min(Math.floor(x), f.frames - 2));
  const k = x - i;
  const s = f.samples;
  const a = i * 7;
  const at = (o: number) => s[a + o]! + (s[a + 7 + o]! - s[a + o]!) * k;
  out.p.x = at(0);
  out.p.y = at(1);
  out.p.z = at(2);
  let d = 0;
  for (let j = 3; j < 7; j++) d += s[a + j]! * s[a + 7 + j]!;
  const sg = d < 0 ? -1 : 1;
  let l = 0;
  for (let j = 0; j < 4; j++) {
    out.q[j] = s[a + 3 + j]! * (1 - k) + s[a + 10 + j]! * sg * k;
    l += out.q[j]! * out.q[j]!;
  }
  l = Math.sqrt(l) || 1;
  for (let j = 0; j < 4; j++) out.q[j] = out.q[j]! / l;
}

/** Kayıttan t anındaki kaleciyi okur. */
export function sampleKeeper(f: Flight, t: number, out: Joints): void {
  const x = clamp(t / RECORD_DT, 0, f.frames - 1);
  const i = Math.max(0, Math.min(Math.floor(x), f.frames - 2));
  const k = x - i;
  const n = JOINTS * 3;
  for (let o = 0; o < n; o++) out[o] = f.keeper[i * n + o]! * (1 - k) + f.keeper[(i + 1) * n + o]! * k;
}
