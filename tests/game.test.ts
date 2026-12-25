import { describe, expect, it } from 'vitest';
import { chargeAt, CHARGE_TIME, forgive, Game } from '../src/core/game';
import { SHOTS_PER_GAME } from '../src/physics/setup';

const quiet = { phase() {}, setup() {}, shot() {}, hit() {}, result() {}, replay() {}, over() {} };

describe('oyun akışı', () => {
  it('yeşili kıl payı kaçıran bırakış affedilir, uzak olan affedilmez', () => {
    const z = { from: 0.4, to: 0.6 };
    expect(forgive(0.65, z)).toBe(0.6);
    expect(forgive(0.35, z)).toBe(0.4);
    expect(forgive(0.5, z)).toBe(0.5);
    expect(forgive(0.8, z)).toBe(0.8);
    expect(forgive(0.8, null)).toBe(0.8);
  });
  it('gösterge dolup geri iner', () => {
    expect(chargeAt(CHARGE_TIME)).toBeCloseTo(1);
    expect(chargeAt(0)).toBeCloseTo(chargeAt(2 * CHARGE_TIME - 1e-9));
  });
  it('kısa dokunuş vurmaz; on atış hızlıca biter ve puanlar toplanır', () => {
    const g = new Game(quiet, () => 11);
    g.start();
    g.press();
    g.update(0.05);
    g.release();
    expect(g.phase).toBe('aim');
    let time = 0;
    while (g.phase !== 'over') {
      if (g.phase === 'aim') g.press();
      if (g.phase === 'charge' && g.zone && g.power > (g.zone.from + g.zone.to) / 2) g.release();
      g.update(1 / 60);
      time += 1 / 60;
      expect(time).toBeLessThan(70);
    }
    expect(g.results).toHaveLength(SHOTS_PER_GAME);
    expect(g.total).toBe(g.results.reduce((a, r) => a + r.score.total, 0));
    expect(g.results.every((r) => ['goal', 'saved', 'post'].includes(r.flight.outcome))).toBe(true);
  });
});
