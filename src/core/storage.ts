export interface Saved {
  best: number;
  bestGoals: number;
  games: number;
  muted: boolean;
  seenHelp: boolean;
}

const KEY = '9.15/v1';
const EMPTY: Saved = { best: 0, bestGoals: 0, games: 0, muted: false, seenHelp: false };

/** Gizli sekme gibi depolamanın kapalı olduğu yerlerde bellekte çalışır. */
export function load(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>;
    const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0);
    return { best: num(raw.best), bestGoals: num(raw.bestGoals), games: num(raw.games), muted: raw.muted === true, seenHelp: raw.seenHelp === true };
  } catch {
    return { ...EMPTY };
  }
}

export function save(s: Saved): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* kayıt yapılamıyorsa oyun yine oynanır */
  }
}
