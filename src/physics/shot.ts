import { flyStep, ground, makeBall, type Ball } from './ball';
import { BALL_R } from './constants';
import type { Setup } from './setup';
import { add, clamp, cross, lerp, scale, v3, type Vec3 } from './vec';

/** Oyuncunun çizdiği vuruş */
export interface Stroke {
  /** Kale düzleminde nişan alınan yer */
  x: number;
  y: number;
  /** Çizginin kavisi -1..1; + ise top önce sağa açılır, sonra sola döner */
  curve: number;
  /** Çizginin hızı 0..1 */
  power: number;
}

/** Çözülmüş vuruş: topun ayaktan çıkışı */
export interface ShotInput extends Stroke {
  /** Kale merkezine göre yön, radyan; + sağ */
  yaw: number;
  /** Çıkış açısı, radyan */
  loft: number;
  speed: number;
  /** Yerden giden vuruş */
  low: boolean;
}

export const MIN_SPEED = 18.5;
export const MAX_SPEED = 36;
const MAX_YAW = 0.75;
const MAX_LOFT = 0.72;
/** Bunun altına çizilen vuruş yerden gider ve sıçrayan barajın altından geçebilir. */
export const LOW_Y = 0.3;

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
export function launch(spot: { x: number; z: number }, shot: Pick<ShotInput, 'yaw' | 'loft' | 'speed' | 'curve' | 'power' | 'low'>): Ball {
  const dir = turn(goalDir(spot), shot.yaw);
  const v = add(scale(dir, shot.speed * Math.cos(shot.loft)), v3(0, shot.speed * Math.sin(shot.loft), 0));
  // Sert vuruşta ayak topun üstünü sıyırır: top barajı aşınca dalar
  const top = shot.low ? 10 : lerp(6, 46, shot.power);
  const w = add(v3(0, 105 * shot.curve, 0), cross(v3(0, 1, 0), dir), top);
  return makeBall(v3(spot.x, BALL_R, spot.z), v, w);
}

const DT = 1 / 120;

/** Engelsiz ve rüzgârsız uçuşta topun kale düzlemini kestiği yer */
function arrive(spot: Setup['ball'], shot: Parameters<typeof launch>[1]): { x: number; y: number } | null {
  const b = launch(spot, shot);
  for (let i = 0; i < 3.2 / DT; i++) {
    const p = b.p;
    flyStep(b, DT);
    if (shot.low) ground(b, DT);
    if (b.p.z <= 0) {
      const k = p.z / (p.z - b.p.z);
      return { x: lerp(p.x, b.p.x, k), y: lerp(p.y, b.p.y, k) };
    }
    if (b.v.z > -2) return null;
  }
  return null;
}

/** Çizilen noktaya giden yönü ve çıkış açısını Newton yöntemiyle bulur. Rüzgârı bilerek hesaba katmaz. */
export function solveShot(spot: Setup['ball'], stroke: Stroke): ShotInput {
  const x = clamp(stroke.x, -9, 9);
  const y = clamp(stroke.y, 0.1, 6);
  const curve = clamp(stroke.curve, -1, 1);
  const power = clamp(stroke.power, 0, 1);
  const low = y < LOW_Y;
  const base = { x, y, curve, power, low };
  let shot: ShotInput = { ...base, yaw: 0, loft: 0, speed: MIN_SPEED };
  // Seçilen hız oraya yetmiyorsa vuruş biraz sertleşir
  for (let speed = lerp(MIN_SPEED, MAX_SPEED, power); speed < 44; speed *= 1.07) {
    const d = Math.hypot(spot.x, spot.z);
    let yaw = Math.atan2(x - spot.x, spot.z) - Math.atan2(-spot.x, spot.z) + curve * 0.14;
    let loft = low ? 0.02 : (y + 6.2 * (d / speed) ** 2) / d;
    const at = (a: number, l: number) => arrive(spot, { ...base, yaw: a, loft: l, speed });
    for (let i = 0; i < 9; i++) {
      const c = at(yaw, loft);
      if (!c) {
        loft += low ? 0 : 0.05;
        if (low || loft > MAX_LOFT) break;
        continue;
      }
      const ex = x - c.x;
      const ey = low ? 0 : y - c.y;
      if (Math.abs(ex) < 0.015 && Math.abs(ey) < 0.015) return { ...base, yaw, loft, speed };
      const e = 0.002;
      const a = at(yaw + e, loft);
      const l = low ? null : at(yaw, loft + e);
      if (!a || (!low && !l)) break;
      const xa = (a.x - c.x) / e;
      if (low) yaw += ex / xa;
      else {
        const ya = (a.y - c.y) / e;
        const xl = (l!.x - c.x) / e;
        const yl = (l!.y - c.y) / e;
        const det = xa * yl - xl * ya;
        if (Math.abs(det) < 1e-6) break;
        yaw += clamp((ex * yl - xl * ey) / det, -0.25, 0.25);
        loft += clamp((xa * ey - ya * ex) / det, -0.12, 0.12);
      }
      yaw = clamp(yaw, -MAX_YAW - 0.4, MAX_YAW + 0.4);
      loft = clamp(loft, -0.02, MAX_LOFT);
    }
    shot = { ...base, yaw, loft, speed };
  }
  return shot;
}
