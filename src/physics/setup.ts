import { BOX_D, BOX_W, GOAL_W, WALL_DIST } from './constants';
import { makeRng, range } from './rng';
import { clamp, lerp } from './vec';

export interface Setup {
  index: number;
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
  target: { x: number; y: number; r: number };
}

export const SHOTS_PER_GAME = 10;

/** Kaleyi iki direk arasından gören açı */
export function viewAngle(x: number, z: number): number {
  const h = GOAL_W / 2;
  return Math.atan2(h - x, z) - Math.atan2(-h - x, z);
}

/** i. atışın dizilişi. Mesafe ve açı oyun ilerledikçe zorlaşır. */
export function makeSetup(gameSeed: number, index: number): Setup {
  const seed = (Math.imul(gameSeed ^ 0x9e15, 0x01000193) + index * 7919) >>> 0;
  const r = makeRng(seed);
  const t = index / (SHOTS_PER_GAME - 1);
  const distance = clamp(lerp(18.5, 27, t) + range(r, -1.4, 2.4), 18, 30);
  const side = r() < 0.5 ? -1 : 1;
  const off = side * range(r, 2, lerp(24, 42, t)) * (Math.PI / 180);
  let x = Math.sin(off) * distance;
  let z = Math.cos(off) * distance;
  // Serbest vuruş ceza sahasının dışından atılır
  if (z < BOX_D + 0.6 && Math.abs(x) < BOX_W / 2 + 0.6) z = BOX_D + 0.6 + r();
  x = Math.round(x * 100) / 100;
  z = Math.round(z * 100) / 100;
  const dist = Math.hypot(x, z);
  const view = viewAngle(x, z);

  const count = dist < 20.5 ? 5 : dist < 24.5 ? 4 : dist < 28 ? 3 : 2;
  // Baraj yakın direği kapatır, orta bölgede taraf rastgele seçilir
  const wallSide: -1 | 1 = Math.abs(x) < 2.5 ? (r() < 0.5 ? -1 : 1) : x < 0 ? -1 : 1;
  const nx = wallSide * (GOAL_W / 2) - x;
  const l = Math.hypot(nx, z);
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
    return { x: cx + ax * s, z: cz + az * s, jump: jump && r() < 0.92, delay: range(r, 0.08, 0.2) };
  });
  const keeper = { x: clamp(-wallSide * range(r, 0.1, 0.65) + (x / dist) * 0.7, -1.7, 1.7), z: range(r, 0.35, 0.8) };
  // Hedef hep kenarda durur ve oyun ilerledikçe küçülür
  const target = { x: (r() < 0.5 ? -1 : 1) * range(r, 2.35, 2.85), y: r() < 0.5 ? range(r, 0.65, 0.85) : range(r, 1.55, 1.8), r: lerp(0.52, 0.38, t) };
  return { index, seed, ball: { x, z }, distance: dist, view, wall, wallSide, keeper, target };
}
