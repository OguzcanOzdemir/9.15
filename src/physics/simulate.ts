import { bounce, flyStep, ground, spinStep, type Ball } from './ball';
import { wallCapsules, type Capsule } from './bodies';
import {
  BALL_R, BAR_Y, GOAL_D, GOAL_H, GOAL_PLANE, POST_R, POST_X, RECORD_DT, RECORD_EVERY, STEP,
} from './constants';
import { keeperCapsules, keeperPose, planKeeper, waitKeeper, type Crossing, type KeeperPlan } from './keeper';
import { makeRng } from './rng';
import type { Setup } from './setup';
import { launch, type ShotInput } from './shot';
import { add, clamp, dot, len, mix, scale, sub, v3, type Vec3 } from './vec';

export type Outcome = 'goal' | 'saved' | 'wall' | 'post' | 'over' | 'wide' | 'short';
export type EventType = 'kick' | 'wall' | 'post' | 'keeper' | 'catch' | 'net' | 'ground' | 'goal';

export interface FlightEvent {
  t: number;
  type: EventType;
  /** Çarpma hızı, m/s */
  speed: number;
  p: Vec3;
}

export interface Flight {
  setup: Setup;
  shot: ShotInput;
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
  keeper: KeeperPlan;
  /** Barajın ayakları altından geçti */
  under: boolean;
  /** Havada verilen toplam falso, m/s */
  bent: number;
  /** Uçuş başlarken hedefin yaşı; gezen hedefin yeri bununla bulunur */
  age: number;
}

/** Uçan topa verilebilecek en büyük yan ve dikey ivme, m/s² */
export const BEND_X = 20;
export const BEND_Y = 13;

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
  b.swerve = null;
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

/** Engelsiz uçuşta topun kaleci hizasını nerede keseceği; t0 topun şu anki zamanı */
export function predict(start: Ball, z: number, wind = 0, t0 = 0): Crossing | null {
  const b: Ball = { ...start, p: { ...start.p }, v: { ...start.v }, w: { ...start.w } };
  for (let t = 0; t < 3; t += STEP) {
    flyStep(b, STEP, wind);
    ground(b);
    if (b.p.z <= z) {
      const s = (start.p.z - z) / -start.v.z;
      return { t: t0 + t, x: b.p.x, y: b.p.y, straightX: start.p.x + start.v.x * s };
    }
  }
  return null;
}

const inGoal = (p: Vec3) => p.z < GOAL_PLANE && Math.abs(p.x) < POST_X && p.y < BAR_Y && p.z > -GOAL_D - 0.8;
const MAX_TIME = 7;

/**
 * Oynanan atış. Sabit adımlarla istenen ana kadar ilerler; bu sırada `bend` ile topa havada falso verilebilir.
 * Aynı vuruş ve aynı falso her cihazda aynı sonucu verir.
 */
export class FlightSim {
  readonly flight: Flight;
  /** Havadaki falso isteği, -1..1 */
  readonly bend = { x: 0, y: 0 };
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
  private outcome: Outcome | null = null;
  private caught: Vec3 | null = null;
  private planned = false;
  private i = 0;
  private end = MAX_TIME;

  constructor(private readonly setup: Setup, shot: ShotInput, age = 0) {
    this.rng = makeRng(setup.seed ^ 0x5eed);
    this.holds = this.rng();
    this.b = launch(setup.ball, shot);
    const launchSpeed = len(this.b.v);
    this.wallZ = setup.wall[0]!.z;
    this.wallNear = Math.max(...setup.wall.map((w) => Math.abs(w.z - this.wallZ))) + 1.2;
    this.flight = {
      setup, shot, samples: this.data, frames: 0, duration: 0, events: [{ t: 0, type: 'kick', speed: launchSpeed, p: { ...this.b.p } }],
      outcome: 'short', decided: Infinity, crossing: null, launchSpeed, keeper: waitKeeper(setup, this.rng), under: false, bent: 0, age,
    };
    // Tam vuruşta kaleci bir an geç kalır
    if (shot.touch === 'tam') {
      this.flight.keeper.react += 0.04;
      this.flight.keeper.arrive += 0.04;
    }
    this.record();
  }

  get decided(): boolean {
    return this.outcome !== null;
  }

  private record(): void {
    const { p, q } = this.b;
    this.data.set([p.x, p.y, p.z, q[0], q[1], q[2], q[3]], this.flight.frames * 7);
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
    this.end = Math.min(MAX_TIME, t + tail);
  }

  /** Simülasyonu t anına getirir. */
  advance(t: number): void {
    while (!this.done && this.i * STEP < t) {
      this.step((this.i + 1) * STEP);
      this.i++;
      if (this.i % RECORD_EVERY === 0) this.record();
      if (this.i * STEP >= this.end) this.done = true;
    }
  }

