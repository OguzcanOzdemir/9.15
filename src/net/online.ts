import type { SupabaseClient } from '@supabase/supabase-js';
import { ENGINE, type Shot } from '../core/judge';
import type { Mode } from '../core/rules';

export interface Row {
  rank: number;
  name: string;
  total: number;
  goals: number;
  me: boolean;
}
export interface Board {
  /** Tablodaki oyuncu sayısı; satırlar ilk 50 ile oyuncunun kendisidir */
  players: number;
  rows: Row[];
}
export interface Duel {
  code: string;
  owner: string | null;
  mine: boolean;
  /** Kalan başlama hakkı */
  left: number;
  rows: Row[];
}
export interface DuelTicket {
  code: string;
  game: string;
  seed: number;
}
export interface DuelEntry {
  code: string;
  owner: string | null;
  /** Kendi puanı; null: daha oynamadı */
  total: number | null;
  rank: number;
  players: number;
  rival: { name: string; total: number } | null;
  /** Oyuncudan sonra gelen en yeni sonucun anı */
  fresh: string | null;
}
export interface Finish {
  total: number;
  /** Oyuncunun bu tablodaki en iyi puanı ve sırası */
  best?: number;
  rank?: number;
  duel?: string;
}
export type Period = 'hafta' | 'tum';

/** code: sunucunun verdiği kısa neden ('ad_uygunsuz' gibi); bağlantı yoksa 'baglanti' */
export class OnlineError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Yanıt bu kadar gecikirse bağlantı yok sayılır, ms */
const TIMEOUT = 12000;

/** Sunucuyla konuşan tek yer. Oyunu hiç bekletmez; hesap ilk gerektiğinde sessizce açılır. */
export class Online {
  private made: Promise<SupabaseClient> | null = null;
  private login: Promise<void> | null = null;
  private run: Promise<string> | null = null;

  constructor(private readonly url: string, private readonly key: string, private readonly storage?: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }) {}

  get enabled(): boolean {
    return !!this.url && !!this.key;
  }

  /** Kitaplık oyunun açılışını ağırlaştırmasın diye ilk istekte yüklenir. */
  private client(): Promise<SupabaseClient> {
    this.made ??= import('@supabase/supabase-js').then(({ createClient }) =>
      createClient(this.url, this.key, {
        auth: { storageKey: '9.15/oturum', detectSessionInUrl: false, ...(this.storage && { storage: this.storage }) },
        global: { fetch: (u, o) => fetch(u, { ...o, signal: o?.signal ?? AbortSignal.timeout(TIMEOUT) }) },
      }),
    ).catch((e: unknown) => {
      this.made = null;
      throw e;
    });
    return this.made;
  }

  /** Oturum yoksa misafir hesabı açar. */
  private enter(): Promise<void> {
    this.login ??= (async () => {
      const { auth } = await this.client();
      const { data } = await auth.getSession();
      if (data.session) return;
      const { error } = await auth.signInAnonymously();
      if (error) throw new OnlineError(error.status === 429 ? 'cok_hizli' : 'baglanti');
    })().finally(() => (this.login = null));
    return this.login;
  }

  private async call<T>(name: string, args: object = {}, member = true, again = true): Promise<T> {
    let error: { message: string; code?: string } | null;
    let data: unknown;
    try {
      const c = await this.client();
      if (member) await this.enter();
      ({ data, error } = await c.rpc(name, args));
    } catch (e) {
      throw e instanceof OnlineError ? e : new OnlineError('baglanti');
    }
    if (!error) return data as T;
    // Silinmiş ya da süresi geçmiş oturum: yenisi açılıp bir kez daha denenir
    if (again && member && (error.code?.startsWith('PGRST30') || error.code === '23503' || error.message === 'giris_gerek')) {
      await this.leave();
      return this.call(name, args, member, false);
    }
    throw new OnlineError(error.code === 'P0001' ? error.message : 'baglanti');
  }

  private async leave(): Promise<void> {
    await (await this.client()).auth.signOut({ scope: 'local' });
  }

  /** Bağlantı anlık koptuysa birkaç kez dener. */
  private async stubborn<T>(f: () => Promise<T>): Promise<T> {
    for (let i = 0; ; i++)
      try {
        return await f();
      } catch (e) {
        if (i === 2 || !(e instanceof OnlineError) || e.code !== 'baglanti') throw e;
        await sleep(1200 * (i + 1));
      }
  }

  private open(run: Promise<string>): void {
    run.catch(() => {});
    this.run = run;
  }
  /** Oyunun başladığını haber verir; yanıt beklenmez. */
  begin(mode: Exclude<Mode, 'duello'>, seed: number, day: string): void {
    this.open(this.stubborn(() => this.call<string>('start_game', mode === 'gunluk' ? { p_mode: mode, p_day: day } : { p_mode: mode, p_seed: seed })));
  }
  beginDuel(t: DuelTicket): void {
    this.open(this.call<string>('start_duel', { p_game: t.game }));
  }
  /** Yarıda bırakılan oyunun puanı gönderilmez. */
  drop(): void {
    this.run = null;
  }

  /** Biten oyunun atışlarını gönderir; puanı sunucu hesaplar. */
  async finish(shots: Shot[]): Promise<Finish> {
    const run = this.run;
    this.run = null;
    if (!run) throw new OnlineError('oyun_yok');
    const game = await run;
    return this.stubborn(async () => {
      const c = await this.client();
      const { data, error } = await c.functions.invoke<Finish>('finish', { body: { engine: ENGINE, game, shots } });
      if (!error) return data!;
      const why = error.context instanceof Response ? await error.context.json().catch(() => null) : null;
      throw new OnlineError(why?.error && why.error !== 'sunucu' ? why.error : 'baglanti');
    });
  }

  leaders(mode: Mode, period: Period): Promise<Board> {
    return this.call('leaders', { p_mode: mode, p_period: period }, false);
  }
  setName(name: string): Promise<string> {
    return this.call('set_name', { p_name: name });
  }
  createDuel(): Promise<DuelTicket> {
    return this.call('create_duel');
  }
  joinDuel(code: string): Promise<DuelTicket> {
    return this.call('join_duel', { p_code: code });
  }
  async viewDuel(code: string): Promise<Duel> {
    const d = await this.call<Duel | null>('view_duel', { p_code: code }, false);
    if (!d) throw new OnlineError('duello_yok');
    return d;
  }
  myDuels(): Promise<DuelEntry[]> {
    return this.call('my_duels');
  }
  /** Hesabı, adı ve bütün puanları siler. */
  async deleteAccount(): Promise<void> {
    await this.call('delete_account');
    await this.leave();
  }
}
