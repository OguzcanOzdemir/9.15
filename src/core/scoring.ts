import { BALL_R, GOAL_H, GOAL_W } from '../physics/constants';
import { targetAt } from '../physics/setup';
import type { Flight } from '../physics/simulate';
import { clamp } from '../physics/vec';

export type BonusId = 'tam' | 'hedef' | 'doksan' | 'kose' | 'alt' | 'direk' | 'bukme' | 'fuze' | 'falso' | 'uzak' | 'aci';

export interface Bonus {
  id: BonusId;
  points: number;
}

export interface Score {
  base: number;
  bonuses: Bonus[];
  /** Seri çarpanı, 1'den başlar */
  mult: number;
  /** Altın top iki kat sayılır */
  gold: boolean;
  total: number;
}

export const NO_SCORE: Score = { base: 0, bonuses: [], mult: 1, gold: false, total: 0 };
/** Bu seriden sonra top alev alır */
export const FIRE = 3;

const round5 = (x: number) => Math.round(x / 5) * 5;
export const kmh = (f: Pick<Flight, 'launchSpeed'>): number => Math.round(f.launchSpeed * 3.6);
/** Üst üste her gol çarpanı yarım artırır, en fazla 5 kat */
export const multFor = (streak: number): number => Math.min(5, 1 + 0.5 * Math.max(0, streak - 1));

/** Köşeye yakınlık 0..1; doksan alt köşeden değerlidir. */
export function cornerness(x: number, y: number): number {
  const side = GOAL_W / 2 - 0.2 - Math.abs(x);
  const top = 1 - clamp(Math.hypot(side, GOAL_H - 0.2 - y) / 1.8, 0, 1);
  const low = 1 - clamp(Math.hypot(side, y - 0.12) / 1.6, 0, 1);
  return Math.max(top, low * 0.7);
}

/** Doksan: top direğe de üst direğe de iki top boyundan yakın girer. */
export const isTopCorner = (x: number, y: number): boolean => Math.abs(x) > GOAL_W / 2 - 0.62 && y > GOAL_H - 0.58;

/** Topun kenarı hedefe değerse yeter; gezen hedefin o anki yerine bakılır. */
export function hitsTarget(f: Pick<Flight, 'setup' | 'crossing' | 'age'>): boolean {
  if (!f.crossing) return false;
  const g = targetAt(f.setup, f.age + f.crossing.t);
  return Math.hypot(f.crossing.x - g.x, f.crossing.y - g.y) < g.r + BALL_R;
}

/** streak: bu gol dahil üst üste gol sayısı */
export function scoreGoal(f: Flight, streak: number): Score {
  const bonuses: Bonus[] = [];
  const add = (id: BonusId, points: number) => points > 0 && bonuses.push({ id, points });
  const c = f.crossing;
  if (f.shot.touch === 'tam') add('tam', 50);
  if (hitsTarget(f)) add('hedef', f.setup.twist === 'moving' ? 250 : 150);
  if (c && isTopCorner(c.x, c.y)) add('doksan', 200);
  else if (c) add('kose', round5(100 * clamp(cornerness(c.x, c.y) - 0.3, 0, 1)));
  if (f.under) add('alt', 250);
  if (f.events.some((e) => e.type === 'post' && e.t <= f.decided)) add('direk', 150);
  if (f.bent > 3) add('bukme', 100);
  if (Math.abs(f.shot.curve) > 0.55) add('falso', 75);
  if (kmh(f) >= 115) add('fuze', 75);
  add('uzak', round5(clamp((f.setup.distance - 20) * 10, 0, 100)));
  // Kaleyi 20 dereceden geniş gören yerler ek puan vermez
  add('aci', round5(clamp((20 - (f.setup.view * 180) / Math.PI) * 8, 0, 80)));
  const mult = multFor(streak);
  const gold = f.setup.twist === 'gold';
  return { base: 100, bonuses, mult, gold, total: round5(bonuses.reduce((a, b) => a + b.points, 100) * mult * (gold ? 2 : 1)) };
}
