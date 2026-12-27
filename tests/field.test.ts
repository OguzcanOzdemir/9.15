import { sceneOf } from '../src/actors/saka';
import { describe, expect, it } from 'vitest';
import { dodge, fieldSpots, laneEdge, spotAt } from '../src/actors/field';
import { travel } from '../src/actors/moves';
import { Deck, gatherAt, PARTIES, partyRun } from '../src/actors/party';
import { RECORD_DT } from '../src/physics/constants';
import { makeRng } from '../src/physics/rng';
import { endlessLevel, makeSetup } from '../src/physics/setup';
import { simulate } from '../src/physics/simulate';

const setups = Array.from({ length: 300 }, (_, i) => makeSetup(i * 13 + 1, i % 30, endlessLevel(i % 30)));

describe('sahadaki oyuncular', () => {
  it('topla kale arasını hiçbir zaman kapatmaz, sahada ve ceza sahasında durur', () => {
    for (const s of setups)
      for (const m of fieldSpots(s, 7).slice(1))
        for (let t = 0; t < 2.5; t += 0.1) {
          const p = spotAt(m, t);
          expect(p.z).toBeGreaterThan(2);
          expect(Math.abs(p.x)).toBeLessThan(33);
          const side = m.tx > laneEdge(s, 0, m.tz) ? 1 : -1;
          expect(side * (p.x - laneEdge(s, side, p.z))).toBeGreaterThan(1);
        }
  });
  it('barajın ve birbirlerinin içinde durmaz', () => {
    for (const s of setups) {
      const spots = fieldSpots(s, 7);
      spots.forEach((a, i) => {
        for (const w of s.wall) expect(Math.hypot(a.x - w.x, a.z - w.z)).toBeGreaterThan(0.7);
        for (const b of spots.slice(i + 1)) for (let t = 0; t < 2.5; t += 0.1) {
          const p = spotAt(a, t);
          const q = spotAt(b, t);
          expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(0.6);
        }
      });
    }
  });
  it('top, açılarak koşan oyuncuların içinden geçmez', () => {
    let hits = 0;
    let all = 0;
    setups.slice(0, 80).forEach((s, i) => {
      const r = makeRng(i + 5);
      const f = simulate(s, { x: (r() - 0.5) * 8, y: r() * 2.6, sag: (r() - 0.5) * 6, skew: r() - 0.5, power: r() });
      for (const m of fieldSpots(s, 7)) {
        const o = dodge(m, f);
        all++;
        for (let k = 0; k < f.frames; k++) {
          if (f.samples[k * 7 + 1]! > 1.9) continue;
          const p = spotAt(o, k * RECORD_DT);
          if (Math.hypot(f.samples[k * 7]! - p.x, f.samples[k * 7 + 2]! - p.z) < 0.3) {
            hits++;
            break;
          }
        }
      }
    });
    expect(hits / all).toBeLessThan(0.01);
  });
});

it('koşular sıçramadan ilerler ve durur', () => {
  for (const f of [(s: number) => travel(6, 5, s), (s: number) => travel(0.8, 5, s), ...PARTIES.map((k) => (s: number) => partyRun(k, s))]) {
    for (let s = 0; s < 4; s += 0.01) {
      const a = f(s);
      const b = f(s + 0.01);
      expect(b.d).toBeGreaterThanOrEqual(a.d - 1e-9);
      expect((b.d - a.d) / 0.01).toBeLessThan(6.2);
      expect(Math.abs(b.v - a.v)).toBeLessThan(0.15);
    }
    expect(f(4).v).toBeCloseTo(0, 5);
  }
});

describe('gol sevinci', () => {
  it("hepsi görülmeden hiçbiri yinelenmez, üst üste aynısı gelmez; kısa sevinçler ve yöre oyunları turda ikişer, sahneler birer kez gelir", () => {
    const deck = new Deck(makeRng(3));
    const seen: string[] = [];
    const turn = 2 * PARTIES.length - PARTIES.filter((k) => sceneOf(k)).length;
    for (let i = 0; i < turn * 20; i++) {
      seen.push(deck.next);
      deck.shown();
    }
    for (let i = 0; i < seen.length; i += turn) {
      const now = seen.slice(i, i + turn);
      expect(new Set(now).size).toBe(PARTIES.length);
      for (const d of ['guller', 'kolbasti', 'topal', 'halay', 'balik', 'krampon']) expect(now.filter((k) => k === d).length).toBe(2);
      expect(now.slice(0, 12)).toEqual(expect.arrayContaining(['guller', 'kolbasti', 'topal', 'halay', 'balik', 'krampon']));
    }
    for (let i = 1; i < seen.length; i++) expect(seen[i]).not.toBe(seen[i - 1]);
  });
  it('arkadaşlar golcünün ve birbirlerinin içinde durmaz', () => {
    const star = { x: 3, z: 9, yaw: 0.9 };
    for (const k of PARTIES) {
      const at = [star, ...[0, 1, 2, 3].map((i) => gatherAt(star, k, i))];
      at.forEach((a, i) => at.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.6)));
    }
  });
});