  private step(t: number): void {
    const { b, setup, flight: f, touched } = this;
    const prev = b.p;
    if (this.caught) {
      const k = keeperPose(f.keeper, t);
      const p = add(mix(k.handL, k.handR, 0.5), this.caught);
      p.y = Math.max(BALL_R, p.y);
      b.p = p;
      return;
    }
    // Falso yalnızca top serbestçe kaleye giderken işler
    if ((this.bend.x || this.bend.y) && !this.outcome && !touched.keeper && !touched.wall && b.v.z < -4) {
      const l = Math.hypot(b.v.x, b.v.z);
      const ax = this.bend.x * BEND_X;
      const ay = this.bend.y * BEND_Y;
      b.v = add(b.v, v3((-b.v.z / l) * ax, ay, (b.v.x / l) * ax), STEP);
      b.w = add(b.w, v3(-ay * 0.9, -ax * 1.6, 0), STEP * 2);
      f.bent += Math.hypot(ax, ay) * STEP;
    }
    flyStep(b, STEP, b.p.z > -1 ? setup.wind : 0);
    spinStep(b);
    const g = ground(b);
    if (g > 0) this.emit(t, 'ground', g);
    // Filenin yere serili eteği golün geri yuvarlanmasını keser
    if (this.outcome === 'goal' && b.p.y < BALL_R + 0.05) b.v = scale(b.v, 1 - 2.2 * STEP);

    if (!this.planned && t >= f.keeper.react - 0.07) {
      this.planned = true;
      const c = touched.wall ? null : predict(b, setup.keeper.z, setup.wind, t);
      // Yaprağın düşeceğini tam okuyamaz, topu olduğundan yüksek sanır
      if (c && b.swerve && b.swerve.y < 0) c.y += 0.05 * -b.swerve.y * (c.t - t) ** 2 * (1 - 0.9 * Math.min(1, setup.skill));
      f.keeper = planKeeper(setup, c, this.rng, f.keeper);
    }
    if (Math.abs(b.p.z - this.wallZ) < this.wallNear) {
      for (const c of wallCapsules(setup, t)) {
        const s = hitCapsule(b, c);
        if (s > 0) {
          touched.wall = true;
          this.emit(t, 'wall', s);
        }
      }
      if (b.p.y < 0.6 && !touched.wall) for (const w of setup.wall) if (Math.hypot(b.p.x - w.x, b.p.z - w.z) < 0.27) f.under = true;
    }
    if (b.p.z < 1.8 && b.p.z > -1) this.keeperHits(t);
    if (this.caught) return;
    for (const c of POSTS) {
      const s = hitCapsule(b, c);
      if (s > 0) {
        touched.post = true;
        this.emit(t, 'post', s);
      }
    }
    if (this.outcome) b.swerve = null;
    const n = netStep(b, prev, this.panels, this.outcome === 'goal');
    if (n > 0) this.emit(t, 'net', n);

    if (!f.crossing && prev.z > 0 && b.p.z <= 0) f.crossing = { x: b.p.x, y: b.p.y, t };
    if (!this.outcome) this.judge(t);
  }

  private keeperHits(t: number): void {
    const { b, flight: f } = this;
    for (const c of keeperCapsules(f.keeper, t)) {
      const speed = len(b.v);
      const s = hitCapsule(b, c);
      if (s <= 0) continue;
      this.touched.keeper = true;
      this.emit(t, 'keeper', s);
      // Üstüne gelen, çok sert olmayan topu tutar
      if (c.tag !== 'hands' || this.outcome || this.holds >= clamp((25 - speed) / 9, 0, 0.9) || b.p.z <= 0) continue;
      const k = keeperPose(f.keeper, t);
      const off = sub(b.p, mix(k.handL, k.handR, 0.5));
      if (len(off) >= 0.36) continue;
      this.caught = scale(off, 0.6);
      f.keeper = { ...f.keeper, caught: t };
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

/** Atışın tamamını bir kerede hesaplar. */
export function simulate(setup: Setup, shot: ShotInput, bend?: (t: number, bend: FlightSim['bend']) => void): Flight {
  const s = new FlightSim(setup, shot);
  if (!bend) s.advance(MAX_TIME);
  else
    for (let t = 1 / 60; !s.done; t += 1 / 60) {
      bend(t, s.bend);
      s.advance(t);
    }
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
    l += out.q[j]! ** 2;
  }
  l = Math.sqrt(l) || 1;
  for (let j = 0; j < 4; j++) out.q[j] = out.q[j]! / l;
}
