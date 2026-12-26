import { HEAD_TOP, JUMP_APEX } from './bodies';
import { BALL_R, GRAVITY, WALL_DIST } from './constants';
import { clamp, cross, lerp, smooth, v3, type Vec3 } from './vec';
import { atan2, exp, hypot, log } from './num';

/** Vuruş: topun nereye, hangi yoldan ve ne sertlikte gideceği. Bütün motorun tek girdisi budur. */
export interface Strike {
  /** Kale düzleminde varacağı yer */
  x: number;
  y: number;
  /** Yolun düz çizgiden açıldığı uzaklık, m; + ise önce sağa açılır, sonra sola döner */
  sag: number;
  /** Kavisin yeri -1..1; + ise geç kıvrılır */
  skew: number;
  /** Sertlik 0..1 */
  power: number;
}

/** En sakin ve en sert vuruşun çıkış hızı, m/s */
export const MIN_SPEED = 24;
export const MAX_SPEED = 38;
export const MAX_SAG = 3.4;
/** Bunun altına giden vuruş yerden gider ve sıçrayan barajın altından geçebilir. */
export const LOW_Y = 0.3;
/** Havanın topu yavaşlatması, 1/s */
const DRAG = 0.3;
/** Barajın üstünden geçen topun bırakacağı boşluk dahil yükseklik */
const CLEAR = HEAD_TOP + JUMP_APEX + BALL_R + 0.1;
/** Rüzgârın topu varışta kaydırdığı uzaklık: her 1 m/s için m */
const DRIFT = 0.075;

/** Topun durduğu yerden kale merkezine yatay birim yön */
export function goalDir(ball: { x: number; z: number }): Vec3 {
  const l = hypot(ball.x, ball.z);
  return v3(-ball.x / l, 0, -ball.z / l);
}

/**
 * Topun ilk çarpmaya kadar izlediği yol. Kuvvetlerden değil doğrudan çizgiden üretilir:
 * top hep hedeflenen yere varır ve her sertlikte çizilen kavisi izler.
 */
export class Path {
  readonly strike: Strike;
  /** Kale düzlemine varış süresi, s */
  readonly time: number;
  /** Ayaktan çıkış hızı, m/s */
  readonly speed: number;
  readonly low: boolean;
  /** Çıkış yönü, kale merkezine göre radyan; + sağ */
  readonly yaw: number;
  /** Açısal hız, rad/s */
  readonly spin: Vec3;
  private readonly dx: number;
  private readonly dz: number;
  /** Yolun sağına bakan yatay birim yön */
  private readonly nx: number;
  private readonly nz: number;
  private readonly arc: number;
  private readonly drift: number;

  constructor(private readonly spot: { x: number; z: number }, s: Strike, wind = 0) {
    this.strike = { x: clamp(s.x, -9, 9), y: clamp(s.y, BALL_R, 6), sag: clamp(s.sag, -MAX_SAG, MAX_SAG), skew: clamp(s.skew, -0.7, 0.7), power: clamp(s.power, 0, 1) };
    const { x, y, sag, power } = this.strike;
    this.low = y < LOW_Y;
    this.dx = x - spot.x;
    this.dz = -spot.z;
    const d = hypot(this.dx, this.dz);
    this.nx = -this.dz / d;
    this.nz = this.dx / d;
    this.time = -log(1 - (DRAG * d) / lerp(MIN_SPEED, MAX_SPEED, power)) / DRAG;
    // Doğal yay süreyle büyür; barajın başlarının üstüne çizilen top her sertlikte barajı aşıp dalar
    const natural = (GRAVITY * this.time * this.time) / 8;
    const u = this.when(WALL_DIST / d) / this.time;
    const over = (CLEAR - lerp(BALL_R, y, WALL_DIST / d)) / (4 * u * (1 - u));
    this.arc = this.low ? 0 : lerp(natural, Math.max(natural, over), smooth(0.9, 1.4, y));
    this.drift = wind * DRIFT;
    const v = this.velocity(0);
    this.speed = hypot(v.x, v.y, v.z);
    const g = goalDir(spot);
    this.yaw = atan2(g.x * v.z - g.z * v.x, g.x * v.x + g.z * v.z);
    const roll = cross(v3(0, 1, 0), v3(this.dx / d, 0, this.dz / d));
    const top = this.low ? this.speed / BALL_R : lerp(8, 40, power);
    this.spin = v3(roll.x * top, 24 * sag, roll.z * top);
  }

  /** Yolun k oranına varılan an */
  private when(k: number): number {
    return -log(1 - k * (1 - exp(-DRAG * this.time))) / DRAG;
  }

  at(t: number): Vec3 {
    const { spot, strike: h } = this;
    const s = (1 - exp(-DRAG * t)) / (1 - exp(-DRAG * this.time));
    const u = t / this.time;
    const off = h.sag * 4 * s * (1 - s) * (1 + h.skew * (2 * s - 1));
    return v3(
      spot.x + this.dx * s + this.nx * off + this.drift * u * u,
      this.low ? BALL_R : Math.max(BALL_R, lerp(BALL_R, h.y, s) + this.arc * 4 * u * (1 - u)),
      spot.z + this.dz * s + this.nz * off,
    );
  }

  velocity(t: number): Vec3 {
    const e = 1e-3;
    const a = this.at(t);
    const b = this.at(t + e);
    return v3((b.x - a.x) / e, (b.y - a.y) / e, (b.z - a.z) / e);
  }
}
