export interface Quality {
  name: 'low' | 'mid' | 'high';
  maxDpr: number;
  shadow: number;
  /** Gölge veren projektör sayısı */
  shadowLights: number;
  tufts: number;
  /** Meşalelerin duman katı */
  puffs: number;
  particles: number;
  /** Sahadaki görüntülük oyuncu sayısı */
  extras: number;
  /** İşleme hattındaki kenar yumuşatma örneği */
  samples: number;
}

export const TIERS: Record<Quality['name'], Quality> = {
  low: { name: 'low', maxDpr: 1.25, shadow: 1024, shadowLights: 1, tufts: 2200, puffs: 5, particles: 160, extras: 4, samples: 0 },
  mid: { name: 'mid', maxDpr: 1.75, shadow: 1024, shadowLights: 2, tufts: 5500, puffs: 9, particles: 260, extras: 5, samples: 4 },
  high: { name: 'high', maxDpr: 2, shadow: 2048, shadowLights: 3, tufts: 15000, puffs: 9, particles: 420, extras: 7, samples: 4 },
};

/** İlk tahmin; oyun sırasında kare süresine göre çözünürlük ayrıca ayarlanır. */
export function guessQuality(): Quality {
  const forced = new URLSearchParams(location.search).get('kalite');
  if (forced === 'dusuk') return TIERS.low;
  if (forced === 'orta') return TIERS.mid;
  if (forced === 'yuksek') return TIERS.high;
  const touch = matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as { deviceMemory?: number }).deviceMemory ?? (touch ? 4 : 8);
  // iPhone çekirdek ve bellek sayısını doğru bildirmez; keskin ekranlı olanların hepsi orta ayarı kaldırır
  if (touch && /iPhone|iPad|Macintosh/.test(navigator.userAgent)) return devicePixelRatio >= 3 || cores >= 6 || /iPad|Macintosh/.test(navigator.userAgent) ? TIERS.mid : TIERS.low;
  if (touch) return cores >= 6 && mem >= 4 ? TIERS.mid : TIERS.low;
  return cores >= 6 && mem >= 8 ? TIERS.high : TIERS.mid;
}
