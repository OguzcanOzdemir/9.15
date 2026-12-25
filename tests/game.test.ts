import { describe, expect, it } from 'vitest';
import { daySeed, Game, LIVES, type GameEvents, type Mode } from '../src/core/game';
import { TAP_AT } from '../src/core/strike';
import { SHOTS_PER_GAME } from '../src/physics/setup';
import type { Stroke } from '../src/physics/shot';

const quiet: GameEvents = { phase() {}, setup() {}, shot() {}, touch() {}, hit() {}, result() {}, replay() {}, over() {} };
const DT = 1 / 60;
const over: Stroke = { x: 0, y: 6, curve: 0, power: 0.6 };

/** Halkanın topa oturduğu anda vurur; off kadar saniye kaçırır. */
const tap = (g: Game, off = 0) => g.phase === 'run' && !g.touch && g.t >= TAP_AT + off && g.strike();

/** Oyunu verilen vuruşlarla sonuna kadar oynar, geçen süreyi döndürür. */
function play(g: Game, mode: Mode, stroke: (i: number) => Stroke, limit = 400): number {
  g.start(mode, 11);
  let time = 0;
  while (g.phase !== 'over' && time < limit) {
    if (g.phase === 'aim') g.shoot(stroke(g.index));
    tap(g);
    g.update(DT);
    time += DT;
  }
  return time;
}
const corner = (g: Game): Stroke => ({ x: g.setup.wallSide * -2.9, y: 1.9, curve: 0, power: 0.75 });

describe('oyun akışı', () => {
  it('on atış hızlıca biter ve puanlar toplanır', () => {
    const g = new Game(quiet);
    const time = play(g, 'on', () => corner(g));
    expect(g.results).toHaveLength(SHOTS_PER_GAME);
    expect(time).toBeLessThan(60);
    expect(g.goals).toBeGreaterThan(2);
    expect(g.total).toBe(g.results.reduce((a, r) => a + r.score.total, 0));
  });
  it('sonsuz mod üç kaçan atışta biter', () => {
    const g = new Game(quiet);
    play(g, 'sonsuz', () => over);
    expect(g.phase).toBe('over');
    expect(g.results).toHaveLength(LIVES);
    expect(g.lives).toBe(0);
  });
  it('çizim olmadan vurulmaz, silinen çizim vuruş sayılmaz', () => {
    const g = new Game(quiet);
    g.start('on', 1);
    expect(g.shoot()).toBe(false);
    g.draw(over);
    g.update(DT);
    expect(g.preview).not.toBeNull();
    g.draw(null);
    expect(g.preview).toBeNull();
    expect(g.shoot()).toBe(false);
    expect(g.phase).toBe('aim');
  });
  it('bükme zamanı yavaşlatır, gücü harcar ve topun yolunu değiştirir', () => {
    const run = (x: number) => {
      const g = new Game(quiet);
      g.start('on', 11);
      g.shoot({ x: 0, y: 2.9, curve: 0, power: 0.4 });
      let slow = false;
      let focus = 1;
      while (g.results.length === 0) {
        tap(g);
        if (x && g.phase === 'flight' && g.t > 0.3) g.bend(true, x, 0);
        slow ||= g.speed < 0.3 && g.bending;
        g.update(DT);
        // Atış bitince gösterge yeniden dolar; harcanan, en düşük anında ölçülür
        focus = Math.min(focus, g.focus);
      }
      return { x: g.flight!.crossing!.x, focus, slow };
    };
    const plain = run(0);
    const bent = run(1);
    expect(bent.x).toBeGreaterThan(plain.x + 0.8);
    expect(bent.slow).toBe(true);
    expect(plain.slow).toBe(false);
    expect(plain.focus).toBe(1);
    expect(bent.focus).toBeLessThan(1);
  });
  it('dokunuşun zamanı topun yolunu belirler', () => {
    const run = (off: number | null) => {
      const g = new Game(quiet);
      g.start('on', 11);
      g.setup.wall.forEach((w) => (w.x = 30));
      g.shoot({ x: 0, y: 1.5, curve: 0, power: 0.62, kind: 'plase' });
      while (g.t < 0.05) {
        if (off !== null) tap(g, off);
        g.update(DT);
      }
      return { touch: g.touch, y: g.flight!.shot.y, speed: g.flight!.launchSpeed, react: g.flight!.keeper.react };
    };
    const full = run(0);
    const early = run(-0.25);
    const late = run(0.13);
    const none = run(null);
    expect([full.touch, early.touch, late.touch, none.touch]).toEqual(['tam', 'erken', 'gec', 'gec']);
    expect(full.y).toBe(1.5);
    expect(early.y).toBeGreaterThan(2.5);
    expect(late.y).toBeLessThan(1.5);
    expect(late.speed).toBeLessThan(full.speed);
    expect(none.speed).toBeLessThan(late.speed);
    expect(full.react).toBeGreaterThan(early.react);
  });
  it('topa atış başına bir kez vurulur', () => {
    const g = new Game(quiet);
    g.start('on', 11);
    expect(g.strike()).toBe(false);
    g.shoot(over);
    // Halka daha yeni belirmişken gelen dokunuş atışı bozmaz
    expect(g.strike()).toBe(false);
    while (g.t < TAP_AT) g.update(DT);
    expect(g.strike()).toBe(true);
    expect(g.strike()).toBe(false);
  });
  it('günlük maç gün içinde aynı, ertesi gün farklıdır', () => {
    expect(daySeed('2026-12-25')).toBe(daySeed('2026-12-25'));
    expect(daySeed('2026-12-25')).not.toBe(daySeed('2026-12-26'));
  });
});
