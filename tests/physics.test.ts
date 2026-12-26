import { describe, expect, it } from 'vitest';
import { bounce, flyStep, ground, makeBall } from '../src/physics/ball';
import { BALL_R, BOX_D, BOX_W, GOAL_H, GOAL_W, GRAVITY, POST_R, POST_X, STEP, WALL_DIST } from '../src/physics/constants';
import { at, FORE_ARM, J, JOINTS, massCenter, Ragdoll, shape, SHIN, THIGH, UPPER_ARM } from '../src/physics/body';
import { Keeper, stance } from '../src/physics/keeper';
import { makeRng } from '../src/physics/rng';
import { makeSetup, SHOTS_PER_GAME, viewAngle } from '../src/physics/setup';
import { hitCapsule, sampleFlight, simulate } from '../src/physics/simulate';
import { Path, type Strike } from '../src/physics/strike';
import { len, sub, v3 } from '../src/physics/vec';

const spot = { x: 0, z: 22 };
const strike = (o: Partial<Strike> = {}): Strike => ({ x: 0, y: 1.6, sag: 0, skew: 0, power: 0.5, ...o });
/** Yolun verilen z'yi kestiği yer */
function cut(p: Path, z: number) {
  let t = 0;
  while (p.at(t).z > z) t += STEP;
  return { ...p.at(t), t };
}

describe('vuruşun yolu', () => {
  it('her yerden, her sertlikte ve kaviste hedefe varır', () => {
    for (const from of [spot, { x: -14, z: 19 }, { x: 9, z: 24 }])
      for (const x of [-3.4, 0, 3.4])
        for (const y of [0.11, 0.6, 1.5, 2.2])
          for (const sag of [-3, 0, 1.5])
            for (const power of [0, 0.5, 1]) {
              const p = new Path(from, strike({ x, y, sag, power }));
              const e = p.at(p.time);
              expect(Math.hypot(e.x - x, e.y - y, e.z)).toBeLessThan(1e-3);
              expect(Math.hypot(p.at(0).x - from.x, p.at(0).z - from.z)).toBeLessThan(1e-6);
              // Top hep kaleye doğru ilerler
              for (let t = 0; t < p.time; t += 0.05) expect(p.velocity(t).z).toBeLessThan(0);
            }
  });
  it('sert vuruş daha erken varır, hız gerçek bir frikiğin aralığındadır', () => {
    const at = (power: number) => new Path(spot, strike({ power }));
    expect(at(1).time).toBeLessThan(at(0.5).time);
    expect(at(0.5).time).toBeLessThan(at(0).time);
    expect(at(0).speed * 3.6).toBeGreaterThan(80);
    expect(at(1).speed * 3.6).toBeLessThan(155);
  });
  it('kavis iki yana simetriktir ve sertlikle kaybolmaz', () => {
    for (const power of [0, 1]) {
      const r = new Path(spot, strike({ sag: 2, power }));
      const l = new Path(spot, strike({ sag: -2, power }));
      expect(cut(r, 11).x).toBeCloseTo(-cut(l, 11).x, 5);
      expect(cut(r, 11).x).toBeGreaterThan(1.9);
    }
  });
  it('başların üstüne çizilen top her sertlikte sıçrayan barajı aşar', () => {
    for (let g = 0; g < 40; g++) {
      const s = makeSetup(g, g % 10);
      for (const power of [0, 0.5, 1])
        for (const x of [-3.2, 0, 3.2]) {
          // Kaleciden dönen top baraja çarpabilir; sayılan yalnızca vuruşun kendisi
          const hit = simulate(s, strike({ x, y: 1.5, power })).events.find((e) => ['wall', 'post', 'keeper'].includes(e.type));
          expect(hit?.type).not.toBe('wall');
        }
    }
  }, 20000);
  it('yere çizilen top yerden gider', () => {
    const p = new Path(spot, strike({ x: 3, y: 0.11 }));
    expect(p.low).toBe(true);
    for (let t = 0; t < p.time; t += 0.05) expect(p.at(t).y).toBeCloseTo(BALL_R);
  });
  it('rüzgâr topu savurur', () => {
    const end = (wind: number) => {
      const p = new Path(spot, strike(), wind);
      return p.at(p.time).x;
    };
    expect(end(12)).toBeGreaterThan(0.6);
    expect(end(-12)).toBeCloseTo(-end(12));
  });
});

