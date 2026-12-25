import { describe, expect, it } from 'vitest';
import { openYaw, powerZone, predict } from '../src/physics/predict';
import { makeSetup, SHOTS_PER_GAME } from '../src/physics/setup';
import { MAX_YAW } from '../src/physics/shot';
import { simulate } from '../src/physics/simulate';

const contact = { x: 0, y: -0.35 };
const setups = Array.from({ length: 60 }, (_, i) => makeSetup(500 + i, i % SHOTS_PER_GAME));

describe('nişan kılavuzu', () => {
  it('her atış kaleyi bulan bir güçle ve barajın açık tarafına bakarak başlar', () => {
    for (const s of setups) {
      expect(Math.abs(openYaw(s))).toBeLessThan(MAX_YAW);
      const z = powerZone(s, { yaw: openYaw(s), contact });
      expect(z).not.toBeNull();
      expect(z!.to - z!.from).toBeGreaterThan(0.1);
    }
  });
  it('yeşil bölgede bırakılan top baraja takılmaz ve auta gitmez', () => {
    for (const s of setups)
      for (const [dy, x] of [[0, 0], [0.08, -0.5], [-0.08, 0.5]] as const) {
        const aim = { yaw: openYaw(s) + dy, contact: { x, y: -0.45 } };
        const z = powerZone(s, aim);
        if (!z) continue;
        for (const k of [0.05, 0.5, 0.95]) expect(['goal', 'saved', 'post']).toContain(simulate(s, { ...aim, power: z.from + (z.to - z.from) * k }).outcome);
      }
  });
  it('barajın üstüne yerden vuruş baraja takılır', () => {
    const s = setups[0]!;
    const m = s.wall[Math.floor(s.wall.length / 2)]!;
    const yaw = Math.atan2(m.x - s.ball.x, s.ball.z - m.z) - Math.atan2(-s.ball.x, s.ball.z);
    expect(predict(s, { yaw, contact: { x: 0, y: 0.4 }, power: 0.7 }).end).toBe('wall');
  });
});
