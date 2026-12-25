import { describe, expect, it } from 'vitest';
import { curveOf, EVEN, powerFor, readStroke, type Point } from '../src/input/stroke';

/** (100, 600)'den (100, 300)'e, ortada bulge piksel sağa açılan çizgi */
const line = (bulge: number, ms = 300): Point[] =>
  Array.from({ length: 21 }, (_, i) => ({ x: 100 + Math.sin((i / 20) * Math.PI) * bulge, y: 600 - i * 15, t: (i / 20) * ms }));
const flat = (x: number, y: number) => ({ x: (x - 100) / 30, y: (320 - y) / 20 });

describe('çizgiyi okuma', () => {
  it('kavisin yönü ve miktarı falsoyu verir, el titremesi vermez', () => {
    expect(curveOf(line(100))).toBeGreaterThan(0.9);
    expect(curveOf(line(-100))).toBeLessThan(-0.9);
    expect(curveOf(line(25))).toBeGreaterThan(0.1);
    expect(curveOf(line(25))).toBeLessThan(0.5);
    expect(curveOf(line(6))).toBeCloseTo(0);
  });
  it('bir hamlede savrulan çizgi sert vurur, oyalanmak gücü değiştirmez', () => {
    expect(powerFor(120)).toBe(1);
    expect(powerFor(300)).toBeGreaterThan(EVEN);
    expect(powerFor(600)).toBe(EVEN);
    expect(powerFor(9000)).toBe(EVEN);
  });
  it('basıp beklemek gücü düşürmez', () => {
    const wait = [{ x: 100, y: 600, t: 0 }, ...line(0).map((p) => ({ ...p, t: p.t + 5000 }))];
    expect(readStroke(wait, 5300, flat)!.power).toBeGreaterThan(EVEN);
  });
  it('kısa, aşağı doğru ya da boşa giden çizgi vuruş değildir', () => {
    expect(readStroke(line(0).slice(0, 2), 20, flat)).toBeNull();
    expect(readStroke(line(0).reverse(), 300, flat)).toBeNull();
    expect(readStroke(line(0), 300, () => null)).toBeNull();
  });
  it('direğin kıl payı dışına çizilen vuruş içeri çekilir, çok dışarısı çekilmez', () => {
    const at = (x: number) => readStroke(line(0), 300, () => ({ x, y: 1 }))!.x;
    expect(at(3.7)).toBeCloseTo(3.4);
    expect(at(-3.7)).toBeCloseTo(-3.4);
    expect(at(5)).toBeGreaterThan(4);
    expect(at(2)).toBe(2);
  });
});
