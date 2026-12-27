import { describe, expect, it } from 'vitest';
import { Game, type GameEvents } from '../src/core/game';
import { ENGINE, judge, packShot, type Shot } from '../src/core/judge';
import { DUEL_SHOTS, setupFor, type Mode } from '../src/core/rules';
import { makeRng } from '../src/physics/rng';
import { simulate } from '../src/physics/simulate';

const quiet: GameEvents = { phase() {}, setup() {}, shot() {}, hit() {}, result() {}, replay() {}, over() {} };
const DAY = '2026-12-26';

/** Oyunu düzensiz karelerle, insan gibi hatalı vuruşlarla sonuna kadar oynar. */
function play(mode: Mode, seed: number): Game {
  /** Düelloda rakip hiç vurmaz */
  const kicks: (Shot | null)[] = [];
  const g: Game = new Game({ ...quiet, kick: (n, x) => void (kicks[n] = x) });
  const r = makeRng(seed);
  g.start(mode, seed);
  while (g.phase !== 'over') {
    if (g.phase === 'aim' && r() < 0.2) {
      const t = g.setup.target;
      g.shoot({ x: t.x + (r() - 0.5) * 1.6, y: Math.max(0.11, t.y + (r() - 0.5) * 1.2), sag: (r() - 0.5) * 3, skew: r() - 0.5, power: r() });
    }
    if (mode === 'duello' && g.phase === 'aim' && !g.mine && kicks.length <= g.kick) g.sync((kicks[g.kick] = null, kicks));
    g.update(0.004 + r() * 0.03);
    if (r() < 0.05) g.skip();
  }
  return g;
}
const sent = (g: Game): Shot[] => JSON.parse(JSON.stringify(g.results.map((x) => packShot(x.flight))));

describe('sunucunun doğrulaması', () => {
  it('oyuncunun gördüğü puanla aynı puanı bulur', () => {
    for (const mode of ['sonsuz', 'duello', 'sure'] as const)
      for (const seed of mode === 'sure' ? [4] : [1, 2, 3, 4]) {
        const g = play(mode, seed);
        const v = judge(mode, seed, null, sent(g));
        expect(v).toMatchObject({ total: g.total, goals: g.goals });
      }
  }, 30000);
  it('sonuç belli olunca durmak sonucu değiştirmez', () => {
    const r = makeRng(9);
    for (let i = 0; i < 120; i++) {
      const s = setupFor('sonsuz', i, i % 20);
      const k = { x: (r() - 0.5) * 8, y: r() * 2.7, sag: (r() - 0.5) * 4, skew: 0, power: r() };
      const a = simulate(s, k, 1);
      const b = simulate(s, k, 1, true);
      expect([b.outcome, b.decided]).toEqual([a.outcome, a.decided]);
      // Puanı belirleyen her şey; kaçan topun sonradan yuvarlandığı yer sayılmaz
      if (a.outcome === 'goal') for (const f of ['crossing', 'under', 'tip', 'launchSpeed'] as const) expect(b[f]).toEqual(a[f]);
    }
  }, 30000);
  it('uydurma, eksik ve uzatılmış oyunu geri çevirir', () => {
    const shots = sent(play('duello', 7));
    const ok = (x: unknown, mode: Mode = 'duello') => judge(mode, 7, mode === 'gunluk' ? DAY : null, x) !== null;
    expect(shots).toHaveLength(DUEL_SHOTS);
    expect(ok(shots)).toBe(true);
    expect(ok(shots.slice(1))).toBe(false);
    expect(ok([...shots, shots[0]])).toBe(false);
    expect(ok([[0, 1, 0, 0, 3, 1], ...shots.slice(1)])).toBe(false);
    expect(ok([['0', 1, 0, 0, 0, 1], ...shots.slice(1)])).toBe(false);
    expect(ok([[0, 1, 0, 0, null, 1], ...shots.slice(1)])).toBe(false);
    for (const x of [null, [], {}, 'x', [1], 5]) expect(ok(x)).toBe(false);
    // Üç can biter bitmez oyun biter; iki dakikaya sığmayan oyun sayılmaz
    const miss: Shot = [0, 6, 0, 0, 0.6, 1];
    expect(ok(Array(3).fill(miss), 'sonsuz')).toBe(true);
    expect(ok(Array(2).fill(miss), 'sonsuz')).toBe(true);
    expect(ok(Array(9).fill(miss), 'gunluk')).toBe(false);
    expect(ok(Array(4).fill(miss), 'sonsuz')).toBe(false);
    expect(ok(Array(40).fill(miss), 'sure')).toBe(true);
    expect(ok(Array(250).fill(miss), 'sure')).toBe(false);
    expect(ok(Array(10).fill(miss), 'gunluk')).toBe(true);
  }, 30000);
  it('fizik ya da puanlama değişirse ENGINE artırılır', () => {
    const r = makeRng(3);
    const shots: Shot[] = Array.from({ length: 40 }, (_, i) => [(r() - 0.5) * 6.4, 0.2 + r() * 2, (r() - 0.5) * 3, 0, r(), 1 + i / 7]);
    let hash = 0;
    shots.forEach(([x, y, sag, skew, power, age], i) => {
      const f = simulate(setupFor('sure', 5, i), { x, y, sag, skew, power }, age, true);
      for (const c of `${f.outcome}${f.decided}${f.crossing?.x}${f.tip.gap}`) hash = Math.imul(hash ^ c.charCodeAt(0), 0x01000193) >>> 0;
    });
    // Bu satır tutmuyorsa: ENGINE'i artır, yeni değeri yaz, sunucu işlevini yeniden yayınla
    expect({ engine: ENGINE, hash }).toEqual({ engine: 1, hash: 1380452816 });
  });
});
