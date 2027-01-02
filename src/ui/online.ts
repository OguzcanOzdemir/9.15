import { platform } from '#platform';
import type { Game, Mode } from '../core/game';
import { kickOf, MAX_SHOTS, packShot, type Shot } from '../core/judge';
import { due } from '../core/nudge';
import { levelOf } from '../core/progress';
import { DUEL_SHOTS, firstKicks } from '../core/rules';
import { freshProgress, NO_LINK, save, today, type Saved } from '../core/storage';
import { delay } from '../net/backoff';
import { streakDays } from '../core/streak';
import { OnlineError, type Board, type Duel, type DuelEntry, type Duelist, type Finish, type Hello, type Invite, type Live, type Online, type Period, type Person, type Provider, type Rival, type Room, type Row } from '../net/online';
import { FriendsUi } from './friends';
import type { Hud } from './hud';
import { PlayerUi } from './player';
import { duelNews, int, perks, placeOf, playNews, trouble } from './text';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const reason = (e: unknown): string => {
  if (!(e instanceof OnlineError)) console.error(e);
  return trouble(e instanceof OnlineError ? e.code : '');
};

export interface OnlineHooks {
  /** Rakip belli oldu: maç başlamadan oyuncusu hazırlanır */
  meet: (r: Room, rival: string) => void;
  /** Düelloyu başlatır */
  play: (r: Room, rival: string) => void;
  open: (d: HTMLDialogElement) => void;
  save: () => void;
  /** Seviyeyi ve seçimleri hesapla eşitler; olmadıysa false */
  sync: () => Promise<boolean>;
  /** İlerleme değişti: menü ve oyuncu yenilenir */
  changed: () => void;
  share: (text: string, url: string) => void;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Arka plandaki sayfa bekler: oyuncu ekrana bakmazken maç başlamasın */
const awake = () => new Promise<void>((r) => {
  if (!document.hidden) return r();
  const f = () => {
    if (document.hidden) return;
    document.removeEventListener('visibilitychange', f);
    r();
  };
  document.addEventListener('visibilitychange', f);
});
const RULES = `Aynı ${DUEL_SHOTS} frikiği sırayla atarsınız, biri vururken öteki izler. Çok puan alan kazanır.`;
/** Çevrim içi sayısı, istekler ve düello çağrısı bu aralıkla sorulur, ms */
const PING = 30000;
/** Çevrim içi arkadaşı olan oyuncu çağrılıp çağrılmadığına bu aralıkla bakar, ms */
const CALL = 4000;
/** Çağrı gelince kapanabilecek pencereler: oyuncu bunlarda bir şey yazmıyor */
const CASUAL = ['friendsBox', 'boardBox', 'settingsBox', 'helpBox', 'moreBox', 'accountBox'];
const LOGIN: Record<Provider, string> = { google: 'Google', apple: 'Apple' };
/** Misafir ad yazmak isteyince */
const ONLY = 'Sadece üyeler ad verebilir.';
/** Kendiliğinden açılan pencere: önce sonuç görülsün diye bekler, sonra parmak yanlışlıkla değmesin diye kısa süre basılmaz, ms */
const LOOK = 1700;
const GUARD = 700;
/** Hatırlatma sırası gelmediyse de adsız misafire spikerin laf atma olasılığı */
const TEASE = 0.25;
/** Giriş sayfasından dönünce sürdürülecek iş: 'duello', 'meydan', 'tablo', 'arkadas' ya da 'd:KOD' */
const BACK = '9.15/donus';

/** Adını yazmamış oyuncu; numarası puanla karışmasın diye tek rakip varken adı yazılmaz */
const guest = (name: string) => /^Misafir \d{4,5}$/.test(name);
const nick = (name: string) => (guest(name) ? 'Rakip' : name);

function tag(name: string, text = '', cls = ''): HTMLElement {
  const e = document.createElement(name);
  e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

const shotsOf = (game: Game) => game.results.slice(0, MAX_SHOTS).map((r) => packShot(r.flight));

/** Lider tablosu, takma ad ve düello pencereleri */
export class OnlineUi {
  readonly boxes = ['boardBox', 'duelBox', 'nameBox', 'loginBox', 'accountBox', 'forgetBox'].map((id) => $<HTMLDialogElement>(id));
  private readonly boardBox = this.boxes[0]!;
  private readonly duelBox = this.boxes[1]!;
  private readonly nameBox = this.boxes[2]!;
  private readonly loginBox = this.boxes[3]!;
  private readonly accountBox = this.boxes[4]!;
  private readonly forgetBox = this.boxes[5]!;
  /** Giriş yapılan yer; null: misafir */
  private member: Provider | null = null;
  /** Giriş düğmesi gösterilebilir: oyuncu misafir ve en az bir giriş yolu açık */
  private canLogin = false;
  /** Giriş sayfasına gidilirse dönüşte sürdürülecek iş */
  private back = '';
  private readonly friends: FriendsUi;
  private readonly player: PlayerUi;
  /** Penceresi açılmış ve yalnızca bildirilmiş son çağrı */
  private called = '';
  private rung = '';
  /** Ekranda yanıt bekleyen çağrı */
  private calling = '';
  /** Üyelik penceresi oyuncu istemeden açıldı */
  private nudging = false;
  /** Telefondaki ad hesaba yazılmayı denedi */
  private named = false;
  /** Giriş ya da çıkış sürerken sunucunun tanıdığı oyuncu telefondakine yazılmaz */
  private moving = false;
  /** Kaçıncı oyun sonu; geç gelen sıra sonraki oyuna yazılmasın diye */
  private ended = 0;
  /** Puanı saklanan son oyunun sayısı */
  private late = -1;
  private mode: Mode = 'sonsuz';
  private period: Period = 'tum';
  /** Oynanan düello ve rakibinin adı */
  private playing: Room | null = null;
  private rival: string | null = null;
  /** Sunucudaki bütün vuruşlar ve oyuncunun daha ulaşmamış vuruşları */
  private kicks: (Shot | null)[] = [];
  private outbox: { n: number; shot: Shot | null }[] = [];
  /** Vuruş yapılınca sıradaki yoklamayı beklemeden başlatır */
  private wake: () => void = () => {};
  /** Biten oyunun sunucudaki sonucu */
  private posted: Finish | null = null;
  /** Rakip rövanş bekliyor */
  private wanted = false;
  /** Rövanş sorusunun ekranı */
  private offered = -1;
  /** Çağrılan arkadaş ve bekleme odası */
  private dialed: Invite | null = null;
  /** Düello penceresi rakip arıyor, bekliyor ya da sayıyor; çağrı araya girmez */
  private engaged = false;
  /** Arama kuyruğunda */
  private seeking = false;
  /** Ad kaydedilince oyun sonu ekranını yeniler */
  private overDone: (() => void) | null = null;
  /** Biten oyunun tablodaki sırası; bilinmiyorsa boş */
  rank?: number;
  /** Çevrim içi kişi sayısı, oyuncunun kendisi dahil */
  private people = 1;
  /** Şu an düello oynayanlar */
  private dueling = 0;
  /** Görülmemiş düello sonucu */
  private unread = 0;
  /** Takma ad kaydedilince sürdürülecek iş */
  private after: (() => void) | null = null;
  /** Geç gelen yanıt, o sırada açılmış başka ekranı bozmasın diye */
  private turn = 0;
  private busy = false;

  constructor(private readonly game: Game, private readonly online: Online, private readonly saved: Saved, private readonly hud: Hud, private readonly on: OnlineHooks) {
    for (const e of document.querySelectorAll<HTMLElement>('[data-online]')) e.hidden = !online.enabled;
    this.player = new PlayerUi(online, { open: on.open, reason });
    this.friends = new FriendsUi(online, saved, this.player, {
      open: on.open,
      askName: (then) => this.askName(then),
      member: () => !!this.member,
      canLogin: () => this.canLogin,
      login: () => this.askLogin('arkadas'),
      call: (p) => void this.call(p),
      toast: (title, text) => hud.toast(title, text),
      reason,
    });
    this.boxes.push(this.friends.box, this.player.box, this.player.blocked);
    this.press('board', () => this.openBoard());
    this.press('boardClose', () => this.boardBox.close());
    this.press('boardName', () => (this.canLogin ? this.askLogin('tablo') : this.askName(() => void this.fillBoard())));
    this.press('account', () => this.openAccount());
    this.press('me', () => this.openAccount());
    this.press('loginClose', () => this.loginBox.close());
    this.press('loginName', () => {
      this.nudging = false;
      this.loginBox.close();
      this.askName();
    });
    this.loginBox.addEventListener('close', () => {
      if (this.nudging) this.saved.nudge.no++;
      this.nudging = false;
      save(this.saved);
    });
    for (const b of $('boardModes').querySelectorAll<HTMLElement>('button'))
      b.addEventListener('click', () => {
        this.mode = b.dataset.mode as Mode;
        void this.fillBoard();
      });
    for (const b of $('boardPeriods').querySelectorAll<HTMLElement>('button'))
      b.addEventListener('click', () => {
        this.period = b.dataset.period as Period;
        void this.fillBoard();
      });
    this.press('duel', () => this.openDuels());
    this.press('dare', () => this.dare());
    this.press('duelClose', () => this.duelBox.close());
    this.duelBox.addEventListener('close', () => {
      this.turn++;
      this.engaged = false;
      this.dialed = null;
      if (this.seeking) void this.online.stopSeek().catch(() => {});
      this.seeking = false;
      // Çağrı kabul edilmeden kapandı: arkadaşı boşuna beklemesin
      if (this.calling) void this.online.decline(this.calling).catch(() => {});
      this.calling = '';
    });
    this.press('overName', () => (this.canLogin ? this.askLogin('tablo') : this.askName(() => this.overDone?.())));
    this.press('nameClose', () => this.nameBox.close());
    this.nameBox.addEventListener('close', () => (this.after = null));
    $('nameForm').addEventListener('submit', (e) => {
      e.preventDefault();
      void this.saveName();
    });
    this.press('accountMore', () => this.showSettings());
    this.press('accountClose', () => this.accountBox.close());
    this.press('forgetAsk', () => {
      $('forgetText').textContent = `${this.member ? 'Takma adın, puanların, arkadaşların ve düelloların' : 'Puanların'} silinir. Geri alınamaz.`;
      $('forgetBad').textContent = '';
      this.on.open(this.forgetBox);
      this.guard(this.forgetBox);
    });
    this.press('forgetClose', () => this.forgetBox.close());
    this.press('forget', () => void this.forget());
    for (const box of document.querySelectorAll('[data-logins]')) {
      box.append($<HTMLTemplateElement>('logins').content.cloneNode(true));
      for (const b of box.querySelectorAll<HTMLButtonElement>('button')) b.addEventListener('click', () => void this.signIn(b));
    }
    // Giriş sayfasından geri tuşuyla dönülünce düğmeler yeniden basılabilir olsun
    addEventListener('pageshow', () => this.waiting(null));
    this.press('signOut', () => void this.signOut());
    this.label();
    if (!online.enabled) return;
    // Adreste giriş kodu varsa hesabı signedIn okur
    this.moving = new URLSearchParams(location.search).has('code');
    void this.crowd();
    void this.listen();
    if (!this.moving) void this.who(5).then(() => {
        if (!this.member) return;
        void online.move().catch(() => {});
        void on.sync();
      });
  }

  /** Sayfa görünürken çevrim içi sayısını yazar, istekleri ve çağrıyı bildirir. */
  private async crowd(): Promise<void> {
    for (let fails = 0; ; ) {
      try {
        const { name } = this.saved;
        const h = await this.online.hello(this.game.phase !== 'menu' && this.game.phase !== 'over');
        await this.match(h, name);
        $('boardDuel').hidden = h.member === undefined;
        this.people = h.online;
        this.dueling = h.duels ?? 0;
        $('playNews').textContent = playNews(h.solo ?? 0);
        this.duelLine();
        $('live').textContent = `${int(h.online)} kişi çevrim içi`;
        $('live').hidden = false;
        this.friends.hello(h);
        if (h.invite) this.ring(h.invite);
        void this.settle();
        // Sayfa sunucu yanıt vermezken açıldıysa giriş düğmeleri şimdi gelir
        if (fails && !this.member && !this.canLogin) void this.who();
        fails = 0;
      } catch {
        $('live').hidden = true;
        fails++;
      }
      // Yanıt gelmedikçe seyrekleşir, kalabalık zorlanan sunucuya yüklenmez
      await sleep(delay(fails, PING, 4 * PING));
      if (document.hidden) await new Promise((r) => document.addEventListener('visibilitychange', r, { once: true }));
    }
  }

  /**
   * Sunucunun tanıdığı oyuncuyla telefondaki kaydı eşitler: ad öteki telefonda değişmiş, oturum kapanmış
   * ya da ad bu hesaba hiç yazılmamış olabilir. name: soru sorulurken telefondaki ad
   */
  private async match(h: Hello, name: string): Promise<void> {
    if (this.moving || h.member === undefined) return;
    // Bu sayfada giriş yapmıştı ya da telefondaki ilerleme bir üyenin
    const was = !!this.member || !!(name && this.saved.link.owner);
    if (h.member !== !!this.member) await this.who();
    // Yanıt gelene dek giriş çıkış olduysa ya da ad değiştirildiyse sunucununki eskidir
    if (this.moving || this.saved.name !== name) return;
    if (was && !this.member && !h.member && !h.name) {
      // Üyenin adı misafir hesabına yazılmaz: listede aynı kişi iki kez görünür
      this.saved.name = '';
      this.on.save();
      this.label();
      return this.hud.toast('Oturumun kapandı', 'Yeniden giriş yapınca kaldığın yerden sürersin');
    }
    if (!h.member && !this.member) {
      // Adı yalnızca üyeler verir; misafirin eskiden yazdığı ad telefondan da kalkar
      if (!name) return;
      this.saved.name = '';
      this.on.save();
      this.label();
      return this.hud.toast('Adın kaldırıldı', 'Sadece üyeler ad verebilir');
    }
    if (h.name && h.name !== name) {
      this.saved.name = h.name;
      this.on.save();
      this.label();
    } else if (!h.name && name && !this.named) {
      this.named = true;
      await this.online.setName(name).catch((e: unknown) => {
        if (!(e instanceof OnlineError) || !['ad_uygunsuz', 'hesap_kapali'].includes(e.code)) return;
        // Ad şikâyet üzerine kaldırılmış
        this.saved.name = '';
        this.on.save();
        this.label();
        this.hud.toast('Adın kaldırıldı', e.code === 'ad_uygunsuz' ? 'Kurallara uymuyordu, Hesap ayarlarından başka bir ad yaz' : reason(e));
      });
    }
  }

  /** Çevrim içi arkadaşı olan oyuncuya çağrı, kalabalığı sayan nabzı beklemeden ulaşır. */
  private async listen(): Promise<void> {
    for (let fails = 0; ; ) {
      await sleep(delay(fails, CALL, 4 * PING));
      await awake();
      const match = this.game.mode === 'duello' && this.game.phase !== 'menu' && this.game.phase !== 'over';
      if (!this.member || match || !(this.friends.near || this.calling || this.dialed)) continue;
      const { calling } = this;
      try {
        const i = await this.online.myCall();
        if (calling && calling === this.calling && i?.code !== calling) {
          this.calling = '';
          this.scene('Çağrı sona erdi', 'Arkadaşın beklemekten vazgeçti.', [['Yeni düello', '', () => this.openDuels()]]);
        }
        if (i) this.ring(i);
        fails = 0;
      } catch {
        fails++;
      }
    }
  }

  /** Arkadaşı çağırıyor. Oyun sürerken yalnızca haber verir; menüye dönünce hâlâ bekliyorsa penceresi açılır. */
  private ring({ code, name }: Invite): void {
    if (code === this.called) return;
    if (this.dialed?.name === name) {
      // İkisi aynı anda birbirini çağırdı: kodu küçük olanın odasında buluşurlar
      if (code > this.dialed.code) return;
      this.called = code;
      return void this.accept({ code, owner: name, mine: false });
    }
    const open = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]:not(#duelBox)')];
    const free = (this.game.phase === 'menu' || this.game.phase === 'over') && !this.engaged && open.every((d) => CASUAL.includes(d.id));
    if (free) {
      this.called = code;
      for (const d of open) d.close();
      void this.showDuel(code, true);
      this.guard(this.duelBox);
    } else if (this.rung !== code) this.hud.toast('Düello çağrısı', `${name} seni bekliyor`);
    this.rung = code;
  }

  private label(): void {
    const { name } = this.saved;
    const guest = this.canLogin ? 'Misafirsin, üye ol' : 'Misafirsin';
    $('accountName').textContent = this.member ? `${name || 'Takma adın yok'} · ${LOGIN[this.member]}` : name ? `${name} · ${guest}` : guest;
    // Arkadaşlık üyelere açıktır
    $('friends').hidden = !this.online.enabled || !this.member;
    const me = $('me');
    me.classList.toggle('in', !!this.member);
    me.textContent = this.member ? name || 'Hesabım' : this.canLogin ? 'Üye ol' : name || 'Misafir';
  }

  private press(id: string, f: () => void): void {
    $(id).addEventListener('click', f);
  }

  /** Aynı düğmeye iki kez basılınca iş bir kez yapılır. */
  private async once(button: string, f: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    $<HTMLButtonElement>(button).disabled = true;
    try {
      await f();
    } finally {
      this.busy = false;
      $<HTMLButtonElement>(button).disabled = false;
    }
  }

  /** Tablodaki ad; başka bir oyuncununkine dokununca şikâyet ve engel penceresi açılır */
  private nameOf({ name, me, tag: id }: Row | Duelist): HTMLElement {
    if (me || !id) return tag('span', name);
    const b = tag('button', name, 'who');
    b.setAttribute('aria-label', `${name} için seçenekler`);
    b.addEventListener('click', () => this.player.open({ tag: id, name }, () => void this.fillBoard()));
    return b;
  }

  private fill(list: HTMLElement, rows: Row[]): void {
    let last = 0;
    list.replaceChildren(
      ...rows.map((r, i) => {
        const li = tag('li', '', r.me ? 'me' : '');
        // İlk yüze giremeyen oyuncunun satırı arada boşluk bırakılarak gelir
        if (i && r.rank > last + 1 && i === rows.length - 1 && r.me) li.classList.add('far');
        last = r.rank;
        li.append(tag('i', String(r.rank)), this.nameOf(r), tag('b', int(r.total)));
        return li;
      }),
    );
  }

  // Lider tablosu ------------------------------------------------------------------------------------

  private openBoard(): void {
    this.on.open(this.boardBox);
    void this.fillBoard();
    // Sayı gelmezse eskisi kalır, tablo onsuz da işe yarar
    this.online.played().then((n) => ($('boardPlayed').textContent = `Toplam ${int(n)} oyun oynandı`), () => {});
  }

  private async fillBoard(): Promise<void> {
    const turn = ++this.turn;
    for (const b of $('boardModes').querySelectorAll<HTMLElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.mode === this.mode));
    for (const b of $('boardPeriods').querySelectorAll<HTMLElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.period === this.period));
    $('boardPeriods').hidden = this.mode === 'gunluk';
    $('boardName').textContent = this.canLogin ? 'Üye ol, adın tabloya girsin' : this.saved.name ? `${this.saved.name} · Adını değiştir` : 'Adını yaz, tabloya gir';
    const list = $('boardTable');
    list.replaceChildren();
    $('boardNote').textContent = 'Yükleniyor';
    try {
      const duel = this.mode === 'duello';
      const b: Omit<Board, 'rows'> & { rows: (Row | Duelist)[] } = duel ? await this.online.duelists(this.period) : await this.online.leaders(this.mode, this.period);
      if (turn !== this.turn) return;
      if (duel) this.standings(list, b.rows as Duelist[]);
      else this.fill(list, b.rows as Row[]);
      const me = list.querySelector<HTMLElement>('.me');
      // Kendi satırı ekranda görünsün
      list.scrollTop = me ? me.offsetTop - list.offsetTop - list.clientHeight / 2 : 0;
      $('boardNote').textContent = this.note(b);
    } catch (e) {
      if (turn === this.turn) $('boardNote').textContent = reason(e);
    }
  }

