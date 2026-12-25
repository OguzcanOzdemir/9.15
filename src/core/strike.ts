import type { Kind, Stroke, Touch } from '../physics/shot';
import { clamp } from '../physics/vec';

/** Oyuncunun topa koştuğu süre, s */
export const RUNUP = 0.95;
/** Halkanın topa tam oturduğu an; ayak topa bundan az sonra değer */
export const TAP_AT = -0.15;
/** Halka bu kadar açıkken gelen dokunuş vuruş sayılmaz */
const OPEN = -0.62;

export interface KindSpec {
  id: Kind;
  name: string;
  hint: string;
  power: number;
  /** Çizilen kavisin topa geçen payı */
  curve: number;
  /** Tam vuruş penceresinin genişliği */
  window: number;
}

export const KINDS: Record<Kind, KindSpec> = {
  plase: { id: 'plase', name: 'Plase', hint: 'Bol falso', power: 0.62, curve: 1, window: 1 },
  fuze: { id: 'fuze', name: 'Füze', hint: 'Sert, düz', power: 1, curve: 0.35, window: 0.75 },
  yaprak: { id: 'yaprak', name: 'Yaprak', hint: 'Aşar, düşer', power: 0.36, curve: 0.55, window: 0.9 },
};

/** Çizgiyi seçilen vuruş türüne çevirir. */
export const strokeOf = (kind: Kind, s: { x: number; y: number; curve: number }): Stroke => ({
  x: s.x, y: s.y, curve: s.curve * KINDS[kind].curve, power: KINDS[kind].power, kind,
});

/** Tam vuruş sayılan en büyük zaman hatası, s; ustalaştıkça daralır. */
export const windowOf = (kind: Kind, skill: number): number => (0.056 - 0.016 * clamp(skill, 0, 1)) * KINDS[kind].window;
const FINE = 0.12;

/** Halkanın topa göre büyüklüğü: 1 iken tam oturur. */
export const ringAt = (t: number): number => Math.max(0.35, 1 + (2.4 * (TAP_AT - t)) / (RUNUP + TAP_AT));

export const canTap = (t: number): boolean => t > OPEN && t < 0;

/** Dokunuşun zamanından temasın niteliği. t yoksa hiç dokunulmamıştır. */
export function judgeTap(t: number | null, kind: Kind, skill: number): { touch: Touch; late: number } {
  const late = t === null ? 0.26 : t - TAP_AT;
  const full = windowOf(kind, skill);
  const touch: Touch = Math.abs(late) <= full ? 'tam' : Math.abs(late) <= FINE ? 'iyi' : late < 0 ? 'erken' : 'gec';
  return { touch, late: Math.sign(late) * Math.max(0, Math.abs(late) - full) };
}

/**
 * Zaman hatasını vuruşa işler; şans yoktur, aynı hata hep aynı sonucu verir.
 * Erken dokunuş topun altına girer ve yükseltir, geç dokunuş üstüne basar ve zayıflatır.
 */
export function applyTouch(s: Stroke, touch: Touch, late: number): Stroke {
  const off = Math.abs(late);
  if (touch === 'tam') return { ...s, power: Math.min(1, s.power + 0.06), touch };
  // Yerden çizilen vuruş geç dokunuşla da yerden gider; havadan çizilen yere yapışmaz
  const y = late < 0 ? s.y + 7 * off : Math.min(s.y, Math.max(0.36, s.y - 4.5 * off));
  // Geç kalan ayak topu köşeye taşıyamaz, top ortaya kaçar
  const x = late < 0 ? s.x : s.x * Math.max(0.2, 1 - 4 * off);
  return { ...s, x, y, curve: s.curve * Math.max(0.3, 1 - 3 * off), power: Math.max(0, s.power - 2 * off), touch };
}