describe('top uçuşu', () => {
  it('hava direnci topu yavaşlatır, yer çekimi aşağı çeker', () => {
    const b = makeBall(v3(0, 5, 0), v3(0, 0, -30));
    flyStep(b, 0.01);
    expect(-b.v.z).toBeLessThan(30);
    expect(b.v.y).toBeCloseTo(-GRAVITY * 0.01, 3);
  });
  it('sekme enerji üretmez ve top durur', () => {
    const b = makeBall(v3(0, 2, 0), v3(3, 0, -4), v3(5, 40, 9));
    for (let i = 0; i < 12 / STEP; i++) {
      flyStep(b);
      ground(b);
      expect(b.p.y).toBeGreaterThanOrEqual(BALL_R - 1e-9);
      expect(b.p.y).toBeLessThanOrEqual(2.001);
    }
    expect(Math.hypot(b.v.x, b.v.z)).toBeLessThan(0.05);
  });
  it('temas çözümü hızı yüzeyden dışarı çevirir', () => {
    const b = makeBall(v3(), v3(2, -10, 0));
    expect(bounce(b, v3(0, 1, 0), v3(), 0.5, 0.4)).toBeCloseTo(10);
    expect(b.v.y).toBeCloseTo(5);
    expect(b.v.x).toBeLessThan(2);
  });
});

describe('çarpışmalar', () => {
  it('en sert şut bile direğin içinden geçmez', () => {
    const post = { a: v3(0, 0, 0), b: v3(0, 3, 0), r: POST_R, v: v3(), e: 0.68, mu: 0.25, tag: 'post' as const };
    for (let o = -0.15; o <= 0.15; o += 0.01) {
      const b = makeBall(v3(o, 1.5, 1.003), v3(0, 0, -38));
      let hit = 0;
      for (let i = 0; i < 60; i++) {
        flyStep(b);
        hit = Math.max(hit, hitCapsule(b, post));
      }
      expect(hit).toBeGreaterThan(0);
    }
  });
});

describe('diziliş', () => {
  it('kurallara uygun ve tekrarlanabilir', () => {
    for (let g = 0; g < 200; g++)
      for (let i = 0; i < SHOTS_PER_GAME; i++) {
        const s = makeSetup(g, i);
        expect(makeSetup(g, i)).toEqual(s);
        expect(s.ball.z > BOX_D || Math.abs(s.ball.x) > BOX_W / 2).toBe(true);
        expect(s.wall.length).toBeGreaterThanOrEqual(2);
        for (const w of s.wall) {
          const d = Math.hypot(w.x - s.ball.x, w.z - s.ball.z);
          expect(d).toBeGreaterThanOrEqual(WALL_DIST - 1e-6);
          expect(d).toBeLessThan(WALL_DIST + 0.4);
          expect(w.z).toBeGreaterThan(1);
        }
        expect(Math.abs(s.keeper.x)).toBeLessThan(GOAL_W / 2);
      }
  });
  it('kaleyi gören açı merkezden uzaklaştıkça daralır', () => {
    expect(viewAngle(0, 20)).toBeGreaterThan(viewAngle(10, 20));
    expect(viewAngle(0, 20)).toBeGreaterThan(viewAngle(0, 28));
  });
});

