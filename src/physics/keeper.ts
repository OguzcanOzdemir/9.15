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
  /** Topu tuttuğu an */
  caught?: number;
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
  /** Yerden kalkma oranı */
  rise: number;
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
  const errX = gauss(r) * 0.16;
  const errY = gauss(r) * 0.12;
  const fooled = range(r, 0, 0.32);
  if (!c) return wait;
  // Falsoyu tam okuyamaz: tahmini, düz çizgiye doğru kayar
  // Yavaş topta yanılgısını düzeltmeye vakti kalır
  const x = lerp(c.x, c.straightX, fooled * clamp(1.55 - (c.t - react), 0.25, 1)) + errX;
  const y = clamp(c.y + errY, 0.12, 2.75);
  // Açıkça dışarı giden topa atlamaz
  if (Math.abs(x) > 4.6 || c.y > 3.3) return { ...wait, arrive: Math.max(c.t, react + 0.2) };
  const T = c.t - react;
  const dx = x - home.x;
  const side = Math.abs(dx) < 0.32 ? 0 : dx < 0 ? -1 : 1;
  // Acemi kaleci daha kısa, usta daha uzun uzanır; köşeler yan uzanışı kısaltır
  const vertical = Math.abs(y - 1.15);
  const max = reachIn(T) * (0.79 + 0.31 * setup.skill) * Math.sqrt(Math.max(0.3, 1 - (vertical / 2.35) ** 2));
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

/** Uçuşun parçaları: yan adımla itiş, havada süzülme, yere iniş ve kalkış */
function dive(p: KeeperPlan) {
  const D = Math.max(0.12, p.arrive - p.react);
  const push = Math.min(0.42 * D, 0.2);
  const F = D - push;
  const far = p.hip.x - p.home.x;
  const x0 = p.home.x + clamp(0.3 * far, -0.34, 0.34);
  // Yere giden topa alçaktan, köşeye gidene dikilerek itilir
  const y0 = lerp(0.56, 0.84, clamp((p.hip.y - 0.24) / 0.7, 0, 1));
  const vx = (p.hip.x - x0) / F;
  const vy = (p.hip.y - y0) / F + (GRAVITY * F) / 2;
  const down = vy - GRAVITY * F;
  const land = (down + Math.sqrt(down * down + 2 * GRAVITY * Math.max(0, p.hip.y - LYING))) / GRAVITY;
  return { push, F, x0, y0, vx, vy, down, land };
}

/** Yan yatan kalecinin kalça yüksekliği */
const LYING = 0.2;
/** Yerde kaldığı ve doğrulmasının sürdüğü zaman, s */
const REST = 0.32;
const RISE = 0.85;

/** Başlangıç ve bitiş hızı verilen yumuşak geçiş (Hermite) */
function ease(a: number, b: number, v: number, T: number, t: number): number {
  const u = clamp(t / T, 0, 1);
  const u2 = u * u;
  const u3 = u2 * u;
  return a * (2 * u3 - 3 * u2 + 1) + b * (3 * u2 - 2 * u3) + v * T * (u3 - u2);
}

