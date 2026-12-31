/** Misafire ne zaman "üye ol" deneceği. Yalnızca oyun bitince söylenir, oyunu hiç bölmez. */
export interface Nudge {
  /** Son söylenişten beri biten oyunlar */
  games: number;
  /** Son söylenişin anı, ms; 0: hiç söylenmedi */
  at: number;
  /** Kaç kez "şimdi değil" dendi */
  no: number;
}
export const NO_NUDGE: Readonly<Nudge> = { games: 0, at: 0, no: 0 };

const MINUTE = 60000;

/** İlk hatırlatma ikinci oyunun sonunda; sonra en az beş oyun ve sekiz dakika arayla, rekor kırılınca bunun yarısında. Üç kez istemeyene daha seyrek. */
export function due(n: Nudge, record = false, now = Date.now()): boolean {
  if (!n.at) return n.games >= 2;
  const [games, rest] = n.no >= 3 ? [15, 40 * MINUTE] : record ? [3, 4 * MINUTE] : [5, 8 * MINUTE];
  // Telefonun saati geri alındıysa bekleyiş sonsuza dek sürmesin
  return n.games >= games && (now < n.at || now - n.at >= rest);
}
