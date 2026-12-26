import { describe, expect, it } from 'vitest';
import { cornerness, hitsTarget, isTopCorner, multFor, scoreGoal, type BonusId } from '../src/core/scoring';
import { makeSetup, targetAt, viewAngle, type Setup } from '../src/physics/setup';
import type { Flight } from '../src/physics/simulate';

const at = (x: number, z: number): Setup => ({ ...makeSetup(1, 0), ball: { x, z }, distance: Math.hypot(x, z), view: viewAngle(x, z) });
const goal = (o: Partial<Flight> = {}): Flight =>
  ({ setup: at(0, 18), crossing: { x: 0, y: 1.2, t: 1 }, events: [], decided: 1, under: false, tip: { gap: 9, t: 0 }, age: 0, launchSpeed: 25, strike: { sag: 0 }, ...o }) as Flight;
/** Hedefin tam ortasından gol */
const bull = (): Flight => { const s = at(0, 18); return goal({ setup: { ...s, target: { ...s.target, sway: 0 } }, crossing: { x: s.target.x, y: s.target.y, t: 1 } as Flight['crossing'] }); };
const ids = (f: Flight): BonusId[] => scoreGoal(f, 0).bonuses.map((b) => b.id);

describe('puanlama', () => {
  it('düz gol 100 puandır', () => expect(scoreGoal(goal(), 0).total).toBe(100));
  it('uzaklık ve dar açı daha çok puan getirir', () => {
    expect(scoreGoal(goal({ setup: at(0, 28) }), 0).total).toBeGreaterThan(scoreGoal(goal({ setup: at(0, 22) }), 0).total);
    expect(ids(goal({ setup: at(16, 17) }))).toContain('aci');
  });
  it('doksan > alt köşe > orta', () => {
    expect(cornerness(3.4, 2.2)).toBeGreaterThan(cornerness(3.4, 0.15));
    expect(cornerness(-3.4, 0.15)).toBeGreaterThan(cornerness(0, 1.2));
    expect(isTopCorner(-3.4, 2.2)).toBe(true);
    expect(isTopCorner(0, 2.2)).toBe(false);
    // Köşeye yalnızca yaklaşan gol doksan sayılmaz
    expect(isTopCorner(2.8, 1.75)).toBe(false);
    expect(isTopCorner(3.4, 1.6)).toBe(false);
    expect(isTopCorner(2.7, 2.2)).toBe(false);
  });
  it('özel goller ek puan alır', () => {
    expect(ids(goal({ under: true, tip: { gap: 0.1, t: 0.9 }, launchSpeed: 36 }))).toEqual(expect.arrayContaining(['alt', 'parmak', 'sert']));
    const post = { t: 0.9, type: 'post' as const, speed: 9, p: { x: 0, y: 0, z: 0 } };
    expect(ids(goal({ events: [post] }))).toContain('direk');
    expect(ids(goal({ events: [{ ...post, t: 1.4 }] }))).not.toContain('direk');
  });
  it('çarpan yalnızca hedef vurulunca gelir ve 5 katta durur, altın top ikiye katlar', () => {
    expect([1, 2, 3, 4, 50].map(multFor)).toEqual([2, 3, 4, 5, 5]);
    expect(scoreGoal(goal(), 3).mult).toBe(1);
    expect(scoreGoal(bull(), 0).mult).toBe(2);
    expect(scoreGoal(bull(), 3).mult).toBe(5);
    expect(scoreGoal(bull(), 0).total).toBeGreaterThan(5 * scoreGoal(goal(), 0).total);
    expect(scoreGoal(goal({ setup: { ...at(0, 18), twist: 'gold' } }), 0).total).toBe(200);
  });
  it('gezen hedefte topun geçtiği andaki yer sayılır', () => {
    let setup = makeSetup(3, 4);
    setup = { ...setup, target: { ...setup.target, x: 0, sway: 2.8, pace: 2 } };
    const g = targetAt(setup, 3);
    expect(hitsTarget({ setup, age: 2, crossing: { x: g.x, y: g.y, t: 1 } })).toBe(true);
    expect(hitsTarget({ setup, age: 2.8, crossing: { x: g.x, y: g.y, t: 1 } })).toBe(false);
  });
});