  /** Tablonun üstündeki söz. Yeni haftanın boş tablosu silinmiş sanılmasın diye neden boş olduğunu da söyler. */
  private note({ rows: { length: rows }, last, unnamed }: Pick<Board, 'last' | 'unnamed'> & { rows: unknown[] }): string {
    const day = this.mode === 'gunluk';
    const first = last ? ` ${day ? 'Dünün' : 'Geçen haftanın'} birincisi ${last.name}, ${int(last.total)} puan.` : '';
    const shy = unnamed ? `${int(unnamed)} kişi oynadı ama adı yok, üye olup adını yazan ilk kişi zirveye oturur.` : '';
    if (day) return `${rows ? 'Her gece yenilenir.' : shy ? `Bugünün maçını ${shy}` : 'Bugünün maçını henüz kimse oynamadı.'}${first}`;
    if (this.period === 'tum') return rows ? '' : this.mode === 'duello' ? 'Henüz biten düello yok. İlk kazanan sen ol.' : 'Tablo boş. İlk sırayı kapmak için güzel bir an.';
    if (rows) return `Her pazartesi sıfırlanır.${first}`;
    return `${shy ? `Bu hafta ${shy}` : 'Hafta yeni başladı, tablo şimdilik boş.'} Eski sonuçlar silinmedi, Tüm zamanlar'da duruyor.${first}`;
  }

