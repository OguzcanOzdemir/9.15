export interface Quality {
  name: 'low' | 'mid' | 'high';
  maxDpr: number;
  shadow: number;
  /** Gölge veren projektör sayısı */
  shadowLights: number;
  tufts: number;
  crowd: number;
  bloom: boolean;
  msaa: boolean;
}

export const TIERS: Record<Quality['name'], Quality> = {
  low: { name: 'low', maxDpr: 1.25, shadow: 1024, shadowLights: 1, tufts: 2500, crowd: 5500, bloom: false, msaa: true },
  mid: { name: 'mid', maxDpr: 1.75, shadow: 1536, shadowLights: 1, tufts: 6000, crowd: 10000, bloom: false, msaa: true },
  high: { name: 'high', maxDpr: 2, shadow: 2048, shadowLights: 2, tufts: 15000, crowd: 19000, bloom: true, msaa: true },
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
  if (touch) return cores >= 6 && mem >= 4 ? TIERS.mid : TIERS.low;
  return cores >= 6 && mem >= 8 ? TIERS.high : TIERS.mid;
}
