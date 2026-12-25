import { describe, expect, it } from 'vitest';
import { curveOf, EVEN, flickOf, powerFor, readStroke, type Point } from '../src/input/stroke';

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
  it('sertliği parmağın bırakırkenki hızı belirler', () => {
    const at = (ms: number) => powerFor(flickOf(line(0, ms), ms, 800));
    expect(at(120)).toBe(1);
    expect(at(260)).toBeGreaterThan(EVEN);
    expect(at(260)).toBeLessThan(1);
    expect(at(900)).toBe(EVEN);
  });
  it('durup bırakan parmak sakin vurur, bekleyip savuran sert vurur', () => {
    expect(powerFor(flickOf(line(0, 120), 320, 800))).toBe(EVEN);
    const wait = [{ x: 100, y: 600, t: 0 }, ...line(0, 120).map((p) => ({ ...p, t: p.t + 5000 }))];
    expect(powerFor(flickOf(wait, 5120, 800))).toBe(1);
  });
  it('kısa, aşağı doğru ya da boşa giden çizgi vuruş değildir', () => {
    expect(readStroke(line(0).slice(0, 2), EVEN, flat)).toBeNull();
    expect(readStroke(line(0).reverse(), EVEN, flat)).toBeNull();
    expect(readStroke(line(0), EVEN, () => null)).toBeNull();
  });
  it('direğin kıl payı dışına çizilen vuruş içeri çekilir, çok dışarısı çekilmez', () => {
    const at = (x: number) => readStroke(line(0), EVEN, () => ({ x, y: 1 }))!.x;
    expect(at(3.7)).toBeCloseTo(3.4);
    expect(at(-3.7)).toBeCloseTo(-3.4);
    expect(at(5)).toBeGreaterThan(4);
    expect(at(2)).toBe(2);
  });
});
