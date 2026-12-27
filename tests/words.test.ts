import { describe, expect, it } from 'vitest';
import { makeRng } from '../src/physics/rng';
import { LED, RING, Shuffle, WORDS } from '../src/scene/words';

describe('tribün yazıları', () => {
  it('sözler bol, birbirinden farklı, bezine sığar ve büyük harflidir', () => {
    expect(WORDS.length).toBeGreaterThanOrEqual(96);
    for (const [list, most] of [[WORDS, 32], [LED, 21], [RING, 18]] as const) {
      expect(new Set(list).size).toBe(list.length);
      for (const w of list) {
        expect(w.length, w).toBeLessThanOrEqual(most);
        expect(w.toLocaleUpperCase('tr'), w).toBe(w);
      }
    }
  });

  it('dört atış boyunca hiçbir söz yinelenmez, art arda iki atışta ortak söz olmaz', () => {
    for (const [list, n] of [[WORDS, 24], [LED, 3], [RING, 3]] as const) {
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
