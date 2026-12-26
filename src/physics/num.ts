/**
 * Her cihazda son bitine kadar aynı sonucu veren hesaplar. Math.sin ve benzerleri tarayıcıdan tarayıcıya
 * son basamakta değişebilir; o fark bir golü kurtarışa çevirir ve sunucunun puanı oyuncununkiyle tutmaz.
 * Burada yalnızca + - * / ve karekök var, onları standart kesin tanımlar. Katsayılar fdlibm'dendir.
 */
const HALF_PI_HI = 1.57079632673412561417;
const HALF_PI_LO = 6.07710050650619224932e-11;
const LN2_HI = 6.93147180369123816490e-1;
const LN2_LO = 1.90821492927058770002e-10;

/** Çeyrek tur içindeki sinüs ve kosinüs */
function sinKernel(x: number): number {
  const z = x * x;
  return x + x * z * (-1.66666666666666324348e-1 + z * (8.33333333332248946124e-3 + z * (-1.98412698298579493134e-4 + z * (2.75573137070700676789e-6 + z * (-2.50507602534068634195e-8 + z * 1.58969099521155010221e-10)))));
}
function cosKernel(x: number): number {
  const z = x * x;
  return 1 - (0.5 * z - z * z * (4.16666666666666019037e-2 + z * (-1.38888888888741095749e-3 + z * (2.48015872894767294178e-5 + z * (-2.75573143513906633035e-7 + z * (2.08757232129817482790e-9 + z * -1.13596475577881948265e-11))))));
}
function turn(x: number, shift: number): number {
  const n = Math.round(x / (HALF_PI_HI + HALF_PI_LO));
  const r = x - n * HALF_PI_HI - n * HALF_PI_LO;
  const q = (((n + shift) % 4) + 4) % 4;
  return q === 0 ? sinKernel(r) : q === 1 ? cosKernel(r) : q === 2 ? -sinKernel(r) : -cosKernel(r);
}
export const sin = (x: number): number => turn(x, 0);
export const cos = (x: number): number => turn(x, 1);

export function exp(x: number): number {
  if (x < -700) return 0;
  const k = Math.round(x / (LN2_HI + LN2_LO));
  const hi = x - k * LN2_HI;
  const lo = k * LN2_LO;
  const r = hi - lo;
  const t = r * r;
  const c = r - t * (1.66666666666666019037e-1 + t * (-2.77777777770155933842e-3 + t * (6.61375632143793436117e-5 + t * (-1.65339022054652515390e-6 + t * 4.13813679705723846039e-8))));
  let y = 1 - (lo - (r * c) / (2 - c) - hi);
  for (let i = 0; i < k; i++) y *= 2;
  for (let i = 0; i > k; i--) y *= 0.5;
  return y;
}

export function log(x: number): number {
  if (!(x > 0)) return x === 0 ? -Infinity : NaN;
  if (x === Infinity) return x;
  let k = 0;
  while (x > Math.SQRT2) {
    x *= 0.5;
    k++;
  }
  while (x < Math.SQRT1_2) {
    x *= 2;
    k--;
  }
  const f = x - 1;
  const s = f / (2 + f);
  const z = s * s;
  const R = z * (6.666666666666735130e-1 + z * (3.999999999940941908e-1 + z * (2.857142874366239149e-1 + z * (2.222219843214978396e-1 + z * (1.818357216161805012e-1 + z * (1.531383769920937332e-1 + z * 1.479819860511658591e-1))))));
  const h = 0.5 * f * f;
  return k * LN2_HI - (h - (s * (h + R) + k * LN2_LO) - f);
}

const ATAN = [
  3.33333333333329318027e-1, -1.99999999998764832476e-1, 1.42857142725034663711e-1, -1.11111104054623557880e-1, 9.09088713343650656196e-2, -7.69187620504482999495e-2,
  6.66107313738753120669e-2, -5.83357013379057348645e-2, 4.97687799461593236017e-2, -3.65315727442169155270e-2, 1.62858201153657823623e-2,
];
/** 0 ve üstü için */
function atan(x: number): number {
  let base = 0;
  if (x > 2.4375) {
    base = Math.PI / 2;
    x = -1 / x;
  } else if (x > 1.1875) {
    base = 9.82793723247329054082e-1;
    x = (x - 1.5) / (1 + 1.5 * x);
  } else if (x > 0.6875) {
    base = Math.PI / 4;
    x = (x - 1) / (x + 1);
  } else if (x > 0.4375) {
    base = 4.63647609000806093515e-1;
    x = (2 * x - 1) / (2 + x);
  }
  const z = x * x;
  let s = 0;
  for (let i = ATAN.length - 1; i >= 0; i--) s = z * (ATAN[i]! + s);
  return base - (x * s - x);
}
export function atan2(y: number, x: number): number {
  if (x === 0 && y === 0) return 0;
  const a = x === 0 ? Math.PI / 2 : atan(Math.abs(y / x));
  const b = x < 0 ? Math.PI - a : a;
  return y < 0 ? -b : b;
}

/** Math.hypot da tarayıcıya göre değişir */
export const hypot = (x: number, y: number, z = 0): number => Math.sqrt(x * x + y * y + z * z);
