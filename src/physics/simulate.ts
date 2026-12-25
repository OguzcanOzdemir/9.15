import { bounce, flyStep, ground, spinStep, type Ball } from './ball';
import { wallCapsules, type Capsule } from './bodies';
import {
  BALL_R, BAR_Y, GOAL_D, GOAL_H, GOAL_PLANE, POST_R, POST_X, RECORD_DT, RECORD_EVERY, STEP,
} from './constants';
import { keeperCapsules, keeperPose, planKeeper, type Crossing, type KeeperPlan } from './keeper';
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
    const a = 420 * depth - (vn < 0 ? 15 : 30) * vn;
    const vt = add(b.v, n, -vn);
    b.v = add(add(b.v, n, a * STEP), vt, -5 * STEP);
    b.w = scale(b.w, 1 - 5 * STEP);
  }
  return hit;
}

/** Engelsiz uçuşta topun kaleci hizasını nerede keseceği */
export function predict(start: Ball, z: number): Crossing | null {
  const b: Ball = { ...start, p: { ...start.p }, v: { ...start.v }, w: { ...start.w } };
  for (let t = 0; t < 3; t += STEP) {
    flyStep(b);
    ground(b);
    if (b.p.z <= z) {
      const s = (start.p.z - z) / -start.v.z;
      return { t, x: b.p.x, y: b.p.y, straightX: start.p.x + start.v.x * s };
    }
  }
  return null;
}

const inGoal = (p: Vec3) => p.z < GOAL_PLANE && Math.abs(p.x) < POST_X && p.y < BAR_Y && p.z > -GOAL_D - 0.8;

/** Vuruşun tamamını baştan sona hesaplar. Aynı girdi her cihazda aynı sonucu verir. */
export function simulate(setup: Setup, shot: ShotInput): Flight {
  const rng = makeRng(setup.seed ^ 0x5eed);
  const b = launch(setup.ball, shot);
  const launchSpeed = len(b.v);
  const keeper = planKeeper(setup, predict(b, setup.keeper.z), rng);
  const holds = rng();
  const events: FlightEvent[] = [{ t: 0, type: 'kick', speed: launchSpeed, p: { ...b.p } }];
  const panels = makePanels();
  const data: number[] = [];
  const last: Partial<Record<EventType, number>> = {};
  const emit = (t: number, type: EventType, speed: number) => {
    if (speed < 0.6 && type !== 'goal' && type !== 'catch') return;
    if (t - (last[type] ?? -9) < 0.09) return;
    last[type] = t;
    events.push({ t, type, speed, p: { ...b.p } });
  };

  let outcome: Outcome | null = null;
  let decided = 0;
  let crossing: Flight['crossing'] = null;
  let caught: { off: Vec3 } | null = null;
  const touched = { wall: false, keeper: false, post: false };
  const decide = (o: Outcome, t: number) => {
    outcome = o;
    decided = t;
  };
  const wallZ = setup.wall[0]!.z;
  const wallNear = Math.max(...setup.wall.map((w) => Math.abs(w.z - wallZ))) + 1.2;

  let t = 0;
  let end = 7;
  for (let i = 0; t < end; i++) {
    if (i % RECORD_EVERY === 0) data.push(b.p.x, b.p.y, b.p.z, ...b.q);
    t = (i + 1) * STEP;
    const prev = b.p;
    if (caught) {
      const k = keeperPose(keeper, t);
      const p = add(mix(k.handL, k.handR, 0.5), caught.off);
      p.y = Math.max(BALL_R, p.y);
      b.p = p;
      continue;
    }
    flyStep(b);
    spinStep(b);
    const g = ground(b);
    if (g > 0) emit(t, 'ground', g);

    if (Math.abs(b.p.z - wallZ) < wallNear)
      for (const c of wallCapsules(setup, t)) {
        const s = hitCapsule(b, c);
        if (s > 0) {
          touched.wall = true;
          emit(t, 'wall', s);
        }
      }
    if (b.p.z < 1.8 && b.p.z > -1) {
      for (const c of keeperCapsules(keeper, t)) {
        const speed = len(b.v);
        const s = hitCapsule(b, c);
        if (s <= 0) continue;
        touched.keeper = true;
        emit(t, 'keeper', s);
        // Üstüne gelen, çok sert olmayan topu tutar
        if (c.tag === 'hands' && !outcome && holds < clamp((25 - speed) / 9, 0, 0.9) && b.p.z > 0) {
          const k = keeperPose(keeper, t);
          const mid = mix(k.handL, k.handR, 0.5);
          const off = sub(b.p, mid);
          if (len(off) < 0.36) {
            caught = { off: scale(off, 0.6) };
            b.v = v3();
            emit(t, 'catch', 1);
            decide('saved', t);
            end = Math.min(end, t + 2.6);
            break;
          }
        }
      }
    }
    for (const c of POSTS) {
      const s = hitCapsule(b, c);
      if (s > 0) {
        touched.post = true;
        emit(t, 'post', s);
      }
    }
    const n = netStep(b, prev, panels, outcome === 'goal');
    if (n > 0) emit(t, 'net', n);

    if (!crossing && prev.z > 0 && b.p.z <= 0) crossing = { x: b.p.x, y: b.p.y, t };
    if (!outcome) {
      const slow = len(b.v) < 0.7 && b.p.y < BALL_R + 0.02;
      if (inGoal(b.p) && Math.abs(b.p.x) < POST_X - POST_R && b.p.y < GOAL_H) {
        decide('goal', t);
        emit(t, 'goal', len(b.v));
        end = Math.min(7, t + 2.6);
      } else {
        const beyond = b.p.z < -POST_R * 2 - BALL_R;
        const away = b.v.z > 0.3 && (touched.wall || touched.keeper || touched.post);
        const failed = touched.keeper ? 'saved' : touched.post ? 'post' : touched.wall ? 'wall' : null;
        if (beyond) {
          const over = Math.abs(b.p.x) < POST_X + 0.4 && b.p.y > GOAL_H;
          decide(failed ?? (over ? 'over' : 'wide'), t);
        } else if (failed && (away || slow) && t - (events[events.length - 1]?.t ?? 0) > 0.35) decide(failed, t);
        else if (slow || t > 4.6) decide(failed ?? 'short', t);
        if (outcome) end = Math.min(7, t + 1.6);
      }
    }
  }
  const frames = data.length / 7;
  return {
    setup, shot, samples: Float32Array.from(data), frames, duration: (frames - 1) * RECORD_DT, events,
    outcome: outcome ?? 'short', decided: outcome ? decided : t, crossing, launchSpeed, keeper,
  };
}

/** Kayıttan t anındaki topu okur (aradaki kareleri karıştırır). */
export function sampleFlight(f: Flight, t: number, out: { p: Vec3; q: Ball['q'] }): void {
  const x = clamp(t / RECORD_DT, 0, f.frames - 1);
  const i = Math.min(Math.floor(x), f.frames - 2);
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
