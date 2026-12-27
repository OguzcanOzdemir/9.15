import type { SupabaseClient } from '@supabase/supabase-js';
import { ENGINE, type Shot } from '../core/judge';
import type { Mode } from '../core/rules';
import type { CloudServer, State, Synced } from './cloud';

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
/** Bekleme odası */
export interface Room extends DuelTicket {
  /** Odadaki hazır rakip */
  rival: string | null;
  /** Ortak başlangıca kalan süre, s; null: daha belli değil */
  in: number | null;
  /** Beklemeden oynamaya başlamış rakip */
  ahead: string | null;
  /** Çağrılan arkadaş şimdi oynamak istemedi */
  declined: boolean;
}
export interface Rival {
  /** Adını yazmadıysa null */
  tag: string | null;
  bond: Bond;
  name: string;
  total: number;
  shots: number;
  /** Beş atışını bitirdi, puanı kesinleşti */
  done: boolean;
  /** Son haberinden beri geçen süre, s */
  away: number;
}
export interface Live {
  now: string;
  /** Rövanş isteyen varsa yeni düellonun kodu */
  next: string | null;
  rival: Rival | null;
}
export type Provider = 'google' | 'apple';
/** giden: istek gönderildi, gelen: o istedi; null: aralarında bir şey yok */
export type Bond = 'arkadas' | 'giden' | 'gelen' | null;
export interface Person {
  /** Oyuncunun ötekilere gösterilen kimliği */
  tag: string;
  name: string;
  /** Çevrim içi */
  on: boolean;
  me: boolean;
  bond: Bond;
  /** Oyna modundaki rekoru */
  best: number | null;
}
export interface Players {
  /** Çevrim içi kişi sayısı, adını yazmamış olanlarla birlikte */
  online: number;
  /** Çevrim içi olup adını yazmış olanların sayısı */
  named: number;
  /** Adını yazmış bütün oyuncuların sayısı */
  total: number;
  /** Çevrim içi olanlar; yalnızca ilk sayfada */
  near: Person[];
  /** Çevrim dışı olanların bir sayfası */
  far: Person[];
}
export interface Hello {
  online: number;
  /** Bekleyen arkadaşlık isteği */
  requests: number;
  /** Bekleme odasından çağıran arkadaş */
  invite: { code: string; name: string } | null;
}

/** code: sunucunun verdiği kısa neden ('ad_uygunsuz' gibi); bağlantı yoksa 'baglanti' */
export class OnlineError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Yanıt bu kadar gecikirse bağlantı yok sayılır, ms */
const TIMEOUT = 12000;
/** Taşınacak misafir hesabının anahtarı */
const MOVE = '9.15/tasima';

/** Sunucuyla konuşan tek yer. Oyunu hiç bekletmez; hesap ilk gerektiğinde sessizce açılır. */
export class Online implements CloudServer {
  private made: Promise<SupabaseClient> | null = null;
  private login: Promise<void> | null = null;
  private run: Promise<string> | null = null;
  /** Bu sayfanın çevrim içi sayısındaki kimliği; hesapla ilgisi yoktur */
  private readonly tab = crypto.randomUUID();

