import { GRAVITY } from './constants';
import type { Setup } from './setup';
import { v3, type Vec3 } from './vec';

export interface Capsule {
  a: Vec3;
  b: Vec3;
  r: number;
  v: Vec3;
  e: number;
  mu: number;
  tag: 'post' | 'wall' | 'keeper' | 'hands';
}

/** Barajın sıçrama yüksekliği ve süresi; animasyon da aynı fonksiyonu kullanır. */
/** Ayakta duran baraj oyuncusunun tepesi */
export const HEAD_TOP = 1.84;
export const JUMP_APEX = 0.36;
export const JUMP_V = Math.sqrt(2 * GRAVITY * JUMP_APEX);
export const JUMP_TIME = (2 * JUMP_V) / GRAVITY;
export const TAKEOFF = 0.1;

export function jumpHeight(p: Setup['wall'][number], t: number): number {
  if (!p.jump) return 0;
  const s = t - p.delay - TAKEOFF;
  return s <= 0 || s >= JUMP_TIME ? 0 : JUMP_V * s - (GRAVITY * s * s) / 2;
}

export function wallCapsules(setup: Setup, t: number): Capsule[] {
  const out: Capsule[] = [];
  for (const p of setup.wall) {
    const h = jumpHeight(p, t);
    const v = v3(0, h > 0 ? JUMP_V - GRAVITY * (t - p.delay - TAKEOFF) : 0, 0);
    const base = { v, e: 0.32, mu: 0.4, tag: 'wall' as const };
    out.push({ ...base, a: v3(p.x, h + 0.15, p.z), b: v3(p.x, h + 0.85, p.z), r: 0.15 });
    out.push({ ...base, a: v3(p.x, h + 0.95, p.z), b: v3(p.x, h + 1.34, p.z), r: 0.22 });
    out.push({ ...base, a: v3(p.x, h + 1.66, p.z), b: v3(p.x, h + 1.72, p.z), r: 0.115 });
  }
  return out;
}
