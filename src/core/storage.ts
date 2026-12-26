import type { Mode } from './game';
import { repairLook, type Look } from './locker';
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
  look: Look;
  /** Soyunma odasına en son girildiğindeki seviye; sonrasında açılanlar yenidir */
  seenLevel: number;
  missions: MissionState[];
  nextMission: number;
  muted: boolean;
  /** Spiker konuşsun mu */
  spiker: boolean;
  /** Çevrimiçi takma ad; boşsa daha yazılmadı */
  name: string;
  /** Görülen son düello sonucunun anı; boşsa hiç düello yapılmadı */
  duelSeen: string;
  /** Fiske atmayı öğrendi */
  drawn: boolean;
}

// Puanlama v2'de değişti: eski kayıttan yalnızca ses ayarı ve oyun sayısı taşınır
const KEY = '9.15/v2';
/** Çarpan hedefe bağlandı, kaleci sertleşti: önceki puanlamanın rekorları kıyaslanamaz, sıfırdan başlar */
const RULES = 3;

/** Günün maçı ve lider tablosu herkes için Türkiye saatiyle döner */
export const today = (d = new Date()): string => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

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
    best: { sonsuz: num(best.sonsuz), sure: num(best.sure), gunluk: num(best.gunluk), duello: 0 }, rules: RULES, day: typeof o.day === 'string' ? o.day : '', games: num(o.games), xp: num(o.xp),
    ball: BALLS[0]!.id, look: repairLook(o.look, levelOf(num(o.xp)).level), seenLevel: Math.max(1, num(o.seenLevel)), missions, nextMission: num(o.nextMission), muted: o.muted === true, spiker: o.spiker !== false, name: typeof o.name === 'string' ? o.name.slice(0, 16) : '', duelSeen: typeof o.duelSeen === 'string' ? o.duelSeen : '', drawn: o.drawn === true,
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