  constructor(private readonly url: string, private readonly key: string, private readonly storage?: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }) {}

  private get keep(): { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void } {
    return this.storage ?? localStorage;
  }

  get enabled(): boolean {
    return !!this.url && !!this.key;
  }

  /** Kitaplık oyunun açılışını ağırlaştırmasın diye ilk istekte yüklenir. */
  private client(): Promise<SupabaseClient> {
    this.made ??= import('@supabase/supabase-js').then(({ createClient }) =>
      createClient(this.url, this.key, {
        auth: { storageKey: '9.15/oturum', detectSessionInUrl: false, flowType: 'pkce', ...(this.storage && { storage: this.storage }) },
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

  /** Sayfanın açık olduğunu bildirir; çevrim içi kişi sayısını, bekleyen istekleri ve çağrıyı alır. */
  hello(): Promise<Hello> {
    return this.call('hello', { p_id: this.tab }, false);
  }

  // Arkadaşlar

  /** Adını yazmış bütün oyuncular; skip: çevrim dışı olanlardan kaçı daha önce alındı */
  players(skip = 0): Promise<Players> {
    return this.call('players', { p_skip: skip }, false);
  }
  friends(): Promise<Person[]> {
    return this.call('my_friends');
  }
  find(text: string): Promise<Person[]> {
    return this.call('find_players', { p_text: text });
  }
  /** İstek gönderir; öteki daha önce istemişse arkadaş olurlar. */
  ask(tag: string): Promise<Bond> {
    return this.call('ask_friend', { p_tag: tag });
  }
  answer(tag: string, yes: boolean): Promise<Bond> {
    return this.call('answer_friend', { p_tag: tag, p_yes: yes });
  }
  unfriend(tag: string): Promise<void> {
    return this.call('drop_friend', { p_tag: tag });
  }
  callFriend(code: string, tag: string): Promise<void> {
    return this.call('call_friend', { p_code: code, p_tag: tag });
  }
  decline(code: string): Promise<void> {
    return this.call('decline_call', { p_code: code });
  }

  // Canlı düello

  /** Rakip arar; bulununca düellonun kodunu verir. fresh: yeni arama */
  seek(fresh: boolean): Promise<string | null> {
    return this.call('seek', { p_fresh: fresh });
  }
  stopSeek(): Promise<void> {
    return this.call('stop_seek');
  }
  room(code: string): Promise<Room> {
    return this.call('room', { p_code: code });
  }
  live(game: string, total: number, shots: number): Promise<Live> {
    return this.call('duel_live', { p_game: game, p_total: total, p_shots: shots });
  }
  rematch(code: string): Promise<string> {
    return this.call('rematch', { p_code: code });
  }

  // Giriş

  /** Supabase panelinde açılmış giriş yolları; açılmayanın düğmesi görünmez */
  async providers(): Promise<Provider[]> {
    const r = await fetch(`${this.url}/auth/v1/settings`, { headers: { apikey: this.key }, signal: AbortSignal.timeout(TIMEOUT) });
    const { external } = (await r.json()) as { external: Record<string, boolean> };
    return (['google', 'apple'] as const).filter((p) => external[p]);
  }
  /** Google ya da Apple ile girdiyse hangisi; misafirse ya da hesap yoksa null */
  async account(): Promise<Provider | null> {
    const { data } = await (await this.client()).auth.getSession();
    const u = data.session?.user;
    return u && !u.is_anonymous ? ((u.app_metadata.provider as Provider) ?? null) : null;
  }
  async userId(): Promise<string | null> {
    const { data } = await (await this.client()).auth.getSession();
    const u = data.session?.user;
    return u && !u.is_anonymous ? u.id : null;
  }
  syncProgress(owner: string, device: string, xp: number, games: number, rev: number, state: State): Promise<Synced> {
    return this.call('sync_progress', { p_owner: owner, p_device: device, p_xp: xp, p_games: games, p_rev: rev, p_state: state });
  }
  /** Giriş yapılan hesaptaki ilk ad; takma ad olarak yalnızca önerilir */
  async firstName(): Promise<string> {
    const { data } = await (await this.client()).auth.getSession();
    const m = data.session?.user.user_metadata as { full_name?: unknown; name?: unknown } | undefined;
    const n = m?.full_name ?? m?.name;
    return typeof n === 'string' ? n.trim().split(/\s+/)[0]!.slice(0, 16) : '';
  }
  myName(): Promise<string | null> {
    return this.call('my_name');
  }
  /** Giriş sayfasına gider. Misafirin puanları dönüşte yeni hesaba taşınsın diye anahtar saklanır. */
  async signIn(provider: Provider, back: string): Promise<void> {
    const { auth } = await this.client();
    if ((await auth.getSession()).data.session) this.keep.setItem(MOVE, await this.call<string>('make_transfer'));
    const { error } = await auth.signInWithOAuth({ provider, options: { redirectTo: back, ...(provider === 'google' && { queryParams: { prompt: 'select_account' } }) } });
    if (error) throw new OnlineError('baglanti');
  }
  /** Giriş sayfasından dönüşü tamamlar; code adresteki tek kullanımlık koddur. */
  async signedIn(code: string): Promise<void> {
    const { error } = await (await this.client()).auth.exchangeCodeForSession(code);
    if (error) throw new OnlineError('giris_olmadi');
    // Taşıma o an olmazsa anahtar durur, sayfa bir daha açılınca denenir
    await this.move().catch(() => {});
  }
  /** Bekleyen misafir puanlarını bu hesaba taşır. */
  async move(): Promise<void> {
    const token = this.keep.getItem(MOVE);
    if (!token) return;
    await this.stubborn(() => this.call('take_transfer', { p_token: token }));
    this.keep.removeItem(MOVE);
  }
  signOut(): Promise<void> {
    return this.leave();
  }

  /** Hesabı, adı ve bütün puanları siler. */
  async deleteAccount(): Promise<void> {
    await this.call('delete_account');
    await this.leave();
  }
}
