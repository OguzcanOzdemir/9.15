// Tarayıcı projesinde node türleri yok; dosyayı yalnızca bu test okur
// @ts-expect-error
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { atan2, cos, exp, hypot, log, sin } from '../src/physics/num';

describe('her cihazda aynı hesap', () => {
  it('bilinen fonksiyonlarla aynı değeri verir', () => {
    for (let i = -4000; i <= 4000; i++) {
      const x = i * 0.0137;
      expect(Math.abs(sin(x) - Math.sin(x))).toBeLessThan(1e-14);
      expect(Math.abs(cos(x) - Math.cos(x))).toBeLessThan(1e-14);
      expect(Math.abs(exp(x / 3) / Math.exp(x / 3) - 1)).toBeLessThan(1e-14);
      const p = Math.exp(x / 5);
      expect(Math.abs(log(p) - Math.log(p))).toBeLessThan(1e-14 * (1 + Math.abs(x)));
      for (const y of [-3, -0.2, 0, 0.7, 40]) expect(Math.abs(atan2(y, x) - Math.atan2(y, x)) % (2 * Math.PI)).toBeLessThan(1e-14);
    }
    expect(hypot(3, 4)).toBe(5);
    expect(hypot(2, 3, 6)).toBe(7);
  });
  it('sonucu belirleyen kodda tarayıcıya göre değişen hesap yoktur', () => {
    const files = [...(readdirSync('src/physics') as string[]).map((f) => `src/physics/${f}`), 'src/core/scoring.ts', 'src/core/rules.ts'];
    for (const f of files) {
      const code = (readFileSync(f, 'utf8') as string).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');
      expect(code.match(/Math\.(?!(sqrt|abs|min|max|floor|ceil|round|sign|imul|PI|SQRT2|SQRT1_2)\b)\w+|\*\*|Date\b|performance/g), f).toBeNull();
    }
  });
});
