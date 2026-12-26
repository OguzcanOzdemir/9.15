import type { Mode } from './game';
import { BALLS, fillMissions, levelOf, MISSIONS, type MissionState } from './progress';

export interface Saved {
  best: Record<Mode, number>;
  /** Rekorların hangi puanlamayla kırıldığı */
  rules: number;
  /** Günlük maçın rekoru hangi güne ait */
  day: string;
  games: number;
  xp: number;
  ball: string;
  missions: MissionState[];
  nextMission: number;
  muted: boolean;
  /** Spiker konuşsun mu */
  spiker: boolean;
  /** Fiske atmayı öğrendi */
  drawn: boolean;
}

// Puanlama v2'de değişti: eski kayıttan yalnızca ses ayarı ve oyun sayısı taşınır
const KEY = '9.15/v2';
/** Çarpan hedefe bağlandı, kaleci sertleşti: önceki puanlamanın rekorları kıyaslanamaz, sıfırdan başlar */
const RULES = 3;

export const today = (d = new Date()): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Okunan kaydı onarır; bozuk ya da elle değiştirilmiş alanlar varsayılana döner. */
export function repair(raw: unknown): Saved {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0);
  const best = (o.rules === RULES && o.best && typeof o.best === 'object' ? o.best : {}) as Record<string, unknown>;
  const missions: MissionState[] = [];
  if (Array.isArray(o.missions))
    for (const m of o.missions as Partial<MissionState>[]) {
      const spec = MISSIONS.find((x) => x.id === m?.id);
      if (spec && missions.length < 3 && num(m.done) < spec.goal && !missions.some((x) => x.id === spec.id)) missions.push({ id: spec.id, done: num(m.done) });
    }
  const s: Saved = {
    best: { sonsuz: num(best.sonsuz), sure: num(best.sure), gunluk: num(best.gunluk) }, rules: RULES, day: typeof o.day === 'string' ? o.day : '', games: num(o.games), xp: num(o.xp),
    ball: BALLS[0]!.id, missions, nextMission: num(o.nextMission), muted: o.muted === true, spiker: o.spiker !== false, drawn: o.drawn === true,
  };
  const ball = BALLS.find((b) => b.id === o.ball);
  if (ball && ball.level <= levelOf(s.xp).level) s.ball = ball.id;
  if (s.day !== today()) {
    s.day = today();
    s.best.gunluk = 0;
  }
  s.nextMission = fillMissions(s.missions, s.nextMission);
  return s;
}

/** Gizli sekme gibi depolamanın kapalı olduğu yerlerde bellekte çalışır. */
export function load(): Saved {
  try {
    return repair(JSON.parse(localStorage.getItem(KEY) ?? localStorage.getItem('9.15/v1') ?? '{}'));
  } catch {
    return repair({});
  }
}

export function save(s: Saved): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* kayıt yapılamıyorsa oyun yine oynanır */
  }
}
