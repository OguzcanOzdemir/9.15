export type Rng = () => number;

/** mulberry32: tohumdan tekrarlanabilir rastgele sayı */
export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const range = (r: Rng, lo: number, hi: number): number => lo + (hi - lo) * r();
/** Yaklaşık normal dağılım, standart sapma ~1 */
export const gauss = (r: Rng): number => (r() + r() + r() + r() - 2) * 1.73;
