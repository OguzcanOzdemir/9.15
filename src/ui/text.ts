import type { BonusId } from '../core/scoring';
import type { Setup } from '../physics/setup';
import type { Touch } from '../physics/shot';
import type { Outcome } from '../physics/simulate';

const nf = new Intl.NumberFormat('tr-TR');
const nf1 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
export const int = (x: number): string => nf.format(x);
export const dec = (x: number): string => nf1.format(x);

/** Vuruş anında halkanın yanında çıkan söz */
export const TOUCH: Record<Touch, string> = { tam: 'Tam!', iyi: 'İyi', erken: 'Erken', gec: 'Geç' };

const CALLS: Record<Exclude<Outcome, 'goal'>, string> = {
  saved: 'Kurtardı',
  wall: 'Baraj',
  post: 'Direk!',
  over: 'Üstten aut',
  wide: 'Yandan aut',
  short: 'Kısa kaldı',
};

/** Az farkla kaçan topa özel söz */
export function missCall(o: Exclude<Outcome, 'goal'>, c: { x: number; y: number } | null): string {
  if (c && ((o === 'wide' && Math.abs(c.x) < 4.3 && c.y < 2.6) || (o === 'over' && c.y < 2.95 && Math.abs(c.x) < 3.7))) return 'Kıl payı!';
  return CALLS[o];
}

/** Kaçan atışın ardından bir sonrakini iyileştiren kısa öğüt */
export function advice(o: Exclude<Outcome, 'goal'>, bent: boolean, low: boolean, touch: Touch | null, tapped: boolean): string {
  if (!tapped) return 'Halka topa oturunca dokun';
  if (touch === 'erken') return 'Erken vurdun, top yükseldi';
  if (touch === 'gec') return 'Geç vurdun, top zayıf kaldı';
  if (o === 'saved') return bent ? 'Kaleci atladıktan sonra bük' : 'Havada basılı tut, topu ondan kaçır';
  if (o === 'wall') return low ? 'Yere çizerken Füze seç, altından geçsin' : 'Kavis ver ya da Yaprak seç';
  if (o === 'short') return 'Kaleye kadar çiz';
  return '';
}

export const BONUS: Record<BonusId, string> = {
  tam: 'Tam vuruş', hedef: 'Tam hedef', doksan: 'Doksan', kose: 'Köşe', alt: 'Baraj altı', direk: 'Direkten içeri', bukme: 'Havada büktü', fuze: 'Füze', falso: 'Falso', uzak: 'Uzak', aci: 'Dar açı',
};

const ICON = {
  wind: '<path d="M3 9h11a3 3 0 1 0-3-3M3 14h15a3 3 0 1 1-3 3"/>',
  moving: '<path d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4"/>',
  gold: '<circle cx="12" cy="12" r="8"/><path d="M12 8v8"/>',
  boss: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/>',
  mega: '<path d="M5 20V9M10 20V9M15 20V9M20 20V9"/>',
};

/** Atışın sürprizini anlatan rozet */
export function twistBadge(s: Setup): { icon: string; text: string; color: string } | null {
  switch (s.twist) {
    case 'wind': return { icon: ICON.wind, text: `Rüzgâr ${s.wind > 0 ? 'sağa' : 'sola'} esiyor, ${dec(Math.abs(s.wind))} m/s`, color: '#29d3ff' };
    case 'moving': return { icon: ICON.moving, text: 'Gezen hedef, 250 puan', color: '#29d3ff' };
    case 'gold': return { icon: ICON.gold, text: 'Altın top, puan iki kat', color: '#ffd166' };
    case 'boss': return { icon: ICON.boss, text: 'Usta kaleci', color: '#ff5a2a' };
    case 'mega': return { icon: ICON.mega, text: 'Altı kişilik baraj', color: '#ff5a2a' };
    default: return null;
  }
}
