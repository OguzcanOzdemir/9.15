import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import { ENGINE, PART, type Shot } from '../core/judge';
import type { Look } from '../core/locker';
import type { Mode } from '../core/rules';
import { Backoff, delay } from './backoff';
import type { CloudServer, State, Synced } from './cloud';

export interface Row {
  rank: number;
  name: string;
  total: number;
  goals: number;
  me: boolean;
  /** Oyuncunun kimliği; adını yazmamış misafirde boştur */
  tag?: string | null;
  /** Düelloyu yarıda bıraktı, puanı yetse de yenildi */
  out?: boolean;
}
export interface Board {
  /** Tablodaki oyuncu sayısı. Her oyun ayrı satırdır; ilk 100 oyun gelir, oraya giremeyen oyuncunun en iyisi de eklenir */
  players: number;
  rows: Row[];
  /** Oynayıp adını yazmadığı için listede olmayanlar */
  unnamed?: number;
  /** Tablo sıfırlanmadan önceki haftanın ya da günün birincisi */
  last?: { name: string; total: number } | null;
}
/** Düello tablosunun satırı; berabere biten maç yalnızca played içindedir */
export interface Duelist {
  rank: number;
  name: string;
  played: number;
  won: number;
  lost: number;
  me: boolean;
  tag?: string | null;
}
export interface Duel {
  code: string;
  owner: string | null;
  mine: boolean;
  /** 0: artık oynanamaz */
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
  rival: { name: string; total: number; out: boolean } | null;
  /** Maçı oyuncunun kendisi yarıda bıraktı */
  out: boolean;
  /** Oyuncudan sonra gelen en yeni sonucun anı */
  fresh: string | null;
}
export interface Finish {
  total: number;
  /** Oyuncunun bu tablodaki en iyi puanı ve sırası */
  best?: number;
  rank?: number;
  duel?: string;
  /** Düelloda rakibin puanı */
  foe?: number | null;
}
export type Period = 'hafta' | 'tum';
/** Bekleme odası */
export interface Room extends DuelTicket {
  /** Odadaki hazır rakip */
  rival: string | null;
  /** Ortak başlangıca kalan süre, s; null: daha belli değil */
  in: number | null;
  /** Rakibin forması ve görünüşü, olduğu gibi */
  look: unknown;
  /** İlk vuruş oyuncunun */
  first: boolean;
  /** Çağrılan arkadaş şimdi oynamak istemedi */
  declined: boolean;
}
export interface Rival {
  /** Adını yazmadıysa null */
  tag: string | null;
  bond: Bond;
  name: string;
  /** Son haberinden beri geçen süre, s */
  away: number;
}
/** Maçın sunucudaki durumu */
export interface Live {
  now: string;
  /** Sıradaki vuruş, 0..13 */
  kick: number;
  /** İstenen yerden sonraki vuruşlar; null: süresi dolmuş */
  shots: (Shot | null)[];
  over: boolean;
  /** Maçı yarıda bırakan */
  left: 'ben' | 'o' | null;
  /** Rakip şu an rövanş için bekliyor */
  wants: boolean;
  rival: Rival | null;
}
export type Provider = 'google' | 'apple';
/** Apple'ın giriş penceresinden dönen kimlik. code: iznin geri alınmasında kullanılan tek kullanımlık kod */
export interface AppleId {
  token: string;
  nonce: string;
  code: string;
  /** Apple adı yalnızca ilk girişte verir */
  name: string;
}
/** Şikâyetin nedeni */
export type Why = 'ad' | 'hile' | 'davranis';
/** giden: istek gönderildi, gelen: o istedi; null: aralarında bir şey yok */
export type Bond = 'arkadas' | 'giden' | 'gelen' | null;
export interface Person {
  /** Oyuncunun ötekilere gösterilen kimliği */
  tag: string;
  name: string;
  /** Çevrim içi */
  on: boolean;
  /** Şu an oyunun içinde */
  play: boolean;
  me: boolean;
  bond: Bond;
  /** Üye değil: arkadaş eklenemez, düelloya çağrılamaz */
  guest: boolean;
  /** Oyna modundaki rekoru */
  best: number | null;
}
export interface Players {
  /** Çevrim içi kişi sayısı, adını yazmamış olanlarla birlikte */
  online: number;
  /** Çevrim içi olup şu an oynayanlar, misafirlerle birlikte */
  playing: number;
  /** Çevrim içi olup adını yazmış olanların sayısı */
  named: number;
  /** Adını yazmış bütün oyuncuların sayısı */
  total: number;
  /** Çevrim içi olanlar; yalnızca ilk sayfada */
  near: Person[];
  /** Çevrim dışı olanların bir sayfası */
  far: Person[];
}
/** Bekleme odasından çağıran arkadaş */
export interface Invite {
  code: string;
  name: string;
}
export interface Hello {
  online: number;
  /** Şu an düello ve üç can oynayanlar. Sunucu güncellenmemişse (duel_crowd, solo_crowd) gelmez. */
  duels?: number;
  solo?: number;
  /** Sunucunun bu telefonu tanıdığı hesap: üye mi, adı ne. Sunucu güncellenmemişse (standings) bu ikisi gelmez. */
  member?: boolean;
  name?: string | null;
  /** Bekleyen arkadaşlık isteği */
  requests: number;
  /** Çevrim içi arkadaşı var, çağrı gelebilir */
  near: boolean;
  invite: Invite | null;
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
/** Oturumun saklandığı yer */
const SESSION = '9.15/oturum';
/** Taşınacak misafir hesabının anahtarı */
const MOVE = '9.15/tasima';
/** Oturum anahtarının yenilenmesi en çok bu kadar beklenir, ms */
const PATIENCE = 8000;
/** Biten ama sunucuya ulaştığı daha bilinmeyen oyunlar */
const OWED = '9.15/bekleyen';
/** Sunucu yarım kalan oyunu bir gün tutar, ms */
const KEPT = 23 * 3600e3;
interface Owed {
  game: string;
  shots: Shot[];
  at: number;
}

/** Sunucuyla konuşan tek yer. Oyunu hiç bekletmez; hesap ilk gerektiğinde sessizce açılır. */
export class Online implements CloudServer {
  private made: Promise<SupabaseClient> | null = null;
  private login: Promise<void> | null = null;
  /** Yenilenemeyen anahtarın son denendiği an */
  private tried = -Infinity;
  /** Misafir hesabı açılamadıysa yeniden denemeden önceki bekleme */
  private readonly opening = new Backoff(5000, 120000);
  private run: Promise<string> | null = null;
  /** Şu an gönderilen oyunlar */
  private readonly sending = new Set<string>();
  /** Saklanan oyunlar bu andan önce yeniden denenmez */
  private rest = 0;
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
        auth: { storageKey: SESSION, detectSessionInUrl: false, flowType: 'pkce', ...(this.storage && { storage: this.storage }) },
        global: { fetch: (u, o) => fetch(u, { ...o, signal: o?.signal ?? AbortSignal.timeout(TIMEOUT) }) },
      }),
    ).catch((e: unknown) => {
      this.made = null;
      throw e;
    });
    return this.made;
  }

  /**
   * Telefondaki oturum; hiç yoksa null. Anahtarı o an yenilenemiyorsa 'baglanti' verir. Kitaplık bu durumda
   * sessizce yabancı gibi sorar: arkadaşlar "Ekle" diye görünür, üyenin üstüne misafir hesabı açılırdı.
   */
  private async session(): Promise<Session | null> {
    const { auth } = await this.client();
    const read = () => Promise.race([auth.getSession().then((r) => r.data.session), sleep(PATIENCE).then(() => null)]);
    const kept = () => {
      try {
        return !!this.keep.getItem(SESSION);
      } catch {
        return false;
      }
    };
    let s = await read();
    if (!s && kept() && performance.now() - this.tried > PATIENCE) {
      this.tried = performance.now();
      // Kitaplık başarısız yenilemeyi bir dakika ezberler; bağlantı geri gelmişse beklenmez
      (auth as unknown as { lastRefreshFailure: unknown }).lastRefreshFailure = null;
      s = await read();
    }
    if (!s && kept()) throw new OnlineError('baglanti');
    return s;
  }

  /** Oturum yoksa misafir hesabı açar. */
  private enter(): Promise<void> {
    this.login ??= (async () => {
      const { auth } = await this.client();
      if (await this.session()) return;
      // Sunucu zorlanırken her istek yeni hesap denemesin; toparlanamaz
      if (!this.opening.ready) throw new OnlineError('baglanti');
      const { error } = await auth.signInAnonymously();
      if (error) {
        this.opening.fail();
        throw new OnlineError(error.status === 429 ? 'cok_hizli' : 'baglanti');
      }
      this.opening.done();
    })().finally(() => (this.login = null));
    return this.login;
  }

  private async call<T>(name: string, args: object = {}, member = true, again = true, limit = TIMEOUT): Promise<T> {
    let error: { message: string; code?: string } | null;
    let data: unknown;
    try {
      const c = await this.client();
      await (member ? this.enter() : this.session());
      ({ data, error } = await c.rpc(name, args).abortSignal(AbortSignal.timeout(limit)));
    } catch (e) {
      throw e instanceof OnlineError ? e : new OnlineError('baglanti');
    }
    if (!error) return data as T;
    // Sunucunun tanımadığı oturum onarılıp bir kez daha denenir
    if (again && (error.code?.startsWith('PGRST30') || error.code === '23503' || error.message === 'giris_gerek')) {
      await this.renew();
      return this.call(name, args, member, false, limit);
    }
    throw new OnlineError(error.code === 'P0001' ? error.message : 'baglanti');
  }

  /** Telefonun saati geriyse anahtar sunucuda çoktan eskimiştir, yenisi alınır. Hesap silinmişse oturum kapanır; bağlantı yoksa oturuma dokunulmaz. */
  private async renew(): Promise<void> {
    const { auth } = await this.client();
    const { error } = await auth.refreshSession();
    if (error?.name === 'AuthRetryableFetchError') throw new OnlineError('baglanti');
    if (error) await this.leave();
  }

  private async leave(): Promise<void> {
    await (await this.client()).auth.signOut({ scope: 'local' });
  }

  /** Bağlantı anlık koptuysa üç kez dener; still doğru dedikçe sürdürür. */
  private async stubborn<T>(f: () => Promise<T>, still = () => false): Promise<T> {
    for (let i = 0; ; i++)
      try {
        return await f();
      } catch (e) {
        if ((i > 1 && !still()) || !(e instanceof OnlineError) || e.code !== 'baglanti') throw e;
        await sleep(delay(i, 1200, 30000));
      }
  }

  private open(run: Promise<string>): void {
    run.catch(() => {});
    this.run = run;
  }
  /** Oyunun başladığını haber verir; yanıt beklenmez. Bağlantı oyun sürerken gelirse o zaman ulaşır. */
  begin(mode: Exclude<Mode, 'duello'>, seed: number, day: string): void {
    const run: Promise<string> = this.stubborn(() => this.call<string>('start_game', mode === 'gunluk' ? { p_mode: mode, p_day: day } : { p_mode: mode, p_seed: seed }), () => this.run === run);
    this.open(run);
  }
  /** Yarıda bırakılan oyunun puanı gönderilmez. */
  drop(): void {
    this.run = null;
  }

  /** Biten oyunun atışlarını gönderir; puanı sunucu hesaplar. Ulaşamazsa oyun telefonda saklanır ve 'saklandi' der, sonra settle gönderir. */
  async finish(shots: Shot[]): Promise<Finish> {
    const run = this.run;
    this.run = null;
    if (!run) throw new OnlineError('oyun_yok');
    const o: Owed = { game: await run, shots, at: Date.now() };
    // Yanıt beklerken sayfa kapanabilir
    this.owe([...this.owed(), o].slice(-5));
    return this.pay(o);
  }

  /** Bağlantı varken çağrılır: saklanan oyunları gönderir, son sayılanın sonucunu verir */
  async settle(): Promise<Finish | null> {
    let last: Finish | null = null;
    if (performance.now() < this.rest) return last;
    for (const o of this.owed())
      if (!this.sending.has(o.game))
        try {
          last = await this.pay(o);
        } catch (e) {
          if (!(e instanceof OnlineError) || e.code !== 'saklandi') continue;
          this.rest = performance.now() + 60000;
          break;
        }
    return last;
  }
  private async pay({ game, shots }: Owed): Promise<Finish> {
    const forget = () => this.owe(this.owed().filter((o) => o.game !== game));
    this.sending.add(game);
    try {
      const f = await this.judge(game, shots);
      forget();
      return f;
    } catch (e) {
      if (e instanceof OnlineError && e.code === 'baglanti') throw new OnlineError('saklandi');
      forget();
      throw e;
    } finally {
      this.sending.delete(game);
    }
  }
  private owed(): Owed[] {
    try {
      const list = JSON.parse(this.keep.getItem(OWED) ?? '[]') as Owed[];
      return list.filter((o) => typeof o.game === 'string' && Array.isArray(o.shots) && Date.now() - o.at < KEPT);
    } catch {
      return [];
    }
  }
  private owe(list: Owed[]): void {
    try {
      if (list.length) this.keep.setItem(OWED, JSON.stringify(list));
      else this.keep.removeItem(OWED);
    } catch {
      /* depolama kapalıysa puan yalnızca şimdi gönderilebilir */
    }
  }
  /** Biten düellonun puanı; vuruşlar zaten sunucudadır. */
  finishDuel(game: string): Promise<Finish> {
    return this.judge(game, []);
  }
  /** Uzun oyun parça parça doğrulanır: sunucu her parçadan sonra imzalı ara durumu verir, sonraki parça onunla gider */
  private async judge(game: string, shots: Shot[]): Promise<Finish> {
    let at: string | undefined;
    for (let i = 0; ; i += PART) {
      const f = await this.part({ engine: ENGINE, game, shots: shots.slice(i, i + PART), at, more: i + PART < shots.length });
      if (!('at' in f)) return f;
      at = f.at;
    }
  }
  private part(body: object): Promise<Finish | { at: string }> {
    return this.stubborn(async () => {
      const c = await this.client();
      const known = await this.session();
      const { data, error } = await c.functions.invoke<Finish | { at: string }>('finish', { body });
      if (!error) return data!;
      const why = error.context instanceof Response ? await error.context.json().catch(() => null) : null;
      // Oturum telefonda dururken gelen 'giris_gerek', kimlik sunucusunun o an yanıt veremediğidir; puan silinmez
      const passing = why?.error === 'sunucu' || (known && why?.error === 'giris_gerek');
      throw new OnlineError(why?.error && !passing ? why.error : 'baglanti');
    });
  }

  leaders(mode: Mode, period: Period): Promise<Board> {
    return this.call('leaders', { p_mode: mode, p_period: period }, false);
  }
  duelists(period: Period): Promise<{ players: number; rows: Duelist[] }> {
    return this.call('duelists', { p_period: period }, false);
  }
  /** Herkesin bütün modlarda bitirdiği oyunların sayısı */
  played(): Promise<number> {
    return this.call('games_played', {}, false);
  }
  setName(name: string): Promise<string> {
    return this.call('set_name', { p_name: name });
  }
  createDuel(): Promise<DuelTicket> {
    return this.call('duel_new');
  }
  joinDuel(code: string): Promise<DuelTicket> {
    return this.call('duel_enter', { p_code: code });
  }
  async viewDuel(code: string): Promise<Duel> {
    const d = await this.call<Duel | null>('view_duel', { p_code: code }, false);
    if (!d) throw new OnlineError('duello_yok');
    return d;
  }
  myDuels(): Promise<DuelEntry[]> {
    return this.call('my_duels');
  }

  /** Sayfanın açık olduğunu bildirir; çevrim içi kişi sayısını, bekleyen istekleri ve çağrıyı alır. play: oyunun içinde */
  hello(play = false): Promise<Hello> {
    return this.call('hello', { p_id: this.tab, p_play: play }, false);
  }

  /** Şu an çağıran arkadaş; iki hello arasında sorulur */
  myCall(): Promise<Invite | null> {
    return this.call('my_call');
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

  // Şikâyet ve engel

  report(tag: string, why: Why): Promise<void> {
    return this.call('report_player', { p_tag: tag, p_why: why });
  }
  /** Engellenenle birbirini listede görmez, düelloda eşleşmez; arkadaşsa ayrılırlar. */
  block(tag: string): Promise<void> {
    return this.call('block_player', { p_tag: tag });
  }
  unblock(tag: string): Promise<void> {
    return this.call('unblock_player', { p_tag: tag });
  }
  blocks(): Promise<Pick<Person, 'tag' | 'name'>[]> {
    return this.call('my_blocks', {}, false);
  }

  // Canlı düello

  /** Rakip arar; bulununca düellonun kodunu verir. fresh: yeni arama */
  seek(fresh: boolean): Promise<string | null> {
    return this.call('duel_find', { p_fresh: fresh });
  }
  stopSeek(): Promise<void> {
    return this.call('stop_seek');
  }
  /** Odada bekler; rakip de buradaysa maç kurulmuştur. look: rakibin ekranında giyeceği forma */
  room(code: string, look: Look | null = null): Promise<Room> {
    return this.call('duel_room', { p_code: code, p_look: look });
  }
  /** Maçın nabzı: varsa vuruşu bırakır, from ve sonrasındaki vuruşları alır. Yinelenmesi zararsızdır. */
  live(game: string, from: number, kick: { n: number; shot: Shot | null } | null = null): Promise<Live> {
    return this.call('duel_turn', { p_game: game, p_from: from, ...(kick && { p_n: kick.n, p_shot: kick.shot }) }, true, true, 5000);
  }
  leaveDuel(game: string): Promise<void> {
    return this.stubborn(() => this.call('duel_leave', { p_game: game }));
  }
  rematch(code: string): Promise<string> {
    return this.call('duel_next', { p_code: code });
  }

  // Giriş

  /** Supabase panelinde açılmış giriş yolları; açılmayanın düğmesi görünmez. Apple ile giriş yalnızca iPhone uygulamasındadır. */
  async providers(): Promise<Provider[]> {
    const r = await fetch(`${this.url}/auth/v1/settings`, { headers: { apikey: this.key }, signal: AbortSignal.timeout(TIMEOUT) });
    const { external } = (await r.json()) as { external: Record<string, boolean> };
    return (['google', 'apple'] as const).filter((p) => external[p]);
  }
  /** Giriş yapmış oyuncu; misafirse ya da hesap yoksa null. Bağlantı kopukken de telefondaki oturumdan bilinir. */
  private async holder(): Promise<User | null> {
    const s = await this.session().catch((): Session | null => {
      try {
        return JSON.parse(this.keep.getItem(SESSION) ?? 'null');
      } catch {
        return null;
      }
    });
    return s?.user && !s.user.is_anonymous ? s.user : null;
  }
  /** Google ya da Apple ile girdiyse hangisi */
  async account(): Promise<Provider | null> {
    return ((await this.holder())?.app_metadata.provider as Provider) ?? null;
  }
  /** Hesaba Apple ile de giriliyor mu; aynı e-postayla iki yoldan girenin hesabı birdir */
  async hasApple(): Promise<boolean> {
    return !!((await this.holder())?.app_metadata.providers as string[] | undefined)?.includes('apple');
  }
  async userId(): Promise<string | null> {
    return (await this.holder())?.id ?? null;
  }
  syncProgress(owner: string, device: string, xp: number, games: number, rev: number, state: State): Promise<Synced> {
    return this.call('sync_progress', { p_owner: owner, p_device: device, p_xp: xp, p_games: games, p_rev: rev, p_state: state });
  }
  /** Giriş yapılan hesaptaki ilk ad; takma ad olarak yalnızca önerilir */
  async firstName(): Promise<string> {
    const m = (await this.holder())?.user_metadata as { full_name?: unknown; name?: unknown } | undefined;
    const n = m?.full_name ?? m?.name;
    return typeof n === 'string' ? n.trim().split(/\s+/)[0]!.slice(0, 16) : '';
  }
  myName(): Promise<string | null> {
    return this.call('my_name');
  }
  /** Misafirin puanları girişten sonra yeni hesaba taşınsın diye anahtar saklanır. */
  private async pack(): Promise<void> {
    if (await this.session()) this.keep.setItem(MOVE, await this.call<string>('make_transfer'));
  }
  /** Giriş sayfasının adresini verir. */
  async signIn(provider: Provider, back: string): Promise<string> {
    const { auth } = await this.client();
    await this.pack();
    const { data, error } = await auth.signInWithOAuth({ provider, options: { redirectTo: back, skipBrowserRedirect: true, ...(provider === 'google' && { queryParams: { prompt: 'select_account' } }) } });
    if (error || !data.url) throw new OnlineError('baglanti');
    return data.url;
  }
  /** Giriş sayfasından dönüşü tamamlar; code adresteki tek kullanımlık koddur. */
  async signedIn(code: string): Promise<void> {
    const { error } = await (await this.client()).auth.exchangeCodeForSession(code);
    if (error) throw new OnlineError('giris_olmadi');
    // Taşıma o an olmazsa anahtar durur, sayfa bir daha açılınca denenir
    await this.move().catch(() => {});
  }
  /** Apple'ın kendi penceresinden alınan kimlikle girer. */
  async enterApple({ token, nonce }: AppleId): Promise<void> {
    const { auth } = await this.client();
    await this.pack();
    const { error } = await auth.signInWithIdToken({ provider: 'apple', token, nonce });
    if (error) throw new OnlineError('giris_olmadi');
    await this.move().catch(() => {});
  }
  /** Oyunun Apple hesabındaki iznini geri alır; hesap silinmeden önce çağrılır. */
  async revokeApple(code: string): Promise<void> {
    const { error } = await (await this.client()).functions.invoke('apple', { body: { code } });
    if (error) throw new OnlineError('baglanti');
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
