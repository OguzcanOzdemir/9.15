import { describe, expect, it } from 'vitest';
import { dodge, fieldSpots, laneEdge, spotAt } from '../src/actors/field';
import { travel } from '../src/actors/moves';
import { danceOf, Deck, gatherAt, PARTIES, partyRun, type Party } from '../src/actors/party';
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
  /** Her oturumda n gol; oturumlar arasında yalnızca albüm kalır */
  const watch = (sessions: number, n: number) => {
    const seen: string[] = [];
    const album = { seen, add: (k: string) => void seen.push(k) };
    const rng = makeRng(3);
    for (let i = 0; i < sessions; i++) {
      const deck = new Deck(rng, album);
      for (let k = 0; k < n; k++) deck.shown();
    }
    return seen as Party[];
  };

  it('hepsi görülmeden hiçbiri yinelenmez, oyun her seferinde yeniden açılsa da', () => {
    for (const seen of [watch(1, 400), watch(80, 5)]) {
      const scenes = seen.filter((k) => danceOf(k));
      const all = PARTIES.filter((k) => danceOf(k)).length;
      expect(new Set(scenes.slice(0, all)).size).toBe(all);
      // Görülen sahne en az otuz sahne geçmeden dönmez
      scenes.forEach((k, i) => expect(scenes.slice(Math.max(0, i - 30), i)).not.toContain(k));
      expect(new Set(seen).size).toBe(PARTIES.length);
    }
  });

  it('uzun sahnelerin arasında kısa sevinç gelir', () => {
    const seen = watch(1, 200);
    for (let i = 0; i + 4 <= seen.length; i++) expect(seen.slice(i, i + 4).filter((k) => !danceOf(k)).length).toBe(1);
  });

  it('sıradaki sevinç görülene dek değişmez', () => {
    const deck = new Deck();
    const k = deck.next;
    for (let i = 0; i < 20; i++) expect(deck.next).toBe(k);
  });

  it('arkadaşlar golcünün ve birbirlerinin içinde durmaz', () => {
    const star = { x: 3, z: 9, yaw: 0.9 };
    for (const k of PARTIES) {
      const at = [star, ...[0, 1, 2, 3].map((i) => gatherAt(star, k, i))];
      at.forEach((a, i) => at.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.6)));
    }
  });
});
