import { flyStep, ground, makeBall, type Ball } from './ball';
import { BALL_R } from './constants';
import type { Setup } from './setup';
import { add, clamp, cross, lerp, scale, v3, type Vec3 } from './vec';

/** Plase: falsolu yerleştirme. Füze: sert ve düz. Yaprak: barajın üstünden aşıp birden düşen top. */
export type Kind = 'plase' | 'fuze' | 'yaprak';
/** Ayağın topa ne zaman değdiği */
export type Touch = 'tam' | 'iyi' | 'erken' | 'gec';

/** Oyuncunun çizdiği vuruş */
export interface Stroke {
  /** Kale düzleminde nişan alınan yer */
  x: number;
  y: number;
  /** Çizginin kavisi -1..1; + ise top önce sağa açılır, sonra sola döner */
  curve: number;
  /** Vuruşun sertliği 0..1 */
  power: number;
  kind?: Kind;
  touch?: Touch;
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
/** Tam kavisin topu topla hedef arasındaki doğrudan açtığı uzaklık, m. Topun dönüşü buna biraz daha ekler. */
const MAX_SAG = 1.7;
/** Yaprak vuruşta topu aşağı çeken ek ivme, m/s² */
export const LEAF = 8;
const MAX_YAW = 0.95;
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
export function launch(spot: { x: number; z: number }, shot: Pick<ShotInput, 'yaw' | 'loft' | 'speed' | 'curve' | 'power' | 'low' | 'kind'>): Ball {
  const dir = turn(goalDir(spot), shot.yaw);
  const v = add(scale(dir, shot.speed * Math.cos(shot.loft)), v3(0, shot.speed * Math.sin(shot.loft), 0));
  // Sert vuruşta ayak topun üstünü sıyırır: top barajı aşınca dalar
  const top = shot.low ? 10 : lerp(6, 46, shot.power);
  const w = add(v3(0, 105 * shot.curve, 0), cross(v3(0, 1, 0), dir), top);
  const b = makeBall(v3(spot.x, BALL_R, spot.z), v, w);
  // Falso uçuş süresine göre ayarlanır: sert vuruş da yavaş vuruş da çizilen kavisi izler
  const ahead = shot.speed * Math.cos(shot.loft) * Math.max(0.3, Math.cos(shot.yaw)) * (shot.low ? 0.75 : 0.88);
  const time = Math.hypot(spot.x, spot.z) / ahead;
  const g = goalDir(spot);
  const pull = (8 * MAX_SAG * shot.curve) / (time * time);
  const drop = shot.kind === 'yaprak' && !shot.low ? LEAF : 0;
  if (pull || drop) b.swerve = v3(g.z * pull, -drop, -g.x * pull);
  return b;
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
  let curve = clamp(stroke.curve, -1, 1);
  const power = clamp(stroke.power, 0, 1);
  const low = y < LOW_Y;
  const { kind, touch } = stroke;
  let shot: ShotInput = { x, y, curve, power, low, kind, touch, yaw: 0, loft: 0, speed: MIN_SPEED };
  // Seçilen hız oraya yetmiyorsa vuruş biraz sertleşir; dar açıya sığmayan kavis de azalır
  for (let speed = lerp(MIN_SPEED, MAX_SPEED, power), n = 0; n < 12; speed = Math.min(44, speed * 1.07), curve *= 0.85, n++) {
    const base = { x, y, curve, power, low, kind, touch };
    const d = Math.hypot(spot.x, spot.z);
    let yaw = Math.atan2(x - spot.x, spot.z) - Math.atan2(-spot.x, spot.z) + Math.atan((curve * 4 * (MAX_SAG + 0.7)) / d);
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
