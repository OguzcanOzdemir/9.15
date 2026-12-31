import { freshProgress, NO_LINK, repair, type Saved } from '../core/storage';
import { joinStreak } from '../core/streak';
import type { Mode } from '../core/rules';

/** Hesapta duran, telefonların kazancı gibi toplanmayan her şey */
export type State = Pick<Saved, 'best' | 'rules' | 'day' | 'streak' | 'ball' | 'look' | 'seenLevel' | 'missions' | 'nextMission' | 'drawn'>;

export interface Synced {
  /** false: araya başka telefon girdi, kayıt yazılmadı */
  saved: boolean;
  rev: number;
  state: unknown;
  /** Bütün telefonların toplamı */
  xp: number;
  games: number;
  /** Bu telefonun payı */
  mine: { xp: number; games: number };
}

export interface CloudServer {
  readonly enabled: boolean;
  /** Giriş yapmış oyuncunun kimliği; misafirse null */
  userId(): Promise<string | null>;
  syncProgress(owner: string, device: string, xp: number, games: number, rev: number, state: State): Promise<Synced>;
}

const pack = ({ best, rules, day, streak, ball, look, seenLevel, missions, nextMission, drawn }: Saved): State =>
  structuredClone({ best, rules, day, streak, ball, look, seenLevel, missions, nextMission, drawn });
const outfit = (s: Pick<Saved, 'ball' | 'look'>) => JSON.stringify([s.ball, s.look]);

/** Hesaptaki kaydı telefondakiyle birleştirir: rekorun ve görevin ilerisi, kıyafetin son seçileni kalır. */
export function merge(s: Saved, raw: unknown): void {
  if (!raw || typeof raw !== 'object') return;
  const r = repair({ ...raw, xp: s.xp });
  if (s.day !== r.day) {
    s.day = r.day;
    s.best.gunluk = 0;
  }
  for (const m of Object.keys(s.best) as Mode[]) s.best[m] = Math.max(s.best[m], r.best[m]);
  s.streak = joinStreak(s.streak, r.streak);
  s.seenLevel = Math.max(s.seenLevel, r.seenLevel);
  s.drawn ||= r.drawn;
  if (r.nextMission > s.nextMission) [s.missions, s.nextMission] = [r.missions, r.nextMission];
  else if (r.nextMission === s.nextMission) for (const m of s.missions) m.done = Math.max(m.done, r.missions.find((x) => x.id === m.id)?.done ?? 0);
  if (!s.chosen) [s.look, s.ball] = [r.look, r.ball];
}

/** Giriş yapmış oyuncunun seviyesini ve seçimlerini hesabıyla eşitler. Oyunu bekletmez; bağlantı yoksa sonraki sefere kalır. */
export class Cloud {
  private queue: Promise<unknown> = Promise.resolve();

  /** changed: hesaptan gelen kayıt telefondakini değiştirdi */
  constructor(private readonly server: CloudServer, private readonly saved: Saved, private readonly save: () => void, private readonly changed: () => void) {}

  /** Hesapla eşitlendiyse true; misafirse ya da bağlantı yoksa false */
  sync(): Promise<boolean> {
    const run = this.queue.then(() => this.once()).catch(() => false);
    this.queue = run;
    return run;
  }

  private async once(): Promise<boolean> {
    const { server, saved } = this;
    if (!server.enabled) return false;
    const owner = await server.userId();
    if (!owner) return false;
    const seen = () => JSON.stringify([saved.xp, pack(saved)]);
    const before = seen();
    // Telefondaki ilerleme başka hesabınsa bu hesaba karışmaz
    const mine = !saved.link.owner || saved.link.owner === owner;
    const s = mine ? saved : { ...structuredClone(saved), ...freshProgress() };
    if (s.link.owner !== owner) {
      s.link = { ...NO_LINK, owner, device: crypto.randomUUID() };
      s.chosen = false;
      // Yanıt yolda kaybolursa aynı kazanç ikinci kez başka bir telefonmuş gibi sayılmasın
      if (mine) this.save();
    }
    for (let i = 0; i < 4; i++) {
      const sent = { xp: s.xp - s.link.xp, games: s.games - s.link.games, state: pack(s) };
      const r = await server.syncProgress(owner, s.link.device, sent.xp, sent.games, s.link.rev, sent.state);
      // Beklerken çıkış yapılmış ya da hesap silinmiş olabilir
      if (mine && saved.link.owner !== owner) return false;
      for (const k of ['xp', 'games'] as const) {
        const since = s[k] - s.link[k] - sent[k];
        s.link[k] = r[k] - r.mine[k];
        s[k] = r[k] + since;
      }
      s.link.rev = r.rev;
      if (!r.saved) merge(s, r.state);
      else if (outfit(s) === outfit(sent.state)) s.chosen = false;
      if (!mine) Object.assign(saved, s);
      this.save();
      if (r.saved) {
        if (before !== seen()) this.changed();
        return true;
      }
    }
    this.changed();
    return false;
  }
}
