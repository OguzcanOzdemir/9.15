import { describe, expect, it } from 'vitest';
import { applyTouch, judgeTap, KINDS, ringAt, strokeOf, TAP_AT, windowOf } from '../src/core/strike';
import { predict } from '../src/physics/predict';
import { makeSetup } from '../src/physics/setup';
import { solveShot, type Kind } from '../src/physics/shot';

const path = (kind: Kind, curve = 0) => {
  const s = { ...makeSetup(5, 0), ball: { x: 0, z: 23 }, wall: [], wind: 0 };
  return predict(s, solveShot(s.ball, strokeOf(kind, { x: 2.6, y: 1.6, curve })));
};
const peak = (kind: Kind) => Math.max(...path(kind).path.map((p) => p.y));

describe('vuruş anı', () => {
  it('halka tam vuruş anında topa oturur', () => {
    expect(ringAt(TAP_AT)).toBe(1);
    expect(ringAt(TAP_AT - 0.2)).toBeGreaterThan(1.3);
    expect(ringAt(TAP_AT + 0.1)).toBeLessThan(1);
  });
  it('pencere ustalıkla ve sert vuruşta daralır ama hep vurulabilir kalır', () => {
    expect(windowOf('plase', 1)).toBeLessThan(windowOf('plase', 0));
    expect(windowOf('fuze', 0)).toBeLessThan(windowOf('plase', 0));
    for (const k of Object.values(KINDS)) expect(windowOf(k.id, 1.15)).toBeGreaterThan(0.028);
  });
  it('hata büyüdükçe sapma büyür, tam vuruş çizileni bozmaz', () => {
    const s = strokeOf('plase', { x: 2, y: 1.5, curve: 0.5 });
    const y = (off: number) => {
      const { touch, late } = judgeTap(TAP_AT + off, 'plase', 0);
      return applyTouch(s, touch, late).y;
    };
    expect(y(0.03)).toBe(1.5);
    expect(y(-0.1)).toBeGreaterThan(1.5);
    expect(y(-0.2)).toBeGreaterThan(y(-0.1));
    expect(y(0.1)).toBeLessThan(1.5);
    expect(y(0.15)).toBeGreaterThan(0.3);
  });
  it('üç tür de çizilen yere gider ama başka yoldan', () => {
    for (const k of Object.values(KINDS)) {
      const p = path(k.id, 0.5);
      expect(p.end).toBe('goal');
      expect(p.path.at(-1)!.x).toBeCloseTo(2.6, 0);
    }
    expect(peak('yaprak')).toBeGreaterThan(peak('plase') + 0.8);
    expect(path('fuze').path.length).toBeLessThan(path('plase').path.length * 0.9);
  });
});