  /** Düello tablosu: kim kaç maç yaptı, kaçını kazandı, kaçını kaybetti */
  private standings(list: HTMLElement, rows: Duelist[]): void {
    let last = 0;
    list.replaceChildren(
      ...rows.map((r, i) => {
        const li = tag('li', '', `duelist${r.me ? ' me' : ''}`);
        if (i && r.rank > last + 1 && i === rows.length - 1 && r.me) li.classList.add('far');
        last = r.rank;
        const tally = tag('small');
        const even = r.played - r.won - r.lost;
        for (const [n, text, cls] of [[r.played, 'düello', ''], [r.won, 'kazandı', 'won'], [r.lost, 'kaybetti', 'lost'], ...(even ? [[even, 'berabere', ''] as const] : [])] as const) {
          const x = tag('span', '', cls);
          x.append(tag('b', int(n)), ` ${text}`);
          tally.append(x);
        }
        li.append(tag('i', String(r.rank)), this.nameOf(r), tally);
        return li;
      }),
    );
  }

  // Hesap --------------------------------------------------------------------------------------------

  /** Oyuncunun giriş yapıp yapmadığını ve hangi giriş yollarının açık olduğunu öğrenir. Bağlantı yoksa oyun misafir olarak sürer. */
  private async who(tries = 1): Promise<void> {
    for (let i = 1; ; i++) {
      let known = true;
      try {
        // Üyelik telefondaki oturumdan okunur, bağlantı beklemez
        const member = await this.online.account();
        const news = member !== this.member;
        this.member = member;
        this.label();
        if (news) {
          this.news();
          this.friends.who();
        }
        // Üyeye giriş düğmesi gösterilmez, yolları da sorulmaz
        const on = member ? [] : platform.logins(await this.online.providers());
        for (const b of document.querySelectorAll<HTMLElement>('[data-provider]')) b.hidden = !on.includes(b.dataset.provider as Provider);
        this.canLogin = !member && on.length > 0;
      } catch {
        known = false;
      }
      this.label();
      $('me').hidden = false;
      if (known || i >= tries) return;
      await sleep(2500 * i);
    }
  }