describe('kaleci', () => {
  /** Kaleciyi topsuz, verilen noktaya atlatır; her adımda look çağrılır. */
  const dive = (x: number, y: number, look: (k: Keeper, t: number) => void, seed = 1, until = 3) => {
    const s = { ...makeSetup(20, seed), keeper: { x: 0, z: 0.35 }, skill: 1 };
    const r = makeRng(seed);
    const k = new Keeper(s, r);
    let done = false;
    for (let t = STEP; t < until; t += STEP) {
      if (!done && t > k.react - 0.07) {
        k.decide(t, () => ({ t: 0.85, x, y, straightX: x }), r);
        done = true;
      }
      k.step(t, STEP);
      look(k, t);
    }
    return k;
  };
  const spots = [[-3, 0.3], [3, 2], [-2, 1.2], [0, 2.4], [0.2, 0.2], [2.6, 0.6]] as const;

  it('kemiklerinin boyu değişmez, yere gömülmez, ışınlanmaz', () => {
    for (const [x, y] of spots)
      for (const seed of [1, 2, 3])
        dive(x, y, ({ body }, t) => {
          for (const [i, j, l] of [[J.shL, J.elL, UPPER_ARM], [J.elR, J.haR, FORE_ARM], [J.hipL, J.knL, THIGH], [J.knR, J.ftR, SHIN]] as const)
            expect(Math.abs(len(sub(at(body.x, i), at(body.x, j))) - l)).toBeLessThan(0.05);
          for (let i = 0; i < JOINTS; i++) {
            expect(at(body.x, i).y).toBeGreaterThan(0.03);
            if (t > 2 * STEP) expect(len(at(body.v, i))).toBeLessThan(18);
          }
        }, seed);
    // Binlerce adım denetler; dolu işlemcide varsayılan 5 saniyeyi aşabilir
  }, 20000);
  it('havadayken ağırlık merkezine yalnızca yer çekimi etki eder', () => {
    let n = 0;
    for (const [x, y] of [[3, 2], [-2.8, 1.6]] as const) {
      const v: { t: number; v: number; x: number }[] = [];
      dive(x, y, (k, t) => {
        const free = k.diving && k.landed === Infinity && [J.ftL, J.ftR, J.knL, J.knR].every((i) => at(k.body.x, i).y > 0.12);
        if (free && t > 0.6) v.push({ t, v: massCenter(k.body.v).y, x: massCenter(k.body.v).x });
      });
      const a = v[5]!;
      const b = v[Math.floor(v.length * 0.8)]!;
      expect((b.v - a.v) / (b.t - a.t)).toBeCloseTo(-GRAVITY, 0);
      expect(b.x).toBeCloseTo(a.x, 1);
      n += v.length;
    }
    expect(n).toBeGreaterThan(100);
  });
  it('dalıştan sonra yere düşer ve yeniden ayağa kalkar', () => {
    for (const x of [-3, 3]) {
      const k = dive(x, 0.6, () => undefined, 1, 3.4);
      expect(k.landed).toBeLessThan(1.6);
      k.mood = 1;
      expect(at(k.body.x, J.head).y).toBeGreaterThan(1.3);
    }
  });
  it('topun çarptığı kol geri gider, itme korunur', () => {
    const b = new Ragdoll();
    shape(stance({ x: 0, z: 0 }), b.x);
    b.push(J.haL, J.haL, 0, v3(0, 0, -4));
    expect(at(b.v, J.haL).z).toBeLessThan(-1);
    expect(massCenter(b.v).z).toBeCloseTo(-4 / 80, 3);
  });
});

