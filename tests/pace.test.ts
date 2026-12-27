import { describe, expect, it } from 'vitest';
import { Pace } from '../src/scene/pace';

const run = (p: Pace, n: number, ms: (p: Pace) => number) => {
  for (let i = 0; i < n; i++) p.frame(ms(p));
};
/** Süresi piksel sayısıyla artan, ekranla eşlenen telefon; load: tam netlikte bir karenin işi, ms */
const phone = (load: number) => (p: Pace) => Math.ceil((load * (0.25 + 0.75 * (p.dpr / p.max) ** 2)) / 16.7) * 16.7;

describe('görüntü netliği', () => {
  it('pil tasarrufunda kare 30\'a kilitlenince netlik düşmez', () => {
    const p = new Pace(1.75, 2);
    run(p, 1800, () => 33.3);
    expect(p).toMatchObject({ dpr: 1.75, dim: 0, strained: false });
  });
  it('yetişemeyen telefonda düşer, hızlanır, ama bulanıklaşmaz', () => {
    const p = new Pace(1.75, 2);
    run(p, 1200, phone(24));
    expect(p.dpr).toBeLessThan(1.75);
    expect(p.dpr).toBeGreaterThanOrEqual(1.25);
    expect(phone(24)(p)).toBeCloseTo(16.7);
  });
  it('yük geçince kısa sürede yeniden netleşir', () => {
    const p = new Pace(1.75, 2);
    run(p, 200, (x) => 14 + 14 * (x.dpr / x.max) ** 2);
    expect(p.dpr).toBeLessThan(1.75);
    run(p, 60 * 12, () => 16.7);
    expect(p).toMatchObject({ dpr: 1.75, dim: 0 });
  });
  it('dört dakika boyunca arada bir ağırlaşan oyunda netlik erimez', () => {
    const p = new Pace(1.75, 2);
    for (let i = 0; i < 10; i++) {
      run(p, 160, (x) => 10 + 16 * (x.dpr / x.max) ** 2);
      run(p, 1300, () => 16.7);
    }
    expect(p.dpr).toBe(1.75);
  });
});
