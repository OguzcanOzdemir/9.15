import type { Album } from '../actors/party';
import type { Heard } from './spiker';
import type { Mode } from './game';
import { repairLook, type Look } from './locker';
import { NO_NUDGE, type Nudge } from './nudge';
import { BALLS, fillMissions, levelOf, MISSIONS, type MissionState } from './progress';
import { repairStreak, type Streak } from './streak';

export interface Saved {
  best: Record<Mode, number>;
  /** Rekorların hangi puanlamayla kırıldığı */
  rules: number;
  /** Günlük maçın rekoru hangi güne ait */
  day: string;
  /** Günün maçında gün serisi */
  streak: Streak;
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
  /** Açının değiştirilebildiği söylendi */
  turned: boolean;
  /** Kıyafet ya da top bu telefonda değişti, hesaba daha gitmedi */
  chosen: boolean;
  link: Link;
  /** Misafire "üye ol" hatırlatmaları */
  nudge: Nudge;
}

/** Telefondaki ilerlemenin hesapla bağı */
export interface Link {
  /** İlerlemenin sahibi olan hesap; boşsa misafirin */
  owner: string;
  /** Bu telefonun hesaptaki kimliği */
  device: string;
  /** Hesaptaki kaydın bilinen son sürümü */
  rev: number;
  /** xp ve games içinde öteki telefonlardan gelen pay */
  xp: number;
  games: number;
}
export const NO_LINK: Readonly<Link> = { owner: '', device: '', rev: 0, xp: 0, games: 0 };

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
    best: { sonsuz: num(best.sonsuz), sure: num(best.sure), gunluk: num(best.gunluk), duello: 0 }, rules: RULES, day: typeof o.day === 'string' ? o.day : '',
    // Seriden önceki kayıtta son oynanan gün, günlük rekorun günüdür
    streak: repairStreak(o.streak ?? (num(best.gunluk) ? { from: o.day, last: o.day } : null), today()), games: num(o.games), xp: num(o.xp),
    ball: BALLS[0]!.id, look: repairLook(o.look, levelOf(num(o.xp)).level), seenLevel: Math.max(1, num(o.seenLevel)), missions, nextMission: num(o.nextMission), muted: o.muted === true, spiker: o.spiker !== false, name: typeof o.name === 'string' ? o.name.slice(0, 16) : '', duelSeen: typeof o.duelSeen === 'string' ? o.duelSeen : '', drawn: o.drawn === true, turned: o.turned === true, chosen: o.chosen === true, link: { ...NO_LINK }, nudge: { ...NO_NUDGE },
  };
  const u = (o.nudge && typeof o.nudge === 'object' ? o.nudge : {}) as Record<string, unknown>;
  s.nudge = { games: num(u.games), at: num(u.at), no: num(u.no) };
  const l = (o.link && typeof o.link === 'object' ? o.link : {}) as Record<string, unknown>;
  if (typeof l.owner === 'string' && l.owner && typeof l.device === 'string' && l.device)
    s.link = { owner: l.owner, device: l.device, rev: num(l.rev), xp: Math.min(num(l.xp), s.xp), games: Math.min(num(l.games), s.games) };
  const ball = BALLS.find((b) => b.id === o.ball);
  if (ball && ball.level <= levelOf(s.xp).level) s.ball = ball.id;
  if (s.day !== today()) {
    s.day = today();
    s.best.gunluk = 0;
  }
  s.nextMission = fillMissions(s.missions, s.nextMission);
  return s;
}

/** Hiç oynamamış oyuncunun ilerlemesi; ses gibi telefona ait ayarlar bunun dışındadır */
export function freshProgress(): Pick<Saved, 'best' | 'streak' | 'games' | 'xp' | 'ball' | 'look' | 'seenLevel' | 'missions' | 'nextMission' | 'chosen' | 'link'> {
  const { best, streak, games, xp, ball, look, seenLevel, missions, nextMission, chosen, link } = repair({});
  return { best, streak, games, xp, ball, look, seenLevel, missions, nextMission, chosen, link };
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

/** Sırası önemli olan kısa adların defteri; sayfa kapansa da kalır */
function ledger(key: string, first: () => string[]): { list: string[]; push: (k: string) => void } {
  let list: string[] = [];
  try {
    const x: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    list = Array.isArray(x) ? x.filter((k): k is string => typeof k === 'string') : first();
  } catch {
    /* defter bozuksa baştan başlar */
  }
  return {
    list,
    push(k) {
      const i = list.indexOf(k);
      if (i >= 0) list.splice(i, 1);
      list.push(k);
      try {
        localStorage.setItem(key, JSON.stringify(list));
      } catch {
        /* kayıt yapılamıyorsa bu oyunluk hatırlanır */
      }
    },
  };
}

/** Spikerin duyulan sözleri. worn: eski düzende sürekli yinelenenler; eski oyuncuda duyulmuş sayılıp sona kalır */
export function loadHeard(worn: readonly string[]): Heard & { readonly size: number } {
  const { list, push } = ledger('9.15/duyulan2', () => {
    const old: unknown = JSON.parse(localStorage.getItem('9.15/duyulan') ?? 'null');
    return Array.isArray(old) ? [...new Set([...old.filter((k): k is string => typeof k === 'string'), ...worn])] : [];
  });
  return {
    get size() {
      return list.length;
    },
    has: (k) => list.includes(k),
    add: push,
    [Symbol.iterator]: () => list[Symbol.iterator](),
  };
}

/** Görülen gol sevinçleri. worn: eski düzende her açılışta gelenler */
export function loadAlbum(worn: readonly string[]): Album {
  const { list, push } = ledger('9.15/sevincler', () => (localStorage.getItem('9.15/duyulan') ? [...worn] : []));
  return { seen: list, add: push };
}
