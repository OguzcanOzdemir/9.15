import { BALL_R } from './constants';
import { makeBall, type Ball } from './ball';
import { add, clamp, cross, lerp, scale, v3, type Vec3 } from './vec';

export interface ShotInput {
  /** Kale merkezine göre yön, radyan; + sağ */
  yaw: number;
  /** Topun üzerinde vurulan yer, birim daire; +x sağ, +y yukarı */
  contact: { x: number; y: number };
  /** 0..1 */
  power: number;
}

export const MAX_YAW = 0.5;
export const MIN_SPEED = 12;
export const MAX_SPEED = 33;

const deg = Math.PI / 180;

/** Temas yüksekliğine göre çıkış açısı: alt yükseltir, üst alçak tutar. */
export const loftFor = (cy: number): number => (cy < 0 ? lerp(7.5, 27, -cy) : lerp(7.5, 1, cy)) * deg;

/** Topun durduğu yerden kale merkezine yatay birim yön */
export function goalDir(ball: { x: number; z: number }): Vec3 {
  const l = Math.hypot(ball.x, ball.z);
  return v3(-ball.x / l, 0, -ball.z / l);
}

export function turn(d: Vec3, yaw: number): Vec3 {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return v3(d.x * c - d.z * s, 0, d.x * s + d.z * c);
}

/** Vuruşu topun ilk hızına ve dönüşüne çevirir. */
export function launch(spot: { x: number; z: number }, shot: ShotInput): Ball {
  const r = Math.hypot(shot.contact.x, shot.contact.y);
  const k = r > 1 ? 1 / r : 1;
  const cx = shot.contact.x * k;
  const cy = shot.contact.y * k;
  const p = clamp(shot.power, 0, 1);
  const dir = turn(goalDir(spot), clamp(shot.yaw, -MAX_YAW, MAX_YAW));
  // Merkezden kaçan vuruşta enerjinin bir kısmı dönüşe gider
  const speed = lerp(MIN_SPEED, MAX_SPEED, p) * (1 - 0.16 * Math.min(1, r * r));
  const loft = loftFor(cy);
  const v = add(scale(dir, speed * Math.cos(loft)), v3(0, speed * Math.sin(loft), 0));
  const drive = 0.45 + 0.55 * p;
  // Sola vuruş sağa falso: -y ekseni. Yan vuruş ayağın topu sarmasıyla biraz öne dönüş de verir.
  const side = 68 * cx * drive;
  const top = (cy > 0 ? 34 * cy : 9 * cy) * drive + 24 * Math.abs(cx) * drive;
  const w = add(v3(0, side, 0), cross(v3(0, 1, 0), dir), top);
  return makeBall(v3(spot.x, BALL_R, spot.z), v, w);
}
