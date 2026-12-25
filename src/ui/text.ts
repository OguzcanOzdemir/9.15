import type { Outcome } from '../physics/simulate';

const nf = new Intl.NumberFormat('tr-TR');
const nf1 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const int = (x: number): string => nf.format(x);
export const dec = (x: number): string => nf1.format(x);

export const CALLS: Record<Exclude<Outcome, 'goal'>, string> = {
  saved: 'Kaleci kurtardı',
  wall: 'Baraja takıldı',
  post: 'Direk!',
  over: 'Üstten aut',
  wide: 'Yandan aut',
  short: 'Kaleye ulaşmadı',
};

/** Tek kelimelik sonuç: maç sonu listesi için */
export const SHORT: Record<Outcome, string> = { goal: 'gol', saved: 'kaleci', wall: 'baraj', post: 'direk', over: 'üst', wide: 'yan', short: 'kısa' };

/** Seçilen temas noktasının topa ne yapacağını anlatır. */
export function describeContact(x: number, y: number): string {
  const side = Math.abs(x) < 0.16 ? '' : `${x < 0 ? 'sağa' : 'sola'} ${Math.abs(x) > 0.55 ? 'sert falso' : 'falso'}`;
  const height = y < -0.62 ? 'çok yüksek' : y < -0.18 ? 'yüksek' : y > 0.25 ? 'yerden' : 'düz';
  const s = side ? `${height}, ${side}` : height === 'düz' ? 'düz ve sert' : height;
  return s[0]!.toLocaleUpperCase('tr') + s.slice(1);
}
