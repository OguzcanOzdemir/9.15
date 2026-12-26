import { describe, expect, it } from 'vitest';
import { dramaOf, Game, LIVES, START_TIME, type GameEvents, type Mode } from '../src/core/game';
import { daySeed } from '../src/core/rules';
import { SHOTS_PER_GAME } from '../src/physics/setup';
import type { Strike } from '../src/physics/strike';

const quiet: GameEvents = { phase() {}, setup() {}, shot() {}, hit() {}, result() {}, replay() {}, over() {} };
const DT = 1 / 60;
const over: Strike = { x: 0, y: 6, sag: 0, skew: 0, power: 0.6 };
const corner = (g: Game): Strike => ({ x: g.setup.wallSide * -2.9, y: 1.8, sag: 0, skew: 0, power: 0.8 });

/** Oyunu verilen vuruşlarla sonuna kadar oynar, geçen süreyi döndürür. think: her atıştan önce beklenen süre */
function play(g: Game, mode: Mode, strike: (i: number) => Strike, think = 0, limit = 600): number {
  g.start(mode, 11);
  let time = 0;
  let aim = 0;
  while (g.phase !== 'over' && time < limit) {
    aim = g.phase === 'aim' ? aim + DT : 0;
    if (aim > think) g.shoot(strike(g.index));
    g.update(DT);
    time += DT;
  }
  return time;
}
/** Vurur ve sonuç görünene kadar ilerletir. */
function kick(g: Game, s: Strike): void {
  g.shoot(s);
  const n = g.results.length;
  while (g.results.length === n) g.update(DT);
}

describe('oyun akışı', () => {
  it('günün maçı on atıştır, hızlı biter ve puanlar toplanır', () => {
    const g = new Game(quiet);
    const time = play(g, 'gunluk', () => corner(g));
    expect(g.results).toHaveLength(SHOTS_PER_GAME);
    expect(time).toBeLessThan(45);
    expect(g.goals).toBeGreaterThan(5);
    expect(g.total).toBe(g.results.reduce((a, r) => a + r.score.total, 0));
  });
  it('sonsuz mod üç kaçan atışta biter', () => {
    const g = new Game(quiet);
    play(g, 'sonsuz', () => over);
    expect(g.phase).toBe('over');
    expect(g.results).toHaveLength(LIVES);
    expect(g.lives).toBe(0);
  });
  it('vuruş gecikmesizdir: top onda bir saniyeden kısa sürede çıkar', () => {
    const g = new Game(quiet);
    g.start('sonsuz', 1);
    g.shoot(corner(g));
    let time = 0;
    while (g.phase !== 'flight') {
      g.update(DT);
      time += DT;
    }
    expect(time).toBeLessThan(0.1);
  });
  it('hedef çarpanı büyütür, ıskalayan gol bozmaz, kaçan atış sıfırlar; iki isabet can getirir', () => {
    const at = (g: Game, hit: boolean) => {
      const { target: t, wall, keeper } = g.setup;
      // Yalnız kural sınanır: baraj yoldan çekilir, kaleci uzakta durur, hedef sabitlenir
      g.setup = { ...g.setup, wind: 0, wall: wall.map((w) => ({ ...w, x: w.x + 40 })), keeper: { ...keeper, x: -Math.sign(t.x || 1) * 1.7 }, skill: 0, target: { ...t, x: Math.sign(t.x || 1) * 2.6, y: 1.7, sway: 0 } };
      return { x: Math.sign(t.x || 1) * (hit ? 2.6 : 3.4), y: hit ? 1.7 : 0.9, sag: 0, skew: 0, power: 1 };
    };
    const g = new Game(quiet);
    g.start('sonsuz', 11);
    const mults: number[] = [];
    const step = (s: Strike) => {
      kick(g, s);
      mults.push(g.results.at(-1)!.score.mult);
      while (g.phase !== 'aim') {
        g.skip();
        g.update(DT);
      }
    };
    step(over);
    expect(g.lives).toBe(LIVES - 1);
    step(at(g, true));
    step(at(g, false));
    expect([g.lives, g.chain]).toEqual([LIVES - 1, 1]);
    step(at(g, true));
    expect([g.lives, g.chain]).toEqual([LIVES, 2]);
    step(over);
    expect(g.chain).toBe(0);
    step(at(g, true));
    expect(mults).toEqual([1, 2, 1, 3, 1, 2]);
  });
  it('top çıktıktan sonra çizim sonucu değiştirmez', () => {
    const g = new Game(quiet);
    g.start('gunluk', 11);
    g.shoot(corner(g));
    const { samples, outcome } = g.flight!;
    const before = samples.slice();
    for (let i = 0; i < 20; i++) {
      g.draw(over);
      expect(g.shoot(over)).toBe(false);
      g.update(DT);
    }
    expect(g.flight!.outcome).toBe(outcome);
    expect(g.flight!.samples).toEqual(before);
  });
  it('çizim olmadan vurulmaz, silinen çizim vuruş sayılmaz', () => {
    const g = new Game(quiet);
    g.start('gunluk', 1);
    expect(g.shoot()).toBe(false);
    g.draw(over);
    expect(g.path).not.toBeNull();
    g.draw(null);
    expect(g.path).toBeNull();
    expect(g.shoot()).toBe(false);
    expect(g.phase).toBe('aim');
  });
  it('sonuçtan sonra dokunuş hemen sıradaki topu getirir', () => {
    const g = new Game(quiet);
    g.start('sonsuz', 11);
    kick(g, over);
    g.skip();
    expect(g.phase).toBe('flight');
    for (let i = 0; i < 16; i++) g.update(DT);
    g.skip();
    expect(g.phase).toBe('aim');
    expect(g.index).toBe(1);
  });
  it('kıl payı an ağır çekime girer ve sonucu etkilemez', () => {
    let seen = 0;
    for (let seed = 1; seed < 60; seed++) {
      const g = new Game(quiet, () => seed);
      g.start('sonsuz');
      g.shoot({ ...corner(g), x: g.setup.wallSide * -3.72, y: 1.4 });
      if (dramaOf(g.flight!) === null) continue;
      const { outcome } = g.flight!;
      let slow = false;
      while (!g.results.length) {
        slow ||= g.dramatic && g.speed < 0.5;
        g.update(DT);
      }
      expect(slow).toBe(true);
      expect(g.results[0]!.flight.outcome).toBe(outcome);
      seen++;
    }
    expect(seen).toBeGreaterThan(10);
  });
});