  private openAccount(): void {
    if (this.canLogin) this.askLogin();
    else this.showAccount();
  }

  /** Yeni açılan pencerenin düğmeleri, üst üste gelen dokunuşla basılmasın diye kısa süre kapalıdır. */
  private guard(box: HTMLDialogElement): void {
    box.inert = true;
    setTimeout(() => (box.inert = false), GUARD);
  }

  /** Üyelik penceresi. back: dönüşte sürdürülecek iş; nudge: oyuncu istemeden, oyun sonunda açıldı */
  private askLogin(back = '', title = 'Üye ol', text = '', nudge = false): void {
    this.back = back;
    this.nudging = nudge;
    $('loginTitle').textContent = title;
    $('loginText').textContent = text;
    const { saved } = this;
    $('loginPerks').replaceChildren(...perks(levelOf(saved.xp).level, streakDays(saved.streak, today())).map((t) => tag('li', t)));
    $('loginClose').firstElementChild!.textContent = nudge ? 'Şimdi değil' : 'Misafir olarak devam et';
    $('loginOnly').textContent = ONLY;
    this.on.open(this.loginBox);
    if (nudge) this.guard(this.loginBox);
  }

  /** Oyun bitti: adsız misafire spiker de laf atsın mı */
  get tease(): boolean {
    return !this.member && this.canLogin && !this.saved.name && (due(this.saved.nudge) || Math.random() < TEASE);
  }

  /** Misafir oynadığını bilmeyene arada bir, oyun bitince üyeliği anlatır. place: "Bu hafta 3. sıradasın" */
  private async nudge(record: boolean, place = ''): Promise<void> {
    const { ended, saved } = this;
    if (this.member || !this.canLogin || !due(saved.nudge, record)) return;
    await sleep(LOOK);
    if (ended !== this.ended || this.game.phase !== 'over' || this.member || document.hidden || document.querySelector('dialog[open]')) return;
    saved.nudge = { games: 0, at: Date.now(), no: saved.nudge.no };
    save(saved);
    const total = int(this.game.total);
    if (place && !saved.name) this.askLogin('tablo', record ? 'Yeni rekor!' : `${place}!`, `${record ? `${total} puanla ${place.replace('Bu', 'bu')}. ` : ''}Misafir oynadığın için adın tabloda yok.`, true);
    else this.askLogin('', record ? 'Yeni rekor!' : 'Misafir oynuyorsun', record ? `${total} puanlık rekorun yalnızca bu telefonda duruyor.` : '', true);
  }

  /** Soyunma odasından: sırttaki ad takma addır */
  rename(): void {
    this.askName();
  }

  /** Hesap penceresi: üyede çıkış, misafirde üyelik yolları */
  private showAccount(): void {
    const { member } = this;
    $('accountTitle').textContent = member ? 'Hesabım' : 'Misafir hesabın';
    $('signedWith').textContent = member ? `${LOGIN[member]} ile giriş yaptın` : '';
    $('signedWith').hidden = !member;
    $('accountOnly').textContent = ONLY;
    $('accountOnly').hidden = !!member;
    $('accountLogin').hidden = !this.canLogin;
    $('signOut').hidden = !member;
    this.back = this.boardBox.open ? 'tablo' : this.friends.box.open ? 'arkadas' : '';
    this.on.open(this.accountBox);
  }

  /** Takma ad penceresi; ad kaydedilince then çalışır. Misafir ad veremez, ona hesabı açılır. fresh: ilk girişten hemen sonra */
  private askName(then: (() => void) | null = null, fresh = false): void {
    if (this.member || fresh) this.showSettings(then, fresh);
    else this.showAccount();
  }

  /** Hesap ayarları: takma ad, engellenenler ve hesabı silme */
  private showSettings(then: (() => void) | null = null, fresh = false): void {
    $('nameTitle').textContent = fresh ? 'Hoş geldin!' : 'Hesap ayarları';
    $('nameText').textContent = fresh ? 'Son bir şey: Rakiplerin seni hangi adla görsün?' : 'Takma adın';
    $('nameForm').hidden = !this.member && !fresh;
    $('nameClose').firstElementChild!.textContent = fresh ? 'Sonra' : 'Kapat';
    $('forgetAsk').hidden = fresh;
    $<HTMLInputElement>('nameField').value = this.saved.name;
    $('nameBad').textContent = '';
    void this.player.load();
    this.on.open(this.nameBox);
    this.after = then;
  }