/** Kalecinin t anındaki duruşu: hem çarpışma hem animasyon bunu kullanır. */
export function keeperPose(p: KeeperPlan, t: number): KeeperPose {
  const ready = v3(p.home.x, HIP_READY, p.home.z);
  const s = clamp((t - p.react) / Math.max(0.12, p.arrive - p.react), 0, 1);
  const late = Math.max(0, t - p.arrive);
  let hip: Vec3;
  let tilt = p.tilt * smooth(0.08, 1, s);
  let reach = smooth(0.12, 0.9, s);
  let down = 0;
  let rise = 0;
  let aim = p.target;
  if (p.side === 0) {
    const u = s * s * (3 - 2 * s);
    hip = mix(ready, p.hip, u);
    hip.y -= Math.sin(Math.PI * clamp(s / 0.5, 0, 1)) * 0.06;
    // Sıçradıysa yerçekimiyle iner, sonra yeniden hazır durur
    rise = smooth(0.12, 0.6, late);
    if (late > 0) {
      const fall = p.hip.y > HIP_READY ? Math.max(HIP_READY - 0.1, p.hip.y - (GRAVITY * late * late) / 2) : p.hip.y;
      hip.y = lerp(fall, HIP_READY, rise);
      aim = v3(p.target.x, p.target.y + Math.min(0, hip.y - p.hip.y), p.target.z);
    }
    reach *= 1 - rise;
  } else {
    const d = dive(p);
    const T = t - p.react;
    hip = v3(p.home.x, HIP_READY, lerp(p.home.z, p.hip.z, s));
    if (T > 0 && T < d.push) {
      hip.x = ease(p.home.x, d.x0, d.vx, d.push, T);
      hip.y = ease(HIP_READY, d.y0, d.vy, d.push, T) - 0.07 * Math.sin((Math.PI * T) / d.push);
    } else if (T >= d.push && t <= p.arrive) {
      const f = T - d.push;
      hip.x = d.x0 + d.vx * f;
      hip.y = d.y0 + d.vy * f - (GRAVITY * f * f) / 2;
    } else if (t > p.arrive) {
      // Havada süzülür, çimde kayarak durur; direğin dışına taşmaz
      const tau = Math.min(0.2, Math.max(0.12, 3.2 - Math.abs(p.hip.x)) / Math.max(0.5, Math.abs(d.vx)));
      hip.x = p.hip.x + d.vx * tau * (1 - Math.exp(-late / tau));
      const g = late - d.land;
      hip.y = g < 0 ? p.hip.y + d.down * late - (GRAVITY * late * late) / 2 : LYING + 0.04 * Math.sin(Math.PI * clamp(g / 0.16, 0, 1));
      down = smooth(0, Math.max(0.26, d.land + 0.05), late);
      tilt = lerp(p.tilt, 1.5, down);
      rise = clamp((g - REST) / RISE, 0, 1);
      if (rise > 0) {
        // Önce dizinin üstüne, sonra ayağa kalkar
        hip.y = lerp(lerp(LYING, 0.5, smooth(0, 0.5, rise)), HIP_READY + 0.03, smooth(0.45, 1, rise));
        hip.x -= p.side * 0.3 * smooth(0, 0.8, rise);
        tilt = 1.5 * (1 - smooth(0, 0.62, rise));
        reach = 1 - 0.99 * smooth(0.5, 1, rise);
      }
      const along = v3(p.side * Math.sin(tilt) * BODY * 0.94, Math.cos(tilt) * BODY * 0.9, 0.08);
      aim = mix(v3(p.target.x + hip.x - p.hip.x, p.target.y + (hip.y - p.hip.y), p.target.z), add(hip, along), down);
      if (rise > 0) aim = mix(aim, v3(hip.x + p.side * 0.42, 0.1, hip.z + 0.34), smooth(0, 0.3, rise));
      aim.y = Math.max(0.12, aim.y);
    }
  }
  const chest = add(hip, v3(p.side * Math.sin(tilt) * 0.5, Math.cos(tilt) * 0.5, 0));
  const restL = add(chest, v3(-0.42, -0.12, 0.34));
  const restR = add(chest, v3(0.42, -0.12, 0.34));
  // Eller hedefin iki yanında, avuçlar topa dönük
  const c = Math.cos(tilt);
  const gap = 0.115 + 0.12 * smooth(0, 0.3, rise);
  const off = v3(gap * c, p.side * -gap * Math.sin(tilt), 0);
  let handL = mix(restL, sub(aim, off), reach);
  let handR = mix(restR, add(aim, off), reach);
  if (p.caught !== undefined && t > p.caught) {
    // Tuttuğu topu göğsüne çeker
    const k = smooth(0.12, 0.5, t - p.caught);
    const hug = add(chest, v3(0, -0.27 * c, 0.36));
    hug.y = Math.max(0.16, hug.y);
    const w = v3(0.13 * c, p.side * -0.13 * Math.sin(tilt), 0);
    handL = mix(handL, sub(hug, w), k);
    handR = mix(handR, add(hug, w), k);
    reach = Math.max(reach, 0.6);
  }
  handL.y = Math.max(0.06, handL.y);
  handR.y = Math.max(0.06, handR.y);
  return { hip, tilt, side: p.side, reach, down, rise, handL, handR };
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
