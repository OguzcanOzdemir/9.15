import { AIR, BALL_R, GRAVITY, STEP } from './constants';
import { add, cross, dot, len, scale, sub, v3, type Vec3 } from './vec';

export interface Ball {
  p: Vec3;
  v: Vec3;
  /** Açısal hız, rad/s */
  w: Vec3;
  /** Yönelim (x, y, z, w) */
  q: [number, number, number, number];
  /** Vuruşun falsosu ve yaprağın düşüşü: yönü değişmeyen ivme, m/s². İlk çarpmada biter. */
  swerve: Vec3 | null;
}

export const makeBall = (p: Vec3, v: Vec3 = v3(), w: Vec3 = v3()): Ball => ({ p, v, w, q: [0, 0, 0, 1], swerve: null });

/** Sürüklenme katsayısı: yavaş topta sınır tabaka laminer kalır ve direnç artar. */
export const dragCoef = (speed: number): number => 0.2 + 0.22 / (1 + Math.exp((speed - 11) / 1.8));

/** Magnus katsayısı: dönüş oranı S = r·ω / v ile artar. */
export const liftCoef = (spin: number, speed: number): number =>
  spin < 1e-3 || speed < 1e-3 ? 0 : 1 / (2 + speed / (BALL_R * spin));

/** Falso, ekranda okunsun diye gerçekten biraz güçlüdür. */
const LIFT = 1.4;

export function airAccel(ground: Vec3, w: Vec3, wind = 0): Vec3 {
  // Hava kuvvetleri topun rüzgâra göre hızından doğar
  const v = wind ? v3(ground.x - wind, ground.y, ground.z) : ground;
  const s = len(v);
  const a = scale(v, -AIR * dragCoef(s) * s);
  a.y -= GRAVITY;
  const spin = len(w);
  const c = cross(w, v);
  const cl = len(c);
  if (cl > 1e-6) return add(a, c, (LIFT * AIR * liftCoef(spin, s) * s * s) / cl);
  return a;
}

/** Serbest uçuşta bir sabit adım (orta nokta yöntemi) */
export function flyStep(b: Ball, dt = STEP, wind = 0): void {
  const a1 = airAccel(b.v, b.w, wind);
  const a = airAccel(add(b.v, a1, dt / 2), b.w, wind);
  const f = b.swerve ? add(a, b.swerve) : a;
  b.p = add(add(b.p, b.v, dt), f, (dt * dt) / 2);
  b.v = add(b.v, f, dt);
  b.w = scale(b.w, 1 - 0.14 * dt);
}

export function spinStep(b: Ball, dt = STEP): void {
  const [x, y, z, w] = b.q;
  const { x: a, y: c, z: d } = b.w;
  const h = dt / 2;
  const n: Ball['q'] = [
    x + h * (a * w + c * z - d * y),
    y + h * (c * w + d * x - a * z),
    z + h * (d * w + a * y - c * x),
    w + h * (-a * x - c * y - d * z),
  ];
  const l = Math.hypot(...n);
  b.q = [n[0] / l, n[1] / l, n[2] / l, n[3] / l];
}

/**
 * Temas çözümü: n topa doğru birim normal, vb yüzey hızı, e sekme, mu sürtünme.
 * İçi boş küre olduğu için teğetsel etkin kütle oranı 2/5'tir. Çarpma hızını döndürür.
 */
export function bounce(b: Ball, n: Vec3, vb: Vec3, e: number, mu: number): number {
  const arm = scale(n, -BALL_R);
  const rel = add(sub(b.v, vb), cross(b.w, arm));
  const vn = dot(rel, n);
  if (vn >= 0) return 0;
  const jn = -(1 + e) * vn;
  b.v = add(b.v, n, jn);
  const vt = add(rel, n, -vn);
  const s = len(vt);
  if (s > 1e-6) {
    const j = scale(vt, -Math.min(mu * jn, 0.4 * s) / s);
    b.v = add(b.v, j);
    b.w = add(b.w, cross(arm, j), 1.5 / (BALL_R * BALL_R));
  }
  return -vn;
}

/** Çim teması: sekme, sürtünme ve yuvarlanma direnci */
export function ground(b: Ball, dt = STEP): number {
  if (b.p.y > BALL_R) return 0;
  b.p.y = BALL_R;
  if (b.v.y >= 0) return 0;
  const slow = b.v.y > -0.35;
  const hit = bounce(b, v3(0, 1, 0), v3(), slow ? 0 : 0.58, 0.45);
  if (slow) {
    b.v.y = 0;
    const s = Math.hypot(b.v.x, b.v.z);
    const k = s > 0 ? Math.max(0, s - 1.5 * dt) / s : 0;
    b.v.x *= k;
    b.v.z *= k;
    b.w = scale(b.w, k);
  }
  return slow ? 0 : hit;
}
