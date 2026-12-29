import { endlessLevel, makeSetup, SHOTS_PER_GAME, type Setup } from '../physics/setup';
import type { Flight } from '../physics/simulate';
import { isTopCorner, NO_SCORE, scoreGoal, type Score } from './scoring';

/** sonsuz: üç can, bitene kadar. sure: iki dakikada en çok puan. gunluk: herkese aynı on atış. duello: iki oyuncu aynı yedi frikiği sırayla atar. */
export type Mode = 'sonsuz' | 'sure' | 'gunluk' | 'duello';

export const LIVES = 3;
/** Süreye karşı modun uzunluğu, s */
export const START_TIME = 120;
export const DUEL_SHOTS = 7;
/** Düelloda iki oyuncunun toplam vuruşu ve bir vuruşun süresi, s */
export const KICKS = 2 * DUEL_SHOTS;
export const TURN_TIME = 10;
/** k. vuruş, ilk turu açan oyuncunun mu. Tur değiştikçe başlayan da değişir: aynı frikiği hep aynı kişi önce görmesin. */
export const firstKicks = (k: number): boolean => ((k >> 1) + k) % 2 === 0;
/** Bırakınca ayağın topa değmesine kadar geçen süre, s. Oyuncu çizim sırasında zaten gerilmiştir. */
export const RUNUP = 0.07;
/** Sonuç göründükten sonra dokunuşun beklemeyi atlayabildiği an, s */
export const SKIP_AFTER = 0.22;

/** Oyunun sayılan durumu. Oyun da sunucu da aynı kuralla ilerletir. */
export interface Tally {
  index: number;
  total: number;
  streak: number;
  topStreak: number;
  /** Araya kaçan atış girmeden vurulan hedef sayısı; çarpanı bu büyütür */
  chain: number;
  lives: number;
}
export const fresh = (): Tally => ({ index: 0, total: 0, streak: 0, topStreak: 0, chain: 0, lives: LIVES });

/** Atış sayısı baştan belli olan modlarda oyunun uzunluğu */
export const shotsIn = (mode: Mode): number => (mode === 'gunluk' ? SHOTS_PER_GAME : mode === 'duello' ? DUEL_SHOTS : Infinity);

export function setupFor(mode: Mode, seed: number, index: number): Setup {
  // Düello kısadır: zorluk hızlı tırmanır, son atışta usta kaleci bekler
  const t = mode === 'sonsuz' ? endlessLevel(index) : mode === 'sure' ? 0.85 * endlessLevel(index) : mode === 'duello' ? 0.2 + 0.15 * index : undefined;
  return makeSetup(seed, index, t);
}

/** Atışı sayar. */
export function count(mode: Mode, s: Tally, f: Flight): { score: Score; topCorner: boolean; /** Bu golle can kazanıldı */ life: boolean } {
  const goal = f.outcome === 'goal';
  s.streak = goal ? s.streak + 1 : 0;
  s.topStreak = Math.max(s.topStreak, s.streak);
  const score = goal ? scoreGoal(f, s.chain) : NO_SCORE;
  if (!goal) s.chain = 0;
  else if (score.mult > 1) s.chain++;
  s.total += score.total;
  let life = false;
  if (mode === 'sonsuz') {
    if (!goal) s.lives--;
    else if (score.mult > 1 && s.chain % 2 === 0 && s.lives < LIVES) {
      s.lives++;
      life = true;
    }
  }
  return { score, topCorner: goal && !!f.crossing && isTopCorner(f.crossing.x, f.crossing.y), life };
}

/** Süresi dolan düello vuruşu ıska sayılır. */
export function countPass(s: Tally): void {
  s.streak = s.chain = 0;
}

/** Son sayılan atışla oyun bitti mi; index sıradaki atıştır. Süreli oyunu saat bitirir. */
export const finished = (mode: Mode, s: Tally): boolean => (mode === 'sonsuz' ? s.lives <= 0 : s.index >= shotsIn(mode));

/** Günün tohumu: aynı gün herkes aynı dizilişleri oynar. */
export function daySeed(day: string): number {
  let h = 0x811c9dc5;
  for (const c of day) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  return h >>> 1;
}

/** Golün ve kaçanın, belli olduktan sonra ekrana gelme gecikmesi, s */
export const SHOW_GOAL = 0.02;
export const SHOW_MISS = 0.08;
