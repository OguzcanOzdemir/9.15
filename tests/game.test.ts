import { describe, expect, it } from 'vitest';
import { BASE, daySeed, Game, LIVES, type GameEvents, type Mode } from '../src/core/game';
import { SHOTS_PER_GAME } from '../src/physics/setup';
import { predict } from '../src/physics/predict';
import { solveShot, type Stroke } from '../src/physics/shot';

const quiet: GameEvents = { phase() {}, setup() {}, shot() {}, hit() {}, result() {}, replay() {}, over() {} };
const DT = 1 / 60;
const over: Stroke = { x: 0, y: 6, curve: 0, power: 0.6 };

/** Oyunu verilen vuruşlarla sonuna kadar oynar, geçen süreyi döndürür. */
function play(g: Game, mode: Mode, stroke: (i: number) => Stroke, limit = 400): number {
  g.start(mode, 11);
  let time = 0;
  while (g.phase !== 'over' && time < limit) {
    if (g.phase === 'aim') g.shoot(stroke(g.index));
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
      while (g.results.length === 0) {
        if (x && g.phase === 'flight' && g.t > 0.3) g.bend(true, x, 0);
        slow ||= g.speed < 0.3 && g.bending;
        g.update(DT);
      }
      return { x: g.flight!.crossing!.x, focus: g.focus, slow };
    };
    const plain = run(0);
    const bent = run(1);
    expect(bent.x).toBeGreaterThan(plain.x + 0.8);
    expect(bent.slow).toBe(true);
    expect(plain.slow).toBe(false);
    expect(plain.focus).toBe(1);
    expect(bent.focus).toBeLessThan(1);
  });
  it('çizerken barajı aşan top savrulunca da aşar', () => {
    let saved = 0;
    for (let seed = 1; seed < 40; seed++) {
      const g = new Game(quiet, () => seed);
      g.start('on');
      const s = { x: g.setup.wallSide * 2.6, y: 1.9, curve: 0 };
      if (predict(g.setup, solveShot(g.setup.ball, { ...s, power: BASE })).end === 'wall') continue;
      if (predict(g.setup, solveShot(g.setup.ball, { ...s, power: 1 })).end === 'wall') saved++;
      g.shoot({ ...s, power: 1 });
      expect(predict(g.setup, g.flight!.shot).end).not.toBe('wall');
      expect(g.flight!.shot.power).toBeGreaterThanOrEqual(BASE);
    }
    expect(saved).toBeGreaterThan(0);
  });
  it('günlük maç gün içinde aynı, ertesi gün farklıdır', () => {
    expect(daySeed('2026-12-25')).toBe(daySeed('2026-12-25'));
    expect(daySeed('2026-12-25')).not.toBe(daySeed('2026-12-26'));
  });
});