  /** Basılan giriş düğmesi, sayfa açılana kadar beklediğini söyler. */
  private waiting(on: HTMLButtonElement | null): void {
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-provider]')) {
      b.disabled = !!on;
      b.lastChild!.textContent = b === on ? 'Giriş sayfası açılıyor' : `${LOGIN[b.dataset.provider as Provider]} ile devam et`;
    }
    for (const e of document.querySelectorAll('[data-login-bad]')) e.textContent = '';
  }

  private async signIn(b: HTMLButtonElement): Promise<void> {
    const provider = b.dataset.provider as Provider;
    this.waiting(b);
    try {
      if (provider === 'apple' && platform.apple) {
        const id = await platform.apple();
        this.waiting(null);
        if (!id) return;
        const { back } = this;
        for (const d of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) d.close();
        return await this.join(back, () => this.online.enterApple(id), id.name);
      }
      if (platform.caged) throw new OnlineError('tarayici');
      try {
        sessionStorage.setItem(BACK, this.back);
      } catch {
        /* kayıt kapalıysa dönüşte ana ekran açılır */
      }
      await platform.visit(await this.online.signIn(provider, platform.back));
      this.waiting(null);
    } catch (e) {
      this.waiting(null);
      for (const x of document.querySelectorAll('[data-login-bad]')) x.textContent = reason(e);
    }
  }

  /** Giriş sayfasından dönüş; code yoksa oyuncu vazgeçmiştir. Sonunda kaldığı yerden sürer. */
  async signedIn(code: string | null): Promise<void> {
    let back = '';
    try {
      back = sessionStorage.getItem(BACK) ?? '';
      sessionStorage.removeItem(BACK);
    } catch {
      /* kayıt kapalıysa ana ekranda kalır */
    }
    await this.join(back, async () => {
      if (!code) throw new OnlineError('giris_olmadi');
      await this.online.signedIn(code);
    });
  }

  /** Girişi tamamlar, hesabı ekrana getirir ve oyuncuyu kaldığı yere döndürür. first: takma ad olarak önerilecek ad */
  private async join(back: string, enter: () => Promise<void>, first = ''): Promise<void> {
    this.moving = true;
    const resume = () => {
      if (back === 'tablo') this.openBoard();
      else if (back === 'arkadas') this.friends.open('arkadas');
      else if (back) this.enter(back);
    };
    try {
      await enter();
      this.saved.name = (await this.online.myName()) ?? '';
      this.saved.duelSeen ||= new Date().toISOString();
      this.on.save();
      await Promise.all([this.who(), this.on.sync()]);
      this.news();
      if (this.saved.name) this.hud.toast('Giriş yapıldı', `Hoş geldin ${this.saved.name}, seviyen ${levelOf(this.saved.xp).level}`);
      else {
        const name = first || (await this.online.firstName());
        this.askName(null, true);
        $<HTMLInputElement>('nameField').value = name;
        // Adı yazsa da sonraya bıraksa da kaldığı yerden sürer
        this.nameBox.addEventListener('close', resume, { once: true });
        return;
      }
    } catch (e) {
      await this.who();
      this.hud.toast('Giriş yapılamadı', reason(e));
    } finally {
      this.moving = false;
    }
    resume();
  }

  private async signOut(): Promise<void> {
    await this.once('signOut', async () => {
      this.moving = true;
      // Son kazanılanlar hesaba yazılmadan telefondan silinmez
      const kept = await Promise.race([this.on.sync(), sleep(5000).then(() => false)]);
      await this.online.signOut().catch(() => {});
      if (kept) Object.assign(this.saved, freshProgress());
      this.left();
      this.moving = false;
      this.hud.toast('Çıkış yapıldı', kept ? 'Seviyen hesabında duruyor, girince geri gelir' : 'Misafir olarak oynamaya devam edebilirsin');
    });
  }

  /** Çıkıştan ya da silmeden sonra ekranlar misafire döner. */
  private left(): void {
    this.member = null;
    this.saved.name = this.saved.duelSeen = '';
    this.on.save();
    this.on.changed();
    for (const b of [this.forgetBox, this.nameBox, this.accountBox]) b.close();
    void this.who();
    this.news();
  }

  private async saveName(): Promise<void> {
    let next: (() => void) | null = null;
    await this.once('nameSave', async () => {
      try {
        this.saved.name = await this.online.setName($<HTMLInputElement>('nameField').value);
        this.on.save();
        this.label();
        this.hud.toast('Adın kaydedildi', this.saved.name);
        next = this.after;
        this.nameBox.close();
      } catch (e) {
        $('nameBad').textContent = reason(e);
      }
    });
    (next as (() => void) | null)?.();
  }

  /** Apple ile girilen hesap silinirken Apple'daki izin de geri alınır. Olmazsa false döner, hesap yine silinir. */
  private async unlink(): Promise<boolean> {
    if (!platform.apple || !(await this.online.hasApple())) return true;
    try {
      const id = await platform.apple();
      if (id) await this.online.revokeApple(id.code);
      return !!id;
    } catch {
      return false;
    }
  }

  private async forget(): Promise<void> {
    await this.once('forget', async () => {
      try {
        const clean = await this.unlink();
        await this.online.deleteAccount();
        this.saved.link = { ...NO_LINK };
        this.left();
        this.hud.toast('Hesabın silindi', clean ? 'Ad, puan ve düelloların kaldırıldı' : 'Apple iznini Ayarlar, adın, Apple ile Giriş\'ten kaldırabilirsin');
        if (this.boardBox.open) void this.fillBoard();
      } catch (e) {
        $('forgetBad').textContent = reason(e);
      }
    });
  }

  // Düello -------------------------------------------------------------------------------------------

  /** Bekleyen sonuç varsa menüdeki düğme söyler. */
  news(): void {
    this.unread = 0;
    this.duelLine();
    if (!this.member || !this.saved.duelSeen) return;
    this.online.myDuels().then((list) => {
      this.unread = list.filter((d) => this.unseen(d)).length;
      this.duelLine();
    }, () => {});
  }

  private duelLine(): void {
    $('duelNews').textContent = duelNews(!!this.member, this.unread, this.dueling);
  }

  private unseen(d: DuelEntry): boolean {
    return !!d.fresh && Date.parse(d.fresh) > Date.parse(this.saved.duelSeen);
  }
  /** Bu ana kadarki sonuçlar görüldü */
  private seen(at: string): void {
    if (this.saved.duelSeen && Date.parse(at) <= Date.parse(this.saved.duelSeen)) return;
    this.saved.duelSeen = at;
    this.on.save();
  }

  /** Düello penceresinin görünümü; düğmelerin ilki asıl iştir */
  private scene(title: string, text: string, buttons: [string, string, () => void][], close = 'Kapat'): number {
    $('duelTitle').textContent = title;
    $('duelText').textContent = text;
    $('duelSeek').hidden = $('duelVs').hidden = $('duelMine').hidden = $('duelLogin').hidden = true;
    $('duelTable').replaceChildren();
    $('duelButtons').replaceChildren(
      ...buttons.map(([label, small, run], i) => {
        const b = tag('button', '', i ? 'mode' : 'go');
        b.append(tag('b', label));
        if (small) b.append(tag('small', small));
        b.addEventListener('click', run);
        return b;
      }),
    );
    $('duelClose').firstElementChild!.textContent = close;
    $('duelClose').hidden = !close;
    this.engaged = !close || close === 'Vazgeç';
    this.dialed = null;
    if (!this.duelBox.open) this.on.open(this.duelBox);
    ($('duelButtons').querySelector('button') ?? $('duelClose')).focus({ preventScroll: true });
    this.duelBox.scrollTop = 0;
    return ++this.turn;
  }

  /** Düelloya kalınan yerden girer. back: 'duello', 'meydan' ya da 'd:KOD' */
  private enter(back: string): void {
    if (back === 'duello') this.openDuels();
    else if (back === 'meydan') void this.pick();
    else void this.showDuel(back.slice(2));
  }

  /** Misafire düello yerine girişi gösterir; dönüşte aynı pencere açılır. */
  private async door(back: string, title: string, text: string): Promise<void> {
    const turn = this.scene(title, text, []);
    if (!this.canLogin) await this.who();
    if (turn !== this.turn) return;
    if (this.member) return this.enter(back);
    this.back = back;
    if (this.canLogin) $('duelLogin').hidden = false;
    else $('duelText').textContent = trouble('');
  }

  private trouble(e: unknown): void {
    if (e instanceof OnlineError && e.code === 'uyelik_gerek') {
      // Oturum bu arada kapanmış
      this.member = null;
      this.label();
      return this.openDuels();
    }
    this.scene('Olmadı', reason(e), [['Yeniden dene', '', () => this.openDuels()]]);
  }

  /** Kime karşı oynanacağı seçilir. */
  openDuels(): void {
    if (!this.member) return void this.door('duello', 'Düello', `${RULES} Oynamak için üye ol.`);
    // Maç yeni bittiyse aynı rakip de seçenekler arasında
    const again = this.game.mode === 'duello' && this.game.phase === 'over' && this.posted && $('again').textContent !== 'Yeni rakip bul';
    const turn = this.scene('Düello', `${RULES} Kime karşı oynamak istersin?`, [
      ...(again ? [['Rövanş', `${nick(this.rival ?? 'Rakip')} ile bir daha`, () => void this.rematch()] as [string, string, () => void]] : []),
      ['Rakip bul', 'O an arayan biriyle', () => void this.seek()],
      ['Arkadaşımla', 'Çağır ya da link gönder', () => void this.pick()],
    ]);
    if (!this.saved.duelSeen) return;
    this.online.myDuels().then((all) => {
      const list = all.filter((d) => d.total !== null).slice(0, 5);
      if (turn !== this.turn || !list.length) return;
      $('duelList').replaceChildren(...list.map((d) => this.entry(d)));
      $('duelMine').hidden = false;
      const last = list.map((d) => d.fresh ?? '').sort((a, b) => (Date.parse(b) || 0) - (Date.parse(a) || 0))[0];
      if (last) this.seen(last);
      this.unread = 0;
      this.duelLine();
    }, () => {});
  }

  private entry(d: DuelEntry): HTMLElement {
    const text = !d.rival ? 'Rakip bekleniyor' : d.rival.out ? `Kazandın, ${nick(d.rival.name)} çıktı` : d.out ? `Yarıda kaldı, ${nick(d.rival.name)} kazandı` : d.rank > 1 ? `${nick(d.rival.name)} kazandı, ${int(d.rival.total)}` : d.rival.total === d.total ? `${nick(d.rival.name)} ile berabere` : `Kazandın, ${nick(d.rival.name)}: ${int(d.rival.total)}`;
    const b = tag('button', '', this.unseen(d) ? 'new' : '');
    b.append(tag('b', int(d.total!)), tag('span', text));
    b.addEventListener('click', () => void this.showDuel(d.code));
    const li = tag('li');
    li.append(b);
    return li;
  }

  /** Rakip arar; biri çıkana ya da oyuncu vazgeçene kadar sürer. */
  private async seek(): Promise<void> {
    const turn = this.scene('Rakip aranıyor', '', [['Arkadaşıma link gönder', '', () => void this.invite()]], 'Vazgeç');
    $('duelButtons').firstElementChild!.className = 'mode';
    $('duelSeek').hidden = false;
    this.seeking = true;
    try {
      for (let i = 0; turn === this.turn; i++) {
        await awake();
        if (turn !== this.turn) return;
        const others = this.people - 1;
        $('duelText').textContent = i < 12 ? (others > 0 ? `Şu an ${others} kişi daha çevrim içi.` : 'Biri çıkar çıkmaz başlarsınız.') : 'Şu an arayan başka biri yok. Bekleyebilir ya da arkadaşına link gönderebilirsin.';
        const code = await this.online.seek(i === 0);
        if (turn !== this.turn) return;
        if (code) {
          this.seeking = false;
          // Öteki o sırada çıktıysa aramaya dönülür
          if (!(await this.wait(code, turn, 8)) && turn === this.turn) void this.seek();
          return;
        }
        await sleep(1200);
      }
    } catch (e) {
      if (turn === this.turn) this.trouble(e);
    }
  }

  /** Oyun sonundan: arkadaşını düelloya çağırır */
  private dare(): void {
    if (this.member) void this.pick();
    else void this.door('meydan', 'Meydan oku', `Arkadaşına link gönder, canlı düello yapın. ${RULES} İkinizin de üye olması gerekir.`);
  }

  /** Çevrim içi arkadaşı varsa kimi çağıracağını sorar, yoksa doğrudan link hazırlar. */
  private async pick(): Promise<void> {
    const turn = this.scene('Düello hazırlanıyor', '', [], 'Vazgeç');
    const list = (await this.friends.around()).slice(0, 5);
    if (turn !== this.turn) return;
    if (!list.length) return void this.invite();
    this.scene('Kimi çağırıyorsun?', 'Çevrim içi arkadaşların', [...list.map((p): [string, string, () => void] => [p.name, '', () => void this.call(p)]), ['Başka birine link gönder', '', () => void this.invite()]]);
  }

  /** Çevrim içi arkadaşı çağırır; o kabul edince oyun başlar. */
  private async call(p: Person): Promise<void> {
    let turn = this.scene(`${p.name} çağrılıyor`, '', [], 'Vazgeç');
    try {
      const t = await this.online.createDuel();
      if (turn !== this.turn) return;
      turn = this.scene(`${p.name} çağrılıyor`, 'Çağrın çoğunlukla birkaç saniyede görünür, yarım dakikayı bulabilir. Kabul edince maç başlar.', [], 'Vazgeç');
      this.dialed = { code: t.code, name: p.name };
      $('duelSeek').hidden = false;
      // Oda önce açılır, çağrı bekleyen odaya gider
      await this.online.room(t.code);
      await this.online.callFriend(t.code, p.tag);
      if (!(await this.wait(t.code, turn, 75)) && turn === this.turn)
        this.scene(`${p.name} yanıt vermedi`, 'Belki başka bir oyunda.', [['Yeniden çağır', '', () => void this.call(p)], ['Rakip bul', '', () => void this.seek()]]);
    } catch (e) {
      if (turn === this.turn) this.trouble(e);
    }
  }

  /** Arkadaş için oda açar: link gider, ikisi de gelince oyun başlar. */
  private async invite(): Promise<void> {
    let turn = this.scene('Düello hazırlanıyor', '', [], 'Vazgeç');
    try {
      const t = await this.online.createDuel();
      if (turn !== this.turn) return;
      const link = () => this.on.share(`9.15'te sana düello teklif ediyorum! Aynı ${DUEL_SHOTS} frikiği sırayla atacağız, çok puan alan kazanır. Bekliyorum!`, this.link(t.code));
      turn = this.scene('Arkadaşını çağır', 'Linki gönder, sonra bu ekrana dön. Arkadaşın gelince maç başlar.', [['Linki gönder', '', link]], 'Vazgeç');
      $('duelSeek').hidden = false;
      await this.wait(t.code, turn, Infinity);
    } catch (e) {
      if (turn === this.turn) this.trouble(e);
    }
  }

  private link(code: string): string {
    return `${platform.home}?d=${code}`;
  }

  /** Odada rakibi bekler, gelince sayıp başlatır. limit saniyede kimse gelmezse false döner. */
  private async wait(code: string, turn: number, limit: number): Promise<boolean> {
    for (let t = 0; t < limit; t += 1.2) {
      await awake();
      if (turn !== this.turn) return false;
      const r = await this.online.room(code, this.saved.look);
      if (turn !== this.turn) return false;
      if (r.in !== null && r.rival) {
        await this.count(r);
        return true;
      }
      if (r.declined) throw new OnlineError('cagri_ret');
      await sleep(1200);
      if (turn !== this.turn) return false;
    }
    return false;
  }

  /** 3, 2, 1: iki ekran aynı anda başlar */
  private async count(r: Room): Promise<void> {
    const end = performance.now() + Math.max(0, r.in!) * 1000;
    const rival = nick(r.rival!);
    const turn = this.scene('', r.first ? 'İlk vuruş senin.' : `İlk vuruşu ${rival} yapıyor, sen izliyorsun.`, [], '');
    $('duelVs').hidden = false;
    $('duelRival').textContent = r.rival;
    this.on.meet(r, rival);
    for (let left = Infinity; (left = end - performance.now()) > 0; await sleep(60)) {
      if (turn !== this.turn) return;
      $('duelCount').textContent = String(Math.min(3, Math.ceil(left / 1000)));
    }
    if (turn === this.turn) this.start(r);
  }

  private start(r: Room): void {
    if (!this.saved.duelSeen) this.seen(new Date().toISOString());
    this.playing = r;
    this.rival = r.rival;
    this.kicks = [];
    this.outbox = [];
    this.duelBox.close();
    this.on.play(r, nick(r.rival!));
    void this.follow(r);
  }

  /** Linkle, listeden ya da çağrıyla gelinen düello; ring: arkadaşı şu an bekliyor */
  async showDuel(code: string, ring = false): Promise<void> {
    const turn = this.scene('Düello', 'Yükleniyor', []);
    try {
      const d = await this.online.viewDuel(code);
      if (turn !== this.turn) return;
      const me = d.rows.find((r) => r.me);
      const top = d.rows.find((r) => !r.me);
      if (me) {
        this.scene(top ? this.verdict(me, top) : 'Düello bitti', '', [['Yeni düello', '', () => this.openDuels()]]);
      } else if (d.left <= 0) this.scene('Düello', trouble('duello_dolu'), [['Yeni düello', '', () => this.openDuels()]]);
      else {
        const title = d.owner && !d.mine ? `${guest(d.owner) ? 'Arkadaşın' : d.owner} seni düelloya çağırdı` : 'Düello';
        if (!this.member) return void this.door(`d:${d.code}`, title, `${RULES} Oynamak için üye ol.`);
        this.scene(title, RULES, [[ring ? 'Kabul et' : 'Başla', '', () => void this.accept(d)]], ring ? 'Şimdi olmaz' : 'Kapat');
        if (ring) this.calling = d.code;
      }
      this.fill($('duelTable'), d.rows);
    } catch (e) {
      if (turn === this.turn) this.trouble(e);
    }
  }

  /** Çağrılan oyuncu odaya girer; çağıran da oradaysa maç başlar, yoksa gelmesi beklenir. */
  private async accept(d: Pick<Duel, 'code' | 'owner' | 'mine'>): Promise<void> {
    this.calling = '';
    let turn = this.scene('Düello hazırlanıyor', '', [], 'Vazgeç');
    try {
      await this.online.joinDuel(d.code);
      if (turn !== this.turn || (await this.wait(d.code, turn, 1)) || turn !== this.turn) return;
      const name = d.mine || !d.owner || guest(d.owner) ? 'Arkadaşın' : d.owner;
      turn = this.scene(`${name} bekleniyor`, 'O da oyunu açıp bu düelloya girince maç başlar. Bu ekranda kal.', d.mine ? [['Linki gönder', '', () => this.on.share('9.15\'te düello için seni bekliyorum!', this.link(d.code))]] : [], 'Vazgeç');
      $('duelSeek').hidden = false;
      await this.wait(d.code, turn, Infinity);
    } catch (e) {
      if (turn === this.turn) this.trouble(e);
    }
  }

  private async rematch(): Promise<void> {
    const turn = this.scene('Rövanş', `${nick(this.rival ?? 'Rakip')} bekleniyor`, [['Yeni rakip bul', '', () => void this.seek()]], 'Vazgeç');
    this.guard(this.duelBox);
    $('duelButtons').firstElementChild!.className = 'mode';
    $('duelSeek').hidden = false;
    try {
      const code = await this.online.rematch(this.playing!.code);
      if (turn !== this.turn) return;
      if (!(await this.wait(code, turn, 60)) && turn === this.turn) this.scene('Rövanş olmadı', `${nick(this.rival ?? 'Rakip')} gelmedi.`, [['Yeni rakip bul', '', () => void this.seek()]]);
    } catch (e) {
      if (turn === this.turn) this.trouble(e);
    }
  }

  private verdict(me: Row, top: Row): string {
    if (top.out) return 'Kazandın!';
    return me.out ? `${nick(top.name)} kazandı` : me.total > top.total ? 'Kazandın!' : me.total === top.total ? 'Berabere!' : `${nick(top.name)} kazandı`;
  }

  /** Oyuncunun düellodaki vuruşu sunucuya gider; shot null: süresi doldu */
  kicked(n: number, shot: Shot | null): void {
    this.outbox.push({ n, shot });
    this.wake();
  }

  private rest(ms: number): Promise<void> {
    return new Promise((r) => {
      this.wake = r;
      setTimeout(r, ms);
    });
  }

  /** Maçın nabzı: vuruşları iki yöne taşır, sonuç ekranında da rövanş isteğini bekler. */
  private async follow(t: Room): Promise<void> {
    const { game, hud } = this;
    const here = () => this.playing === t && game.mode === 'duello' && game.phase !== 'menu';
    /** Bağlantının koptuğu an */
    let lost = 0;
    let closing = 0;
    while (here()) {
      // Oyundan çıkıp başka uygulamaya geçen on beş saniyede dönmezse yenilir; yaptığı vuruş önce gider
      if (!this.outbox.length) await awake();
      if (!here()) return;
      let wait = 1000;
      try {
        const asked = performance.now();
        const sent = this.outbox[0];
        const l = await this.online.live(t.game, this.kicks.length, sent);
        if (!here()) return;
        lost = 0;
        this.kicks.push(...l.shots.map(kickOf));
        // Biten maç vuruş almaz
        this.outbox = l.over ? [] : this.outbox.filter((k) => k.n >= this.kicks.length);
        if (game.sync(this.kicks)) hud.toast('Maç sensiz ilerledi', 'Kaldığı yerden sürüyor');
        if (l.rival) this.rival = l.rival.name;
        const name = nick(this.rival ?? 'Rakip');
        hud.weak(!l.over && l.rival && l.rival.away > 5 ? `${name} bağlantısını kaybetti, bekleniyor` : '');
        if (l.left) game.end();
        if (l.over && game.phase === 'over' && !this.posted) {
          try {
            this.posted = await this.online.finishDuel(t.game);
          } catch (e) {
            if (++closing < 4) throw e;
            this.posted = { total: game.total };
            hud.toast('Sonuç kaydedilemedi', reason(e));
          }
          if (!here()) return;
          this.versus(l, name);
          this.seen(l.now);
        }
        if (this.posted && l.rival) {
          this.offerFriend(l.rival, asked);
          this.offerReport(l.rival);
        }
        if (this.posted) this.offerRematch(l.wants, name);
        // Sıradaki vuruş hemen gider, sunucunun almadığı aralıkla denenir. Sıra rakipteyken vuruşu bekletmeden gelsin
        wait = this.outbox.length && this.outbox[0] !== sent ? 0 : this.posted ? 2500 : l.over ? 400 : firstKicks(l.kick) === t.first ? 2000 : 700;
      } catch (e) {
        if (!here()) return;
        lost ||= performance.now();
        const dead = !(e instanceof OnlineError) || e.code !== 'baglanti';
        if (dead) console.error(e);
        if (performance.now() - lost > 2500) hud.weak('Bağlantın koptu, yeniden deneniyor');
        // Sunucu bu sürede maçı çoktan rakibe verdi
        if (dead || performance.now() - lost > 25000) {
          hud.weak('');
          game.end();
          if (game.phase === 'over' && !this.posted) $('overRank').textContent = dead ? 'Bu maç artık sürmüyor.' : 'Bağlantın koptu, maç yarıda kaldı.';
          if (dead && game.phase === 'over') return;
        }
      }
      await this.rest(wait);
    }
  }

  /** Sonuç ekranında iki oyuncunun durumu */
  private versus(l: Live, name: string): void {
    const total = this.posted!.total;
    const me: Row = { rank: 1, name: 'Sen', total, goals: 0, me: true, out: l.left === 'ben' };
    const him: Row = { rank: 1, name, total: this.posted!.foe ?? this.game.foe.total, goals: 0, me: false, out: l.left === 'o' };
    const first = him.out || (!me.out && total >= him.total);
    if (me.out || him.out || total !== him.total) (first ? him : me).rank = 2;
    $('overTag').textContent = this.verdict(me, him);
    // Bağlantı koptuysa ekrandaki son vuruş sunucuya varmamış olabilir
    $('overTotal').textContent = int(total);
    $('overRank').textContent = him.out ? `${name} oyundan çıktı.` : me.out ? 'Bağlantın koptuğu için maç yarıda kaldı.' : '';
    this.fill($('overTable'), first ? [me, him] : [him, me]);
    $('again').firstElementChild!.textContent = him.out ? 'Yeni rakip bul' : 'Rövanş';
  }

  /** Rakip rövanş beklemeye başlayınca sorar, o vazgeçince soru da kalkar. Kendisi de bekliyorsa maç zaten başlar. */
  private offerRematch(wants: boolean, name: string): void {
    if (wants === this.wanted) return;
    this.wanted = wants;
    $('again').firstElementChild!.textContent = wants ? 'Rövanşı kabul et' : 'Rövanş';
    if (!wants) {
      if (this.offered === this.turn) this.duelBox.close();
      return;
    }
    if (this.engaged) return;
    if (document.querySelector('dialog[open]:not(#duelBox)')) return this.hud.toast('Rövanş isteği', `${name} bir daha oynamak istiyor`);
    this.offered = this.scene('Rövanş isteği', `${name} bir daha oynamak istiyor.`, [['Kabul et', '', () => void this.rematch()]], 'Şimdi olmaz');
    this.guard(this.duelBox);
  }

  /** Rakiple arkadaşlık düğmesi: her yoklamada aradaki son duruma uyar. asked: durumun sorulduğu an */
  private offerFriend(r: Rival, asked: number): void {
    const b = $<HTMLButtonElement>('overFriend');
    const bond = r.tag ? this.friends.bonds.of(r.tag, r.bond, asked) : null;
    const settled = bond === 'arkadas' || bond === 'giden';
    // Zaten arkadaşıysa ya da isteği daha önce gittiyse sorulacak bir şey yok; bu ekranda olduysa sonucu yazar
    if (!r.tag || (b.hidden && settled)) return;
    b.hidden = false;
    b.disabled = settled;
    b.firstElementChild!.textContent = bond === 'arkadas' ? 'Arkadaş oldunuz' : bond === 'giden' ? 'İstek gönderildi' : bond === 'gelen' ? `${r.name} arkadaş olmak istiyor, kabul et` : `${r.name} ile arkadaş ol`;
    b.onclick = () => this.friends.ask(r.tag!, () => this.offerFriend(r, 0), b);
  }

  /** Sonuç ekranından rakip şikâyet edilebilir ya da engellenebilir */
  private offerReport({ tag: id, name }: Rival): void {
    const b = $('overReport');
    if (!id || !b.hidden) return;
    b.hidden = false;
    b.onclick = () => this.player.open({ tag: id, name }, () => (b.hidden = $('overFriend').hidden = true));
  }

  /** Oyun sonu ekranındaki ilk düğme; true dönerse iş burada görüldü */
  again(): boolean {
    if (this.game.mode !== 'duello') return false;
    const text = $('again').textContent;
    if (text === 'Yeni rakip bul') void this.seek();
    else void this.rematch();
    return true;
  }

  // Oyun ---------------------------------------------------------------------------------------------

  begin(day: string): void {
    this.turn++;
    this.ended++;
    this.posted = null;
    this.wanted = false;
    this.rank = undefined;
    if (this.online.enabled && this.game.mode !== 'duello') this.online.begin(this.game.mode, this.game.seed, day);
  }

  /** Oyuncu yarıda bitirdi: o ana kadarki puan sayılır. Günün maçı eksik atışla sayılmaz, düelloyu rakip kazanır. */
  quit(): void {
    const g = this.game;
    if (g.mode === 'duello' && this.playing) return void this.online.leaveDuel(this.playing.game).catch(() => {});
    if (this.online.enabled && g.total && (g.mode === 'sonsuz' || g.mode === 'sure')) void this.online.finish(shotsOf(g)).catch(() => {});
  }

  /** Oyun bitti: atışlar gönderilir, sıra ya da düello sonucu gelince yazılır. */
  async over(record: boolean): Promise<void> {
    const { game } = this;
    this.turn++;
    const { ended } = this;
    const duel = game.mode === 'duello';
    const line = $('overRank');
    $('again').firstElementChild!.textContent = duel ? 'Rövanş' : 'Yeniden oyna';
    $('share').firstElementChild!.textContent = duel ? 'Başka rakip' : 'Skoru paylaş';
    $('overTable').replaceChildren();
    $('overName').hidden = $('overFriend').hidden = $('overReport').hidden = true;
    this.overDone = null;
    // Düellonun sonunda rövanş ve yeni düello düğmeleri var
    $('dare').hidden = duel || !this.online.enabled;
    $('overOnline').hidden = !this.online.enabled || (!duel && (!game.results.length || !game.total));
    if (duel) {
      // Sonucu follow yazar
      line.textContent = 'Sonuç yükleniyor';
      return this.wake();
    }
    if (!this.online.enabled || !game.results.length) return;
    if (!this.member) {
      this.saved.nudge.games++;
      save(this.saved);
    }
    line.textContent = 'Sıran hesaplanıyor';
    try {
      const f = await this.online.finish(shotsOf(game));
      // Geciken yanıt, bu arada başlayan yeni oyuna yazılmaz
      if (ended === this.ended) void this.nudge(record, this.placed(f));
    } catch (e) {
      const code = e instanceof OnlineError ? e.code : '';
      if (code === 'saklandi') this.late = ended;
      void this.nudge(record);
      if (ended === this.ended) line.textContent = code === 'surum' ? trouble('surum') : code === 'saklandi' ? 'İnternet yok. Puanın saklandı, bağlanınca tabloya yazılır.' : 'Puanın sunucuya gönderilemedi, sayılmadı.';
    }
  }

  /** Sunucunun saydığı oyunun sırasını sonuç ekranına yazar. "Bu hafta 3. sıradasın" ya da boş döner. */
  private placed(f: Finish): string {
    this.rank = f.rank;
    const place = placeOf(this.game.mode, f.rank, 'sıradasın');
    const tell = () => {
      const { name } = this.saved;
      $('overRank').textContent = !place || name ? place : `${place} ama adın tabloda yok`;
      // Misafire üyelik önerilir, üyeye yalnızca eksik adı sorulur
      $('overName').hidden = !!name && !this.canLogin;
      $('overName').firstElementChild!.textContent = this.canLogin ? 'Üye ol, adın tabloya girsin' : 'Adını yaz, tabloya gir';
      $('overName').lastElementChild!.textContent = this.canLogin ? 'Ücretsiz, şifre gerekmez' : '';
    };
    this.overDone = tell;
    tell();
    return place;
  }

  /** İnternet gelince saklanan puanları gönderir; oyuncu hâlâ o oyunun sonucuna bakıyorsa sırası oraya yazılır. */
  private async settle(): Promise<void> {
    const f = await this.online.settle().catch(() => null);
    if (!f) return;
    if (this.late === this.ended && this.game.phase === 'over') this.placed(f);
    else if (this.game.phase === 'menu' || this.game.phase === 'over') this.hud.toast('Saklanan puanın tabloya yazıldı', `${int(f.total)} puan`);
  }
}
