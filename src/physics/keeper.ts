import type { Capsule } from './bodies';
import { GRAVITY } from './constants';
import { gauss, range, type Rng } from './rng';
import type { Setup } from './setup';
import { add, clamp, lerp, mix, scale, smooth, sub, v3, type Vec3 } from './vec';

/** Topun kaleci hizasından geçeceği nokta */
export interface Crossing {
  t: number;
  x: number;
  y: number;
  /** Falso ve hava olmasaydı geçeceği yatay konum */
  straightX: number;
}

export interface KeeperPlan {
  home: { x: number; z: number };
  /** Harekete başlama ve ellerin hedefe varma anı */
  react: number;
  arrive: number;
  /** Ellerin ulaşacağı nokta */
  target: Vec3;
  /** Dalış yönü, 0 ise yerinde */
  side: -1 | 0 | 1;
  /** Gövdenin son eğimi, radyan */
  tilt: number;
  hip: Vec3;
}

export interface KeeperPose {
  hip: Vec3;
  tilt: number;
  side: -1 | 0 | 1;
  handL: Vec3;
  handR: Vec3;
  /** 0 hazır, 1 tam uzanmış */
  reach: number;
  /** Yere yatma oranı */
  down: number;
}

export const HIP_READY = 0.82;
const BODY = 1.12; // kalçadan uzanmış ellere
const REACH_MAX = 2.9;

/** Kalecinin T saniyede elleriyle gidebileceği yatay uzaklık */
export const reachIn = (T: number): number => Math.min(REACH_MAX, 0.65 + 4.2 * Math.max(0, T - 0.14));

/** Topu izlerken duran kaleci: ne zaman tepki vereceği bellidir, nereye atlayacağı değil. */
export function waitKeeper(setup: Setup, r: Rng): KeeperPlan {
  const home = setup.keeper;
  const react = range(r, 0.24, 0.34) + 0.17 * (1 - setup.skill);
  return { home, react, arrive: react + 0.5, target: v3(home.x, 1.15, home.z + 0.35), side: 0, tilt: 0, hip: v3(home.x, HIP_READY, home.z) };
}

/** Tepki anında topun gideceği yeri okuyup atlar. Sonradan bükülen topa kanar. */
export function planKeeper(setup: Setup, c: Crossing | null, r: Rng, wait = waitKeeper(setup, r)): KeeperPlan {
  const { home, react } = wait;
  // Acemi kaleci daha kısa uzanır
  const ease = 1 - 0.8 * setup.skill;
  const errX = gauss(r) * 0.16;
  const errY = gauss(r) * 0.12;
  const fooled = range(r, 0, 0.32);
  if (!c) return wait;
  // Falsoyu tam okuyamaz: tahmini, düz çizgiye doğru kayar
  const x = lerp(c.x, c.straightX, fooled) + errX;
  const y = clamp(c.y + errY, 0.12, 2.75);
  // Açıkça dışarı giden topa atlamaz
  if (Math.abs(x) > 4.6 || c.y > 3.3) return { ...wait, arrive: Math.max(c.t, react + 0.2) };
  const T = c.t - react;
  const dx = x - home.x;
  const side = Math.abs(dx) < 0.32 ? 0 : dx < 0 ? -1 : 1;
  // Köşeler yan uzanışı kısaltır
  const vertical = Math.abs(y - 1.15);
  const max = reachIn(T) * (1 - 0.26 * ease) * Math.sqrt(Math.max(0.3, 1 - (vertical / 2.35) ** 2));
  const hx = clamp(Math.abs(dx), 0, max);
  const hy = lerp(1.15, y, clamp(T / 0.42, 0, 1));
  const target = v3(home.x + Math.sign(dx) * hx, hy, Math.max(0.18, home.z - 0.1));
  const lean = smooth(0.35, 1.5, hx);
  const tilt = side === 0 ? 0 : clamp(Math.atan2(hx, hy - 0.6), 0, 1.72) * lean;
  const hip = v3(
    target.x - side * Math.sin(tilt) * BODY,
    clamp(target.y - Math.cos(tilt) * BODY, side === 0 ? 0.5 : 0.24, 1.6),
    target.z,
  );
  if (side === 0) hip.x = lerp(home.x, target.x, 0.8);
  return { home, react, arrive: Math.max(c.t, react + 0.12), target, side, tilt, hip };
}

