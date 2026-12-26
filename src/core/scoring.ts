import { BALL_R, GOAL_H, GOAL_W } from '../physics/constants';
import { targetAt } from '../physics/setup';
import type { Flight, Outcome } from '../physics/simulate';
import { clamp } from '../physics/vec';
import { hypot } from '../physics/num';

export type BonusId = 'hedef' | 'doksan' | 'kose' | 'alt' | 'direk' | 'parmak' | 'sert' | 'falso' | 'uzak' | 'aci';

export interface Bonus {
  id: BonusId;
  points: number;
}

export interface Score {
  base: number;
  bonuses: Bonus[];
  /** Hedef çarpanı; hedefi tutmayan golde 1 */
  mult: number;
  /** Altın top iki kat sayılır */
  gold: boolean;
  total: number;
}

export const NO_SCORE: Score = { base: 0, bonuses: [], mult: 1, gold: false, total: 0 };
/** Bu seriden sonra top alev alır */
export const FIRE = 3;
/** Sert ve falsolu sayılan vuruşlar: km/s ve m */
export const HARD_KMH = 120;
const CURL = 1.1;

const round5 = (x: number) => Math.round(x / 5) * 5;
export const kmh = (f: Pick<Flight, 'launchSpeed'>): number => Math.round(f.launchSpeed * 3.6);
/** Kaçırmadan kaçıncı hedef isabeti olduğuna göre çarpan: 2, 3, 4, en fazla 5 kat */
export const multFor = (hits: number): number => Math.min(5, 1 + hits);

/** Köşeye yakınlık 0..1; doksan alt köşeden değerlidir. */
export function cornerness(x: number, y: number): number {
  const side = GOAL_W / 2 - 0.2 - Math.abs(x);
  const top = 1 - clamp(hypot(side, GOAL_H - 0.2 - y) / 1.8, 0, 1);
  const low = 1 - clamp(hypot(side, y - 0.12) / 1.6, 0, 1);
  return Math.max(top, low * 0.7);
}

/** Doksan: top direğe de üst direğe de iki top boyundan yakın girer. */
export const isTopCorner = (x: number, y: number): boolean => Math.abs(x) > GOAL_W / 2 - 0.62 && y > GOAL_H - 0.58;

/** Kıl payı kaçtı mı */
export const nearMiss = (o: Outcome, c: { x: number; y: number }): boolean =>
  (o === 'wide' && Math.abs(c.x) < 4.2 && c.y < 2.6) || (o === 'over' && c.y < 2.95 && Math.abs(c.x) < 3.7);

/** Topun kenarı hedefe değerse yeter; gezen hedefin o anki yerine bakılır. */
export function hitsTarget(f: Pick<Flight, 'setup' | 'crossing' | 'age'>): boolean {
  if (!f.crossing) return false;
  const g = targetAt(f.setup, f.age + f.crossing.t);
  return hypot(f.crossing.x - g.x, f.crossing.y - g.y) < g.r + BALL_R;
}

/** chain: araya kaçan atış girmeden bundan önce vurulan hedef sayısı */
export function scoreGoal(f: Flight, chain: number): Score {
  const bonuses: Bonus[] = [];
  const add = (id: BonusId, points: number) => points > 0 && bonuses.push({ id, points });
  const c = f.crossing;
  const hit = hitsTarget(f);
  if (hit) add('hedef', f.setup.twist === 'moving' ? 500 : 300);
  if (c && isTopCorner(c.x, c.y)) add('doksan', 200);
  else if (c) add('kose', round5(100 * clamp(cornerness(c.x, c.y) - 0.3, 0, 1)));
  if (f.under) add('alt', 250);
  if (f.events.some((e) => e.type === 'post' && e.t <= f.decided)) add('direk', 150);
  if (f.tip.gap < 0.16) add('parmak', 75);
  if (Math.abs(f.strike.sag) > CURL) add('falso', 75);
  if (kmh(f) >= HARD_KMH) add('sert', 75);
  add('uzak', round5(clamp((f.setup.distance - 20) * 10, 0, 100)));
  // Kaleyi 20 dereceden geniş gören yerler ek puan vermez
  add('aci', round5(clamp((20 - (f.setup.view * 180) / Math.PI) * 8, 0, 80)));
  const mult = hit ? multFor(chain + 1) : 1;
  const gold = f.setup.twist === 'gold';
  return { base: 100, bonuses, mult, gold, total: round5(bonuses.reduce((a, b) => a + b.points, 100) * mult * (gold ? 2 : 1)) };
}