describe('golcünün sevinci', () => {
  /** Golden sonra dokunmadan sıradaki topa kadar geçen süre ve sevincin görünüp görünmediği */
  const after = (mode: Mode) => {
    const g = new Game(quiet);
    g.start(mode, 11);
    kick(g, corner(g));
    expect(g.results[0]!.flight.outcome).toBe('goal');
    let time = 0;
    let party = false;
    while (g.phase === 'flight') {
      g.update(DT);
      party ||= g.party;
      time += DT;
    }
    return { time, party };
  };
  it('oyunda görünür ama uzamaz, süreli modda tempoyu bölmez', () => {
    expect(after('sonsuz').party).toBe(true);
    expect(after('sonsuz').time).toBeLessThan(3.5);
    expect(after('sure').party).toBe(false);
    expect(after('sure').time).toBeLessThan(1);
  });
  it('dokunuşla atlanır', () => {
    const g = new Game(quiet);
    g.start('sonsuz', 11);
    kick(g, corner(g));
    while (!g.party) g.update(DT);
    g.skip();
    expect(g.phase).toBe('aim');
  });
});

describe('süreye karşı', () => {
  it('oynanmazsa süre dolunca biter', () => {
    const g = new Game(quiet);
    expect(play(g, 'sure', () => over, 999)).toBeCloseTo(START_TIME, 0);
    expect(g.phase).toBe('over');
    expect(g.results).toHaveLength(0);
  });
  it('iki dakikadır: gol süre eklemez, sonuç beklerken de saat akar', () => {
    expect(START_TIME).toBe(120);
    const g = new Game(quiet);
    g.start('sure', 11);
    kick(g, corner(g));
    const r = g.results[0]!;
    expect(r.flight.outcome).toBe('goal');
    const { clock } = g;
    expect(clock).toBeLessThan(START_TIME);
    g.update(DT);
    expect(g.clock).toBeCloseTo(clock - DT, 6);
  });
  it('hep gol atan da iki dakika oynar, son top sayılır', () => {
    const g = new Game(quiet);
    const time = play(g, 'sure', () => corner(g), 0.7);
    expect(time).toBeGreaterThan(START_TIME - 0.1);
    expect(time).toBeLessThan(START_TIME + 5);
    expect(g.phase).toBe('over');
  });
});

it('günlük maç gün içinde aynı, ertesi gün farklıdır', () => {
  expect(daySeed('2026-12-25')).toBe(daySeed('2026-12-25'));
  expect(daySeed('2026-12-25')).not.toBe(daySeed('2026-12-26'));
});
