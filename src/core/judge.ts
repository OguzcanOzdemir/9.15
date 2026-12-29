import { simulate } from '../physics/simulate';
import { MAX_SAG, type Strike } from '../physics/strike';
import { count, countPass, daySeed, finished, fresh, RUNUP, setupFor, SHOW_GOAL, SHOW_MISS, shotsIn, SKIP_AFTER, START_TIME, type Mode } from './rules';

/**
 * Fizik ve puanlama sürümü. Aynı vuruşun sonucu değişirse artırılır ve sunucu işlevi yeniden yayınlanır;
 * tests/judge.test.ts sonuç değişince uyarır.
 */
export const ENGINE = 1;

/** Sunucuya giden atış: x, y, kavis, kavisin yeri, sertlik, dizilişin yaşı */
export type Shot = [x: number, y: number, sag: number, skew: number, power: number, age: number];
export const MAX_SHOTS = 300;

export const packShot = (f: { strike: Strike; age: number }): Shot => [f.strike.x, f.strike.y, f.strike.sag, f.strike.skew, f.strike.power, f.age];

export interface Verdict {
  total: number;
  goals: number;
  /** Bu atışların en hızlı oynanabileceği süre, s */
  time: number;
}

const LIMITS: [number, number][] = [[-9, 9], [0, 6], [-MAX_SAG, MAX_SAG], [-0.7, 0.7], [0, 1], [RUNUP, 36000]];
const valid = (s: unknown): s is Shot => Array.isArray(s) && s.length === LIMITS.length && LIMITS.every(([lo, hi], i) => typeof s[i] === 'number' && s[i] >= lo && s[i] <= hi);

/** Ağdan gelen düello vuruşu; süresi dolan ya da bozuk olan null'dır, ıska sayılır */
export const kickOf = (s: unknown): Shot | null => (valid(s) ? s : null);

/**
 * Oyunu atışlardan yeniden oynar. Düelloda null, süresi dolan vuruştur. Kurallara uymayan, eksik ya da süreye sığmayan oyunda null döner.
 * need: oyuncunun atış sayısı; düelloda sunucu verir, vuruş sayısı değişmeden kurulan maç kendi sayısıyla biter
 */
export function judge(mode: Mode, seed: number | null, day: string | null, shots: unknown, need = shotsIn(mode)): Verdict | null {
  if (!Array.isArray(shots) || !shots.length || shots.length > MAX_SHOTS || !shots.every((x) => valid(x) || (mode === 'duello' && x === null))) return null;
  const from = mode === 'gunluk' ? (day ? daySeed(day) : null) : seed;
  if (from === null) return null;
  const s = fresh();
  const done = () => (mode === 'sonsuz' ? finished(mode, s) : s.index >= need);
  let goals = 0;
  let time = 0;
  for (const shot of shots as (Shot | null)[]) {
    // Bitmiş oyuna atış eklenemez; süreli oyunda saat dolmadan başlayan son atış sayılır
    if (s.index && done()) return null;
    if (mode === 'sure' && time > START_TIME) return null;
    if (!shot) {
      countPass(s);
      s.index++;
      continue;
    }
    const [x, y, sag, skew, power, age] = shot;
    const f = simulate(setupFor(mode, from, s.index), { x, y, sag, skew, power }, age, true);
    count(mode, s, f);
    s.index++;
    const goal = f.outcome === 'goal';
    if (goal) goals++;
    time += RUNUP + f.decided + (goal ? SHOW_GOAL : SHOW_MISS) + SKIP_AFTER;
  }
  // Oyna ve süreli modda oyuncu canı ya da vakti varken bitirebilir; ötekiler herkese eşit sayıda atıştır
  if ((mode === 'gunluk' || mode === 'duello') && !done()) return null;
  return { total: s.total, goals, time };
}
