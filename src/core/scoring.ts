import { BALL_R, GOAL_H, GOAL_W } from '../physics/constants';
import type { Flight } from '../physics/simulate';
import { clamp } from '../physics/vec';

export interface Score {
  base: number;
  distance: number;
  angle: number;
  accuracy: number;
  /** Bonus hedefinden geçti */
  target: number;
  /** Seri çarpanı, 1'den başlar */
  streak: number;
  total: number;
}

export const NO_SCORE: Score = { base: 0, distance: 0, angle: 0, accuracy: 0, target: 0, streak: 1, total: 0 };

const round5 = (x: number) => Math.round(x / 5) * 5;

/** Köşeye yakınlık 0..1; doksan alt köşeden değerlidir. */
export function cornerness(x: number, y: number): number {
  const side = GOAL_W / 2 - 0.2 - Math.abs(x);
  const top = 1 - clamp(Math.hypot(side, GOAL_H - 0.2 - y) / 1.8, 0, 1);
  const low = 1 - clamp(Math.hypot(side, y - 0.12) / 1.6, 0, 1);
  return Math.max(top, low * 0.7);
}

export const isTopCorner = (x: number, y: number): boolean => Math.abs(x) > GOAL_W / 2 - 0.85 && y > GOAL_H - 0.75;

/** Topun kenarı hedefe değerse yeter. */
export const hitsTarget = (f: Pick<Flight, 'setup' | 'crossing'>): boolean =>
  !!f.crossing && Math.hypot(f.crossing.x - f.setup.target.x, f.crossing.y - f.setup.target.y) < f.setup.target.r + BALL_R;

/** streak: bu gol dahil üst üste gol sayısı */
export function scoreGoal(f: Pick<Flight, 'setup' | 'crossing'>, streak: number): Score {
  const base = 100;
  const distance = round5(clamp((f.setup.distance - 17) * 9, 0, 120));
  // Kaleyi 23 dereceden geniş gören yerler ek puan vermez
  const angle = round5(clamp((23 - (f.setup.view * 180) / Math.PI) * 9, 0, 100));
  const accuracy = f.crossing ? round5(150 * cornerness(f.crossing.x, f.crossing.y)) : 0;
  const target = hitsTarget(f) ? 100 : 0;
  const mult = Math.min(2, 1 + 0.2 * (Math.max(1, streak) - 1));
  return { base, distance, angle, accuracy, target, streak: mult, total: round5((base + distance + angle + accuracy + target) * mult) };
}
