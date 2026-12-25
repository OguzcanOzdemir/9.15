import { describe, expect, it } from 'vitest';
import { predict } from '../src/physics/predict';
import { makeSetup, SHOTS_PER_GAME } from '../src/physics/setup';
import { solveShot } from '../src/physics/shot';
import { simulate } from '../src/physics/simulate';

const setups = Array.from({ length: 80 }, (_, i) => makeSetup(500 + i, i % SHOTS_PER_GAME));

describe('nişan kılavuzu', () => {
  it('kaleyi bulacağını söylediği top baraja takılmaz ve auta gitmez', () => {
    let shown = 0;
    for (const s of setups)
      for (const [x, y, curve, power] of [[-2.8, 1.9, 0, 0.5], [2.8, 1.9, -0.6, 0.7], [0, 2, 0.8, 0.3], [-2.5, 0.8, 1, 0.6]] as const) {
        const shot = solveShot(s.ball, { x, y, curve, power });
        if (predict(s, shot).end !== 'goal') continue;
        shown++;
        expect(['goal', 'saved', 'post']).toContain(simulate(s, shot).outcome);
      }
    expect(shown).toBeGreaterThan(100);
  });
  it('barajın gövdesine çizilen top baraja takılır', () => {
    const s = setups[0]!;
    const m = s.wall[2]!;
    const k = s.ball.z / (s.ball.z - m.z);
    expect(predict(s, solveShot(s.ball, { x: s.ball.x + (m.x - s.ball.x) * k, y: 0.9, curve: 0, power: 0.7 })).end).toBe('wall');
  });
  it('rüzgârı gösterir', () => {
    const s = setups[0]!;
    const shot = solveShot(s.ball, { x: 0, y: 2, curve: 0, power: 0.5 });
    const end = (wind: number) => predict({ ...s, wall: [], wind }, shot).path.at(-1)!.x;
    expect(end(10)).toBeGreaterThan(end(0) + 0.3);
  });
});
