import { describe, expect, it } from 'vitest';
import { powerOf, readStroke, type Point, type View } from '../src/input/stroke';
import { BALL_R } from '../src/physics/constants';
import { Path, type Strike } from '../src/physics/strike';
import { v3, type Vec3 } from '../src/physics/vec';

const W = 390;
const H = 844;
const spot = { x: 0, z: 22 };

/** Oyundaki dikey telefon kamerasının iğne deliği karşılığı: topun 6,8 m gerisinde, 12,6° aşağı bakar */
const view: View = (() => {
  const eye = v3(0.15, 3.1, spot.z + 6.8);
  const a = (12.6 * Math.PI) / 180;
  const f = v3(0, -Math.sin(a), -Math.cos(a));
  const up = v3(0, Math.cos(a), -Math.sin(a));
  const k = H / 2 / Math.tan((47.8 * Math.PI) / 360);
  return {
    height: H,
    screen: (p: Vec3) => {
      const d = v3(p.x - eye.x, p.y - eye.y, p.z - eye.z);
      const z = d.y * f.y + d.z * f.z;
      return { x: W / 2 + (d.x / z) * k, y: H / 2 - ((d.y * up.y + d.z * up.z) / z) * k };
    },
    goal: (px: number, py: number) => {
      const sx = (px - W / 2) / k;
      const sy = (H / 2 - py) / k;
      const d = v3(sx, f.y + up.y * sy, f.z + up.z * sy);
      const t = -eye.z / d.z;
      const y = eye.y + d.y * t;
      if (y >= 0.12) return { x: eye.x + d.x * t, y, short: 0 };
      const g = -eye.y / d.y;
      const gz = eye.z + d.z * g;
      if (spot.z - gz < 0.5) return null;
      return { x: spot.x + ((eye.x + d.x * g - spot.x) * spot.z) / (spot.z - gz), y: 0.11, short: gz / spot.z };
    },
  };
})();

const ball = view.screen(v3(spot.x, BALL_R, spot.z));
/** Toptan kaledeki noktaya, ortada bulge piksel sağa açılan ve part oranında yarıda kesilen fiske */
function flick(x: number, y: number, bulge = 0, ms = 200, part = 1): Point[] {
  const e = view.screen(v3(x, y, 0));
  const l = Math.hypot(e.x - ball.x, e.y - ball.y);
  const n = { x: -(e.y - ball.y) / l, y: (e.x - ball.x) / l };
  return Array.from({ length: 25 }, (_, i) => {
    const k = (i / 24) * part;
    const o = bulge * 4 * k * (1 - k);
    return { x: ball.x + (e.x - ball.x) * k + n.x * o, y: ball.y + (e.y - ball.y) * k + n.y * o, t: (i / 24) * ms };
  });
}
const read = (pts: Point[], now = pts[pts.length - 1]!.t): Strike => readStroke(pts, now, spot, view)!;

describe('fiskeyi okuma', () => {
  it('top parmağın kalktığı yere gider', () => {
    for (const [x, y] of [[-3, 1.9], [0, 1.2], [2.6, 0.7]] as const) {
      const s = read(flick(x, y));
      expect(s.x).toBeCloseTo(x, 1);
      expect(s.y).toBeCloseTo(y, 1);
      expect(Math.abs(s.sag)).toBeLessThan(0.1);
    }
  });
  it('top ekranda çizilen izin üstünden çıkar ve falsosu gözle görülür', () => {
    for (const x of [-2.8, 0, 2.8])
      for (const bulge of [-60, -35, 35, 60])
        for (const ms of [130, 400]) {
          const pts = flick(x, 1.8, bulge, ms);
          const path = new Path(spot, read(pts));
          expect(Math.sign(path.strike.sag)).toBe(Math.sign(bulge));
          expect(Math.abs(path.strike.sag)).toBeGreaterThan(Math.abs(bulge) > 50 ? 0.9 : 0.5);
          // Çizginin alt yarısında sapma, topun ekrandaki boyunu (yaklaşık 28 piksel) geçmez
          const half = (pts[0]!.y + pts[pts.length - 1]!.y) / 2;
          for (let i = 1; i < 60; i++) {
            const p = view.screen(path.at((path.time * i) / 60));
            if (p.y < half) break;
            expect(Math.min(...pts.map((q) => Math.hypot(q.x - p.x, q.y - p.y)))).toBeLessThan(28);
          }
        }
  });
  it('hızlı fiske sert, yavaş fiske sakin vurur; topun üstünde beklemek soğutmaz', () => {
    const at = (ms: number) => read(flick(0, 1.8, 0, ms)).power;
    expect(at(120)).toBeGreaterThan(0.95);
    expect(at(280)).toBeGreaterThan(0.3);
    expect(at(280)).toBeLessThan(0.75);
    expect(at(900)).toBe(0);
    const held = [{ ...ball, t: -3000 }, ...flick(0, 1.8, 0, 120)];
    expect(read(held, 120).power).toBeGreaterThan(0.85);
  });
  it('çizginin sonunda oyalanan fiske soğur, titreyen parmak hız kazanmaz', () => {
    const pts = flick(2, 1.8, 0, 200);
    expect(powerOf(pts, 700, H)).toBeLessThan(powerOf(pts, 200, H));
    const shaky = pts.map((p, i) => ({ ...p, x: p.x + (i % 2 ? 40 : -40) }));
    expect(powerOf(shaky, 500, H)).toBeLessThan(0.5);
  });
  it('kaleye varmadan biten hızlı fiske de aynı yöne havalanır', () => {
    const s = read(flick(-2.4, 1.2, 0, 90, 0.5));
    expect(s.x).toBeLessThan(-1.2);
    expect(s.y).toBeGreaterThan(1);
    expect(s.y).toBeLessThan(2.3);
  });
  it('kalenin dibinde biten çizgi yerden gider', () => {
    expect(new Path(spot, read(flick(2, 0.02))).low).toBe(true);
  });
  it('kısa ya da aşağı doğru hareket vuruş değildir', () => {
    expect(readStroke(flick(0, 1.8).slice(0, 2), 10, spot, view)).toBeNull();
    expect(readStroke(flick(0, 1.8).reverse(), 200, spot, view)).toBeNull();
    expect(readStroke(flick(0, 1.8), 200, spot, { ...view, goal: () => null })).toBeNull();
  });
  it('direğin kıl payı dışına giden vuruş içeri çekilir, çok dışarısı çekilmez', () => {
    expect(read(flick(3.5, 1.2)).x).toBeCloseTo(3.4, 1);
    expect(read(flick(-3.5, 1.2)).x).toBeCloseTo(-3.4, 1);
    // Direğin dışına çizilen top dışarı gider
    expect(read(flick(3.95, 1.2)).x).toBeGreaterThan(3.66 + 0.11);
    expect(read(flick(5, 1.2)).x).toBeGreaterThan(4);
  });
});
