import { BOX_D, BOX_W, GOAL_W, WALL_DIST } from './constants';
import { makeRng, range } from './rng';
import { clamp, lerp } from './vec';
import { atan2, cos, exp, hypot, sin } from './num';

/** Atışa özel sürpriz: rüzgâr, gezen hedef, çift puanlı altın top, usta kaleci, altı kişilik baraj */
export type Twist = 'none' | 'wind' | 'moving' | 'gold' | 'boss' | 'mega';

export interface Setup {
  index: number;
  twist: Twist;
  /** Yandan esen rüzgâr, m/s; + sağa */
  wind: number;
  /** Kalecinin ustalığı 0..1 */
  skill: number;
  seed: number;
  ball: { x: number; z: number };
  distance: number;
  /** Topun gördüğü kale açısı, radyan */
  view: number;
  /** Barajdaki oyuncuların yeri; hepsi topa bakar */
  wall: { x: number; z: number; jump: boolean; delay: number }[];
  /** Barajın kapattığı taraf: -1 sol, +1 sağ */
  wallSide: -1 | 1;
  keeper: { x: number; z: number };
  /** Kaledeki bonus hedefi: kale düzleminde merkez ve yarıçap */
  target: { x: number; y: number; r: number; /** Gezinme genliği (m) ve hızı (rad/s) */ sway: number; pace: number };
}

export const SHOTS_PER_GAME = 10;

/** Kaleyi iki direk arasından gören açı */
export function viewAngle(x: number, z: number): number {
  const h = GOAL_W / 2;
  return atan2(h - x, z) - atan2(-h - x, z);
}

/** Hedefin s saniye sonraki yeri */
export const targetAt = (s: Setup, age: number): { x: number; y: number; r: number } => ({
  x: s.target.x + (s.target.sway ? sin(age * s.target.pace) * s.target.sway : 0), y: s.target.y, r: s.target.r,
});

/** Sonsuz modda zorluk hızla başlar, sonra yavaşça tavana yaklaşır. */
export const endlessLevel = (index: number): number => 1 - exp(-index / 13);

function pickTwist(r: () => number, index: number): Twist {
  if (index < 2) return 'none';
  // Her beşinci atış usta kaleciyle düellodur
  if (index % 5 === 4) return 'boss';
  if (r() < 0.42) return 'none';
  return (['wind', 'moving', 'gold', 'mega'] as const)[Math.floor(r() * 4)]!;
}

/** i. atışın dizilişi. t (0..1) zorluktur: mesafe, açı ve kaleci onunla sertleşir. */
export function makeSetup(gameSeed: number, index: number, t = Math.min(1, index / (SHOTS_PER_GAME - 1))): Setup {
  const seed = (Math.imul(gameSeed ^ 0x9e15, 0x01000193) + index * 7919) >>> 0;
  const r = makeRng(seed);
  const twist = pickTwist(makeRng(seed ^ 0x7157), index);
  const distance = clamp(lerp(18.5, 24, t) + range(r, -1.4, 2), 18, 26);
  const side = r() < 0.5 ? -1 : 1;
  const off = side * range(r, 2, lerp(24, 42, t)) * (Math.PI / 180);
  let x = sin(off) * distance;
  let z = cos(off) * distance;
  // Serbest vuruş ceza sahasının dışından atılır
  if (z < BOX_D + 0.6 && Math.abs(x) < BOX_W / 2 + 0.6) z = BOX_D + 0.6 + r();
  x = Math.round(x * 100) / 100;
  z = Math.round(z * 100) / 100;
  const dist = hypot(x, z);
  const view = viewAngle(x, z);

  const count = twist === 'mega' ? 6 : dist < 20.5 ? 5 : dist < 24.5 ? 4 : 3;
  // Baraj yakın direği kapatır, orta bölgede taraf rastgele seçilir
  const wallSide: -1 | 1 = Math.abs(x) < 2.5 ? (r() < 0.5 ? -1 : 1) : x < 0 ? -1 : 1;
  const nx = wallSide * (GOAL_W / 2) - x;
  const l = hypot(nx, z);
  const dx = nx / l;
  const dz = -z / l;
  const cx = x + dx * WALL_DIST;
  const cz = z + dz * WALL_DIST;
  // Dizilme ekseni: bakışa dik, kale ortasına doğru
  let ax = -dz;
  let az = dx;
  if (ax * -wallSide < 0) {
    ax = -ax;
    az = -az;
  }
  const jump = r() < 0.8;
  const wall = Array.from({ length: count }, (_, i) => {
    const s = (i - 0.55) * 0.5;
    return { x: cx + ax * s, z: cz + az * s, jump: jump && r() < 0.92, delay: range(r, 0, 0.08) };
  });
  // Ortaya yakın durur: açık köşe de barajın üstünden yakın köşe de bedava değildir
  const keeper = { x: clamp(-wallSide * range(r, -0.25, 0.25) + (x / dist) * 0.7, -1.7, 1.7), z: range(r, 0.35, 0.8) };
  // Hedef hep kenarda durur ve oyun ilerledikçe küçülür
  const moving = twist === 'moving';
  const target = {
    x: moving ? 0 : (r() < 0.5 ? -1 : 1) * range(r, 2.35, 2.85), y: moving || r() < 0.6 ? range(r, 1.6, 1.85) : range(r, 0.65, 0.85), r: lerp(0.55, 0.42, t),
    sway: moving ? 2.8 : 0, pace: lerp(1.3, 2.1, t),
  };
  const wind = twist === 'wind' ? (r() < 0.5 ? -1 : 1) * range(r, 7, lerp(10, 15, t)) : 0;
  const skill = clamp(twist === 'boss' ? 0.8 + 0.4 * t : 0.35 + 0.6 * t, 0, 1.15);
  return { index, seed, twist, wind, skill, ball: { x, z }, distance: dist, view, wall, wallSide, keeper, target };
}