/** Kalecinin t anındaki duruşu: hem çarpışma hem animasyon bunu kullanır. */
export function keeperPose(p: KeeperPlan, t: number): KeeperPose {
  const ready = v3(p.home.x, HIP_READY, p.home.z);
  const s = clamp((t - p.react) / (p.arrive - p.react), 0, 1);
  // Önce çöküp güç alır, sonra hızlanır
  const u = s * s * (1.9 - 0.9 * s);
  const load = Math.sin(Math.PI * clamp(s / 0.45, 0, 1)) * 0.13 * (p.side === 0 ? 0.3 : 1);
  let hip = mix(ready, p.hip, u);
  hip.y -= load * (1 - u);
  let tilt = p.tilt * smooth(0.08, 1, s);
  let down = 0;
  let slide = 0;
  if (t > p.arrive && p.side !== 0) {
    const f = t - p.arrive;
    const vx = Math.min(4, Math.abs(p.hip.x - p.home.x) / Math.max(0.25, p.arrive - p.react));
    const y0 = p.hip.y;
    const vy = 0.4;
    const land = (vy + Math.sqrt(vy * vy + 2 * GRAVITY * Math.max(0, y0 - 0.2))) / GRAVITY;
    hip.y = f < land ? y0 + vy * f - (GRAVITY * f * f) / 2 : 0.2;
    slide = p.side * vx * (Math.min(f, land) + (f > land ? 0.16 * (1 - Math.exp(-(f - land) / 0.16)) : 0)) * 0.7;
    hip.x += slide;
    down = smooth(0, land + 0.12, f);
    tilt = lerp(p.tilt, 1.5, down);
  }
  const reach = smooth(0.05, 0.9, s);
  const chest = add(hip, v3(p.side * Math.sin(tilt) * 0.5, Math.cos(tilt) * 0.5, 0));
  const restL = add(chest, v3(-0.42, -0.12, 0.34));
  const restR = add(chest, v3(0.42, -0.12, 0.34));
  let aim = p.target;
  if (down > 0) {
    const along = v3(p.side * Math.sin(tilt) * BODY, Math.cos(tilt) * BODY, 0.05);
    aim = mix(v3(p.target.x + slide, p.target.y + (hip.y - p.hip.y), p.target.z), add(hip, along), down);
    aim.y = Math.max(0.12, aim.y);
  }
  // Eller hedefin iki yanında, avuçlar topa dönük
  const c = Math.cos(tilt);
  const off = v3(0.115 * c, p.side * -0.115 * Math.sin(tilt), 0);
  return {
    hip, tilt, side: p.side, reach, down,
    handL: mix(restL, sub(aim, off), reach),
    handR: mix(restR, add(aim, off), reach),
  };
}

export function keeperCapsules(p: KeeperPlan, t: number): Capsule[] {
  const k = keeperPose(p, t);
  const d = 1 / 240;
  const n = keeperPose(p, t + d);
  const vel = (a: Vec3, b: Vec3) => scale(sub(b, a), 1 / d);
  const axis = v3(k.side * Math.sin(k.tilt), Math.cos(k.tilt), 0);
  const chest = add(k.hip, axis, 0.42);
  const head = add(k.hip, axis, 0.78);
  const vb = vel(k.hip, n.hip);
  const body = { v: vb, e: 0.28, mu: 0.4, tag: 'keeper' as const };
  const hands = { e: 0.22, mu: 0.6, tag: 'hands' as const };
  const legs = (s: number) => {
    const bent = lerp(0.36, 0.2, k.reach);
    const foot = add(k.hip, axis, -HIP_READY * 0.92);
    return add(foot, v3(s * bent * Math.cos(k.tilt), -s * k.side * bent * Math.sin(k.tilt) * 0.6, 0));
  };
  const cap = (a: Vec3, b: Vec3, r: number): Capsule => ({ ...body, a, b, r });
  const clampY = (v: Vec3) => v3(v.x, Math.max(0.08, v.y), v.z);
  return [
    { ...hands, a: k.handL, b: k.handL, r: 0.115, v: vel(k.handL, n.handL) },
    { ...hands, a: k.handR, b: k.handR, r: 0.115, v: vel(k.handR, n.handR) },
    cap(k.hip, chest, 0.19),
    cap(head, head, 0.12),
    cap(add(chest, axis, 0.05), k.handL, 0.055),
    cap(add(chest, axis, 0.05), k.handR, 0.055),
    cap(k.hip, clampY(legs(-1)), 0.085),
    cap(k.hip, clampY(legs(1)), 0.085),
  ];
}
