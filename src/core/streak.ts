/** Ara vermeden oynanan günler, hangi mod olursa olsun; ikisi de YYYY-AA-GG, hiç oynanmadıysa boş */
export interface Streak {
  from: string;
  last: string;
}
export const NO_STREAK: Readonly<Streak> = { from: '', last: '' };

const DAY = 864e5;
const isDay = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x) && !Number.isNaN(Date.parse(x));
/** a gününden b gününe kaç gün var */
const gap = (a: string, b: string): number => (Date.parse(b) - Date.parse(a)) / DAY;

export function repairStreak(raw: unknown, today: string): Streak {
  const { from, last } = (raw && typeof raw === 'object' ? raw : {}) as Partial<Streak>;
  return isDay(from) && isDay(last) && from <= last && last <= today ? { from, last } : { ...NO_STREAK };
}

/** İki telefonun serisini birleştirir: yeni olanı kalır, eskisi ona ara vermeden bağlanıyorsa başına eklenir. */
export function joinStreak(a: Streak, b: Streak): Streak {
  const [old, now] = a.last < b.last ? [a, b] : [b, a];
  return old.last && old.from < now.from && gap(old.last, now.from) <= 1 ? { from: old.from, last: now.last } : { ...now };
}

/** Kaç gündür üst üste; dün de bugün de oynanmadıysa seri bozulmuştur */
export const streakDays = (s: Streak, today: string): number => (s.last && gap(s.last, today) <= 1 ? gap(s.from, s.last) + 1 : 0);
