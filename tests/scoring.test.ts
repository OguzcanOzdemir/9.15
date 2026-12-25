import { describe, expect, it } from 'vitest';
import { cornerness, isTopCorner, scoreGoal } from '../src/core/scoring';
import { makeSetup, viewAngle } from '../src/physics/setup';

const at = (x: number, z: number) => ({ ...makeSetup(1, 0), ball: { x, z }, distance: Math.hypot(x, z), view: viewAngle(x, z) });
const mid = { x: 0, y: 1.2, t: 1 };

describe('puanlama', () => {
  it('uzak frikik daha çok puan getirir', () => {
    expect(scoreGoal({ setup: at(0, 28), crossing: mid }, 1).total).toBeGreaterThan(scoreGoal({ setup: at(0, 19), crossing: mid }, 1).total);
  });
  it('dar açı daha çok puan getirir', () => {
    expect(scoreGoal({ setup: at(16, 17), crossing: mid }, 1).angle).toBeGreaterThan(scoreGoal({ setup: at(0, 23.3), crossing: mid }, 1).angle);
  });
  it('doksan > alt köşe > orta', () => {
    expect(cornerness(3.4, 2.2)).toBeGreaterThan(cornerness(3.4, 0.15));
    expect(cornerness(-3.4, 0.15)).toBeGreaterThan(cornerness(0, 1.2));
    expect(isTopCorner(-3.4, 2.2)).toBe(true);
    expect(isTopCorner(0, 2.2)).toBe(false);
  });
  it('seri çarpanı artar ve 2 katta durur', () => {
    const t = (n: number) => scoreGoal({ setup: at(4, 22), crossing: mid }, n);
    expect(t(1).streak).toBe(1);
    expect(t(3).total).toBeGreaterThan(t(2).total);
    expect(t(10).streak).toBe(2);
  });
});
