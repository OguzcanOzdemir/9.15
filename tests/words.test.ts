import { describe, expect, it } from 'vitest';
import { makeRng } from '../src/physics/rng';
import { FUN, LED, RING, Shuffle, STAR, WORDS } from '../src/scene/words';

describe('tribün yazıları', () => {
  it('sözler bol, birbirinden farklı, bezine sığar ve büyük harflidir', () => {
    expect(WORDS.length).toBeGreaterThanOrEqual(96);
    for (const [list, most] of [[WORDS, 32], [FUN, 32], [[STAR], 32], [LED, 21], [RING, 18]] as const) {
      expect(new Set(list).size).toBe(list.length);
      for (const w of list) {
        const lines = w.split('\n');
        expect(lines.length, w).toBeLessThanOrEqual(2);
        for (const l of lines) expect(l.length, w).toBeLessThanOrEqual(most);
        expect(w.toLocaleUpperCase('tr'), w).toBe(w);
      }
    }
  });

  it('dört atış boyunca hiçbir söz yinelenmez, art arda iki atışta ortak söz olmaz', () => {
    for (const [list, n] of [[WORDS, 16], [FUN, 8], [LED, 3], [RING, 3]] as const) {
      const bag = new Shuffle(list, makeRng(5));
      const sets = Array.from({ length: 60 }, () => bag.take(n));
      sets.forEach((s, i) => {
        expect(new Set(s).size).toBe(n);
        if (i) expect(s.filter((w) => sets[i - 1]!.includes(w))).toEqual([]);
      });
      expect(new Set(sets.slice(0, Math.floor(list.length / n)).flat()).size).toBe(Math.floor(list.length / n) * n);
    }
  });
});