describe('atış simülasyonu', () => {
  const shots = Array.from({ length: 400 }, (_, i) => {
    const r = makeRng(i + 1);
    const setup = makeSetup(i, i % 10);
    return simulate(setup, { x: (r() - 0.5) * 8.4, y: r() * 2.8, sag: (r() - 0.5) * 6, skew: r() - 0.5, power: r() });
  });
  it('çarpmayan top yolundan çıkmaz ve dışarı çizilen gol olmaz', () => {
    for (const f of shots) {
      if (f.events.some((e) => ['wall', 'post', 'keeper'].includes(e.type))) continue;
      const o = { p: v3(), q: [0, 0, 0, 1] as [number, number, number, number] };
      sampleFlight(f, f.path.time / 2, o);
      const p = f.path.at(f.path.time / 2);
      expect(len(v3(o.p.x - p.x, o.p.y - p.y, o.p.z - p.z))).toBeLessThan(0.02);
      const inside = Math.abs(f.crossing!.x) < GOAL_W / 2 - BALL_R && f.crossing!.y < GOAL_H - BALL_R;
      if (inside) expect(f.outcome).toBe('goal');
    }
  });
  it('kaleci ortaya gelen yavaş topu kurtarır, köşe ne bedava ne imkânsızdır', () => {
    const n = { soft: 0 };
    const corner = { slow: 0, hard: 0, near: 0 };
    for (let i = 0; i < 60; i++) {
      const setup = { ...makeSetup(i, 6), wall: makeSetup(i, 6).wall.slice(0, 1) };
      if (simulate(setup, strike({ x: setup.keeper.x + 0.4, y: 1.5, power: 0.1 })).outcome === 'saved') n.soft++;
      const to = (side: number, power: number) => Number(simulate(setup, strike({ x: side * setup.wallSide * 3.1, y: 1.7, power })).outcome === 'goal');
      corner.slow += to(-1, 0.1);
      corner.hard += to(-1, 0.9);
      // Barajın üstünden yakın köşe de bedava gol değildir
      corner.near += to(1, 0.9);
    }
    expect(n.soft).toBeGreaterThan(50);
    expect(corner.hard).toBeGreaterThan(corner.slow);
    for (const k of [corner.hard, corner.near]) {
      expect(k).toBeGreaterThan(20);
      expect(k).toBeLessThan(52);
    }
  });
  it('yerden giden top sıçrayan barajın altından geçebilir', () => {
    let under = 0;
    for (let i = 0; i < 40; i++) {
      const setup = makeSetup(i, 1);
      const w = setup.wall[1]!;
      const k = setup.ball.z / (setup.ball.z - w.z);
      const f = simulate(setup, strike({ x: setup.ball.x + (w.x - setup.ball.x) * k, y: 0.11, power: 0.6 }));
      if (f.under) under++;
    }
    expect(under).toBeGreaterThan(4);
  });
  it('aynı girdi aynı sonucu verir', () => {
    const f = shots[5]!;
    const g = simulate(f.setup, f.strike);
    expect(g.outcome).toBe(f.outcome);
    expect(g.samples).toEqual(f.samples);
  });
  it('gol yalnızca top direklerin arasından geçince verilir', () => {
    const goals = shots.filter((f) => f.outcome === 'goal');
    expect(goals.length).toBeGreaterThan(3);
    for (const f of goals) {
      expect(Math.abs(f.crossing!.x)).toBeLessThan(POST_X);
      expect(f.crossing!.y).toBeLessThan(GOAL_H);
      expect(f.events.some((e) => e.type === 'goal')).toBe(true);
    }
    for (const f of shots.filter((s) => s.outcome !== 'goal')) expect(f.events.some((e) => e.type === 'goal')).toBe(false);
  });
  it('file topu tutar, sayılar geçerli kalır', () => {
    for (const f of shots) {
      expect(f.samples.every(Number.isFinite)).toBe(true);
      expect(f.duration).toBeLessThanOrEqual(7.1);
      // Kaleciden seken gol, çizgiyi geçtikten sonra dışarı yuvarlanabilir
      if (f.outcome !== 'goal' || f.events.some((e) => e.type === 'keeper')) continue;
      const o = { p: v3(), q: [0, 0, 0, 1] as [number, number, number, number] };
      sampleFlight(f, f.duration, o);
      expect(o.p.z).toBeLessThan(0.3);
      expect(o.p.z).toBeGreaterThan(-3);
      expect(Math.abs(o.p.x)).toBeLessThan(POST_X + 0.6);
    }
  });
  it('kayıt okuma ekran hızından bağımsızdır', () => {
    const f = shots[0]!;
    const a = { p: v3(), q: [0, 0, 0, 1] as [number, number, number, number] };
    const b = { p: v3(), q: [0, 0, 0, 1] as [number, number, number, number] };
    for (let i = 0; i < 60; i++) sampleFlight(f, i / 60, a);
    for (let i = 0; i < 119; i++) sampleFlight(f, i / 120, b);
    sampleFlight(f, 59 / 60, b);
    expect(len(v3(a.p.x - b.p.x, a.p.y - b.p.y, a.p.z - b.p.z))).toBeLessThan(1e-9);
  });
});
