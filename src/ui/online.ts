import type { Game, Mode } from '../core/game';
import { MAX_SHOTS, packShot } from '../core/judge';
import { levelOf } from '../core/progress';
import { freshProgress, NO_LINK, type Saved } from '../core/storage';
import { OnlineError, type Duel, type DuelEntry, type DuelTicket, type Finish, type Hello, type Online, type Period, type Person, type Provider, type Rival, type Room, type Row } from '../net/online';
import { FriendsUi } from './friends';
import type { Hud } from './hud';
import { int, trouble } from './text';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const reason = (e: unknown): string => {
  if (!(e instanceof OnlineError)) console.error(e);
  return trouble(e instanceof OnlineError ? e.code : '');
};

export interface OnlineHooks {
  /** Düelloyu başlatır; rival: bilinen rakibin adı, total: o ana kadarki puanı */
  play: (t: DuelTicket, rival: string | null, total: number) => void;
  open: (d: HTMLDialogElement) => void;
  save: () => void;
  /** Seviyeyi ve seçimleri hesapla eşitler; olmadıysa false */
  sync: () => Promise<boolean>;
  /** İlerleme değişti: menü ve oyuncu yenilenir */
  changed: () => void;
  share: (text: string, url: string) => void;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Çevrim içi sayısı, istekler ve düello çağrısı bu aralıkla sorulur, ms */
const PING = 10000;
const LOGIN: Record<Provider, string> = { google: 'Google', apple: 'Apple' };
/** Giriş sayfasından dönünce sürdürülecek iş: 'duello', 'tablo', 'arkadas' ya da 'd:KOD' */
const BACK = '9.15/donus';
/** Google, Instagram gibi uygulamaların içindeki tarayıcıda giriş sayfasını açmaz */
const CAGED = /Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|Snapchat|; wv\)/;

/** Adını yazmamış oyuncu; numarası puanla karışmasın diye tek rakip varken adı yazılmaz */
const guest = (name: string) => /^Misafir \d{4}$/.test(name);
const nick = (name: string) => (guest(name) ? 'Rakip' : name);

function tag(name: string, text = '', cls = ''): HTMLElement {
  const e = document.createElement(name);
  e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

/** Sunucu en çok bu kadar atışı doğrular; daha uzun oyunun başı sayılır */
const shotsOf = (game: Game) => game.results.slice(0, MAX_SHOTS).map((r) => packShot(r.flight));

/** Lider tablosu, takma ad ve düello pencereleri */
export class OnlineUi {
  readonly boxes = ['boardBox', 'duelBox', 'nameBox', 'loginBox'].map((id) => $<HTMLDialogElement>(id));
  private readonly boardBox = this.boxes[0]!;
  private readonly duelBox = this.boxes[1]!;
  private readonly nameBox = this.boxes[2]!;
  private readonly loginBox = this.boxes[3]!;
  /** Giriş yapılan yer; null: misafir */
  private member: Provider | null = null;
  /** Giriş düğmesi gösterilebilir: oyuncu misafir ve en az bir giriş yolu açık */
  private canLogin = false;
  /** Giriş sayfasına gidilirse dönüşte sürdürülecek iş */
  private back = '';
  private readonly friends: FriendsUi;
  /** Penceresi açılmış ve yalnızca bildirilmiş son çağrı */
  private called = '';
  private rung = '';
  /** Ekranda yanıt bekleyen çağrı */
  private calling = '';
  /** Kaçıncı oyun sonu; geç gelen sıra sonraki oyuna yazılmasın diye */
  private ended = 0;
  private mode: Mode = 'sonsuz';
  private period: Period = 'hafta';
  /** Oynanan düello ve rakibinin adı */
  private playing: DuelTicket | null = null;
  private rival: string | null = null;
  /** Biten oyunun sunucudaki sonucu */
  private posted: Finish | null = null;
  /** Bildirilmiş rövanş isteği */
  private asked = '';
  /** Arama kuyruğunda */
  private seeking = false;
  /** Ad kaydedilince oyun sonu ekranını yeniler */
  private overDone: (() => void) | null = null;
  /** Çevrim içi kişi sayısı, oyuncunun kendisi dahil */
  private people = 1;
  /** Takma ad kaydedilince sürdürülecek iş */
  private after: (() => void) | null = null;
  /** Geç gelen yanıt, o sırada açılmış başka ekranı bozmasın diye */
  private turn = 0;
  private busy = false;

  constructor(private readonly game: Game, private readonly online: Online, private readonly saved: Saved, private readonly hud: Hud, private readonly on: OnlineHooks) {
    for (const e of document.querySelectorAll<HTMLElement>('[data-online]')) e.hidden = !online.enabled;
    this.friends = new FriendsUi(online, saved, {
      open: on.open,
      askName: (then) => this.askName(then),
      member: () => !!this.member,
      canLogin: () => this.canLogin,
      login: () => {
        this.back = 'arkadas';
        on.open(this.loginBox);
      },
      call: (p) => void this.call(p),
      toast: (title, text) => hud.toast(title, text),
      reason,
    });
    this.boxes.push(this.friends.box);
    this.press('board', () => this.openBoard());
    this.press('boardClose', () => this.boardBox.close());
    this.press('boardName', () => this.askName(() => void this.fillBoard()));
    this.press('account', () => this.openAccount());
    this.press('me', () => this.openAccount());
    this.press('loginClose', () => this.loginBox.close());
    this.press('loginName', () => {
      this.loginBox.close();
      this.askName();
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
    this.press('duelClose', () => this.duelBox.close());
    this.duelBox.addEventListener('close', () => {
      this.turn++;
      if (this.seeking) void this.online.stopSeek().catch(() => {});
      this.seeking = false;
      // Çağrı kabul edilmeden kapandı: arkadaşı boşuna beklemesin
      if (this.calling) void this.online.decline(this.calling).catch(() => {});
      this.calling = '';
    });
    this.press('overName', () => this.askName(() => this.overDone?.()));
    this.press('nameClose', () => this.nameBox.close());
    this.nameBox.addEventListener('close', () => (this.after = null));
    $('nameForm').addEventListener('submit', (e) => {
      e.preventDefault();
      void this.saveName();
    });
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
    void this.crowd();
    // Adreste giriş kodu varsa hesabı signedIn okur
    if (!new URLSearchParams(location.search).has('code')) void this.who(5).then(() => {
        if (!this.member) return;
        void online.move().catch(() => {});
        void on.sync();
      });
  }

  /** Sayfa görünürken çevrim içi sayısını yazar, istekleri ve çağrıyı bildirir. */
  private async crowd(): Promise<void> {
    for (;;) {
      try {
        const h = await this.online.hello();
        this.people = h.online;
        $('live').textContent = `${int(h.online)} kişi çevrim içi`;
        $('live').hidden = false;
        this.friends.hello(h);
        if (h.invite) this.ring(h.invite);
      } catch {
        $('live').hidden = true;
      }
      await sleep(PING);
      if (document.hidden) await new Promise((r) => document.addEventListener('visibilitychange', r, { once: true }));
    }
  }

  /** Arkadaşı çağırıyor. Oyun sürerken yalnızca haber verir; menüye dönünce hâlâ bekliyorsa penceresi açılır. */
  private ring({ code, name }: NonNullable<Hello['invite']>): void {
    if (code === this.called) return;
    const open = document.querySelector('dialog[open]');
    const free = (this.game.phase === 'menu' || this.game.phase === 'over') && (!open || open === this.friends.box);
    if (free) {
      this.called = code;
      this.friends.box.close();
      void this.showDuel(code, true);
    } else if (this.rung !== code) this.hud.toast('Düello çağrısı', `${name} seni bekliyor`);
    this.rung = code;
  }

  private label(): void {
    const { name } = this.saved;
    $('accountName').textContent = this.member ? `${name || 'Takma adın yok'} · ${LOGIN[this.member]}` : name ? `${name} · Giriş yapmadın` : 'Giriş yapmadın';
    // Arkadaşlık üyelere açıktır
    $('friends').hidden = !this.online.enabled || !this.member;
    const me = $('me');
    me.classList.toggle('in', !!this.member);
    me.textContent = this.member ? name || 'Hesabım' : this.canLogin ? 'Giriş yap' : name || 'Misafir';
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

  private fill(list: HTMLElement, rows: Row[]): void {
    let last = 0;
    list.replaceChildren(
      ...rows.map((r, i) => {
        const li = tag('li', '', r.me ? 'me' : '');
        // İlk elliye giremeyen oyuncunun satırı arada boşluk bırakılarak gelir
        if (i && r.rank > last + 1 && i === rows.length - 1 && r.me) li.classList.add('far');
        last = r.rank;
        li.append(tag('i', String(r.rank)), tag('span', r.name), tag('b', int(r.total)));
        return li;
      }),
    );
  }

  // Lider tablosu ------------------------------------------------------------------------------------

  private openBoard(): void {
    this.on.open(this.boardBox);
    void this.fillBoard();
  }

  private async fillBoard(): Promise<void> {
    const turn = ++this.turn;
    for (const b of $('boardModes').querySelectorAll<HTMLElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.mode === this.mode));
    for (const b of $('boardPeriods').querySelectorAll<HTMLElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.period === this.period));
    $('boardPeriods').hidden = this.mode === 'gunluk';
    $('boardName').textContent = this.saved.name ? `${this.saved.name} · Adını değiştir` : 'Adını yaz, tabloya gir';
    $('boardTable').replaceChildren();
    $('boardNote').textContent = 'Yükleniyor';
    try {
      const b = await this.online.leaders(this.mode, this.period);
      if (turn !== this.turn) return;
      this.fill($('boardTable'), b.rows);
      const list = $('boardTable');
      const me = list.querySelector<HTMLElement>('.me');
      // Kendi satırı ekranda görünsün
      list.scrollTop = me ? me.offsetTop - list.offsetTop - list.clientHeight / 2 : 0;
      $('boardNote').textContent = b.rows.length ? '' : 'Tablo boş. İlk sırayı kapmak için güzel bir an.';
    } catch (e) {
      if (turn === this.turn) $('boardNote').textContent = reason(e);
    }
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
        if (news) this.news();
        const on = await this.online.providers();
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
    this.back = '';
    if (this.canLogin) this.on.open(this.loginBox);
    else this.askName();
  }

  /** Soyunma odasından: sırttaki ad takma addır */
  rename(): void {
    this.askName();
  }

  /** Takma ad ve hesap penceresi; ad kaydedilince then çalışır. fresh: ilk girişten hemen sonra */
  private askName(then: (() => void) | null = null, fresh = false): void {
    const { member } = this;
    $('nameTitle').textContent = fresh ? 'Hoş geldin!' : member ? 'Hesabım' : 'Takma adın';
    $('nameText').textContent = fresh ? 'Son bir şey: Rakiplerin seni hangi adla görsün?' : member ? 'Takma adın' : 'Öteki oyuncular seni bu adla görür ve bulur.';
    $('nameClose').firstElementChild!.textContent = fresh ? 'Sonra' : 'Kapat';
    $('signedWith').textContent = member ? `${LOGIN[member]} ile giriş yaptın` : '';
    $('signedWith').hidden = !member || fresh;
    $('signOut').hidden = !member || fresh;
    $('nameLogin').hidden = !this.canLogin;
    $('forget').hidden = fresh || (!member && !this.saved.name && !this.saved.duelSeen);
    $('forget').textContent = 'Hesabımı ve puanlarımı sil';
    $<HTMLInputElement>('nameField').value = this.saved.name;
    $('nameBad').textContent = '';
    this.back = this.boardBox.open ? 'tablo' : this.friends.box.open ? 'arkadas' : '';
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
    this.waiting(b);
    try {
      if (CAGED.test(navigator.userAgent)) throw new OnlineError('tarayici');
      try {
        sessionStorage.setItem(BACK, this.back);
      } catch {
        /* kayıt kapalıysa dönüşte ana ekran açılır */
      }
      await this.online.signIn(b.dataset.provider as Provider, location.origin + location.pathname);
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
    const resume = () => {
      if (back === 'duello') this.openDuels();
      else if (back === 'tablo') this.openBoard();
      else if (back === 'arkadas') this.friends.open('arkadas');
      else if (back.startsWith('d:')) void this.showDuel(back.slice(2));
    };
    try {
      if (!code) throw new OnlineError('giris_olmadi');
      await this.online.signedIn(code);
      this.saved.name = (await this.online.myName()) ?? '';
      this.saved.duelSeen ||= new Date().toISOString();
      this.on.save();
      await Promise.all([this.who(), this.on.sync()]);
      this.news();
      if (this.saved.name) this.hud.toast('Giriş yapıldı', `Hoş geldin ${this.saved.name}, seviyen ${levelOf(this.saved.xp).level}`);
      else {
        const first = await this.online.firstName();
        this.askName(null, true);
        $<HTMLInputElement>('nameField').value = first;
        // Adı yazsa da sonraya bıraksa da kaldığı yerden sürer
        this.nameBox.addEventListener('close', resume, { once: true });
        return;
      }
    } catch (e) {
      await this.who();
      this.hud.toast('Giriş yapılamadı', reason(e));
    }
    resume();
  }

  private async signOut(): Promise<void> {
    await this.once('signOut', async () => {
      // Son kazanılanlar hesaba yazılmadan telefondan silinmez
      const kept = await Promise.race([this.on.sync(), sleep(5000).then(() => false)]);
      await this.online.signOut().catch(() => {});
      if (kept) Object.assign(this.saved, freshProgress());
      this.left();
      this.hud.toast('Çıkış yapıldı', kept ? 'Seviyen hesabında duruyor, girince geri gelir' : 'Misafir olarak oynamaya devam edebilirsin');
    });
  }

  /** Çıkıştan ya da silmeden sonra ekranlar misafire döner. */
  private left(): void {
    this.member = null;
    this.saved.name = this.saved.duelSeen = '';
    this.on.save();
    this.on.changed();
    this.nameBox.close();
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

  private async forget(): Promise<void> {
    // Geri alınamaz: ikinci dokunuş onaydır
    const sure = 'Emin misin? Geri alınamaz, silmek için yine dokun';
    if ($('forget').textContent !== sure) {
      $('forget').textContent = sure;
      return;
    }
    await this.once('forget', async () => {
      try {
        await this.online.deleteAccount();
        this.saved.link = { ...NO_LINK };
        const f = this.after;
        this.left();
        this.hud.toast('Hesabın silindi', 'Ad, puan ve düelloların kaldırıldı');
        if (this.boardBox.open) f?.();
      } catch (e) {
        $('nameBad').textContent = reason(e);
      }
    });
  }

  // Düello -------------------------------------------------------------------------------------------

  /** Menüdeki düğmede bekleyen sonuç varsa söyler. */
  news(): void {
    const n = $('duelNews');
    n.textContent = this.member ? 'Canlı, bire bir' : 'Giriş yap, bire bir oyna';
    if (!this.member || !this.saved.duelSeen) return;
    this.online.myDuels().then((list) => {
      const c = list.filter((d) => this.unseen(d)).length;
      if (c) n.textContent = c === 1 ? 'Yeni sonuç var' : `${c} yeni sonuç var`;
    }, () => {});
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
    if (!this.duelBox.open) this.on.open(this.duelBox);
    ($('duelButtons').querySelector('button') ?? $('duelClose')).focus({ preventScroll: true });
    this.duelBox.scrollTop = 0;
    return ++this.turn;
  }

  /** Misafire düello yerine girişi gösterir; dönüşte aynı pencere açılır. */
  private async door(back: string, title: string, text: string): Promise<void> {
    const turn = this.scene(title, text, []);
    if (!this.canLogin) await this.who();
    if (turn !== this.turn) return;
    if (this.member) return back === 'duello' ? this.openDuels() : this.showDuel(back.slice(2));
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
    if (!this.member) return void this.door('duello', 'Düello', 'İki kişi aynı 5 frikiği aynı anda atar. Çok puan alan kazanır. Oynamak için giriş yap.');
    const turn = this.scene('Düello', 'İki kişi aynı 5 frikiği aynı anda atar. Çok puan alan kazanır. Kime karşı oynamak istersin?', [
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
      this.news();
    }, () => {});
  }

  private entry(d: DuelEntry): HTMLElement {
    const text = !d.rival ? 'Rakip bekleniyor' : d.rank > 1 ? `${nick(d.rival.name)} kazandı, ${int(d.rival.total)}` : d.rival.total === d.total ? `${nick(d.rival.name)} ile berabere` : `Kazandın, ${nick(d.rival.name)}: ${int(d.rival.total)}`;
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
      turn = this.scene(`${p.name} çağrılıyor`, 'Kabul edince ikiniz birden başlarsınız.', [], 'Vazgeç');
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
      const link = () => this.on.share('9.15\'te sana düello teklif ediyorum! Aynı 5 frikiği atacağız, çok puan alan kazanır.', this.link(t.code));
      turn = this.scene('Arkadaşını çağır', 'Linki gönder. Arkadaşın açınca ikiniz birden başlarsınız.', [
        ['Linki gönder', '', link],
        ['Beklemeden başla', 'O sonra oynar, puanınızı karşılaştırırız', () => {
          this.turn++;
          this.start(t, null);
        }],
      ], 'Vazgeç');
      await this.wait(t.code, turn, Infinity);
    } catch (e) {
      if (turn === this.turn) this.trouble(e);
    }
  }

  private link(code: string): string {
    return `${location.origin}${location.pathname}?d=${code}`;
  }

  /** Odada rakibi bekler, gelince sayıp başlatır. limit saniyede kimse gelmezse false döner. */
  private async wait(code: string, turn: number, limit: number): Promise<boolean> {
    for (let t = 0; t < limit; t += 1.2) {
      const r = await this.online.room(code);
      if (turn !== this.turn) return false;
      if (r.in !== null && r.in > -2 && r.rival) {
        await this.count(r);
        return true;
      }
      if (r.declined) throw new OnlineError('cagri_ret');
      if (r.ahead && limit === Infinity) {
        // Çağıran linki gönderirken sayfadan ayrılmış, arkadaşı oynamaya başlamış
        const name = r.ahead;
        this.scene(`${guest(name) ? 'Arkadaşın' : name} başladı!`, 'Aynı 5 frikik seni bekliyor.', [['Başla', '', () => this.start(r, name)]]);
        return true;
      }
      await sleep(1200);
      if (turn !== this.turn) return false;
    }
    return false;
  }

  /** 3, 2, 1: iki ekran aynı anda başlar */
  private async count(r: Room): Promise<void> {
    const end = performance.now() + Math.max(0, r.in!) * 1000;
    const turn = this.scene('', '', [], '');
    $('duelVs').hidden = false;
    $('duelRival').textContent = r.rival;
    for (let left = Infinity; (left = end - performance.now()) > 0; await sleep(60)) {
      if (turn !== this.turn) return;
      $('duelCount').textContent = String(Math.min(3, Math.ceil(left / 1000)));
    }
    if (turn === this.turn) this.start(r, r.rival);
  }

  /** live: rakip şu an oynuyor; total: önceden oynadıysa puanı */
  private start(t: DuelTicket, rival: string | null, total = 0, live = true): void {
    if (!this.saved.duelSeen) this.seen(new Date().toISOString());
    this.playing = t;
    this.rival = rival;
    this.duelBox.close();
    this.on.play(t, rival && (live || total) ? nick(rival) : null, total);
    void this.follow(t);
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
        const again: [string, string, () => void] = ['Yeni düello', '', () => this.openDuels()];
        const send: [string, string, () => void] = ['Linki gönder', '', () => this.send(d)];
        this.scene(top ? this.verdict(me, top) : 'Rakip bekleniyor', top ? '' : 'Arkadaşın linki açıp oynayınca sonuç burada görünür.', top ? [again] : [send, again]);
      } else if (d.left <= 0) this.scene('Düello', trouble('hak_bitti'), [['Yeni düello', '', () => this.openDuels()]]);
      else {
        const title = d.owner && !d.mine ? `${guest(d.owner) ? 'Arkadaşın' : d.owner} seni düelloya çağırdı` : 'Düello';
        const text = `İkiniz de aynı 5 frikiği atarsınız, çok puan alan kazanır.${top ? ` Geçmen gereken puan ${int(top.total)}.` : ''}`;
        if (!this.member) return void this.door(`d:${d.code}`, title, `${text} Oynamak için giriş yap.`);
        this.scene(title, text, [[ring ? 'Kabul et' : 'Başla', '', () => void this.accept(d)]], ring ? 'Şimdi olmaz' : 'Kapat');
        if (ring) this.calling = d.code;
      }
      this.fill($('duelTable'), d.rows);
    } catch (e) {
      if (turn === this.turn) this.trouble(e);
    }
  }

  /** Çağrılan oyuncu: çağıran hâlâ bekliyorsa birlikte, yoksa hemen başlar. */
  private async accept(d: Duel): Promise<void> {
    this.calling = '';
    const turn = this.scene('Düello hazırlanıyor', '', [], 'Vazgeç');
    try {
      const t = await this.online.joinDuel(d.code);
      if (turn !== this.turn) return;
      if (!(await this.wait(d.code, turn, 1)) && turn === this.turn) this.start(t, d.rows[0]?.name ?? d.owner, d.rows[0]?.total, false);
    } catch (e) {
      if (turn === this.turn) this.trouble(e);
    }
  }

  private async rematch(): Promise<void> {
    const turn = this.scene('Rövanş', `${nick(this.rival ?? 'Rakip')} bekleniyor`, [['Yeni rakip bul', '', () => void this.seek()]], 'Vazgeç');
    $('duelButtons').firstElementChild!.className = 'mode';
    $('duelSeek').hidden = false;
    try {
      const code = await this.online.rematch(this.playing!.code);
      if (turn !== this.turn) return;
      if (!(await this.wait(code, turn, 40)) && turn === this.turn) this.scene('Rövanş olmadı', `${nick(this.rival ?? 'Rakip')} gelmedi.`, [['Yeni rakip bul', '', () => void this.seek()]]);
    } catch (e) {
      if (turn === this.turn) this.trouble(e);
    }
  }

  private verdict(me: Row, top: Row): string {
    return me.total > top.total ? 'Kazandın!' : me.total === top.total ? 'Berabere!' : `${nick(top.name)} kazandı`;
  }

  private send(d: Duel): void {
    const me = d.rows.find((r) => r.me);
    this.on.share(`9.15'te sana meydan okuyorum! 5 frikikte ${int(me?.total ?? 0)} puan yaptım, geçebilir misin?`, this.link(d.code));
  }

  /** Düello sürerken ve sonuç ekranında rakibi izler. */
  private async follow(t: DuelTicket): Promise<void> {
    const here = () => this.playing === t && this.game.mode === 'duello' && this.game.phase !== 'menu';
    let known = false;
    while (here()) {
      try {
        const l = await this.online.live(t.game, this.game.total, this.game.results.length);
        if (!here()) return;
        const r = l.rival;
        if (r) {
          this.rival = r.name;
          const gone = !r.done && r.away > 20;
          this.hud.chase(nick(r.name), r.total, r.done ? ' · bitti' : gone ? ' · çıktı' : ` · ${r.shots}/5`, this.game);
          if (this.posted && !known) {
            this.versus(r, gone);
            if (r.done) {
              known = true;
              this.seen(l.now);
            }
          }
        }
        if (l.next && this.posted && r) {
          $('again').firstElementChild!.textContent = 'Rövanşı kabul et';
          if (this.asked !== l.next) {
            this.asked = l.next;
            this.hud.toast('Rövanş isteği', `${nick(r.name)} bir daha oynamak istiyor`);
          }
        }
      } catch {
        // Kopan bağlantı sonraki turda yeniden denenir
      }
      await sleep(this.posted ? 2500 : 1500);
    }
  }

  /** Sonuç ekranında iki oyuncunun durumu */
  private versus(r: Rival, gone: boolean): void {
    const mine = this.posted!.total;
    const me: Row = { rank: 1, name: 'Sen', total: mine, goals: 0, me: true };
    const him: Row = { rank: 1, name: nick(r.name), total: r.total, goals: 0, me: false };
    $('overTag').textContent = r.done ? this.verdict(me, him) : gone ? 'Kazandın!' : 'Sen bitirdin';
    $('overRank').textContent = r.done ? '' : gone ? `${nick(r.name)} oyundan çıktı.` : `${nick(r.name)} hâlâ atıyor, ${r.shots}/5`;
    const first = mine >= r.total || gone;
    (first ? him : me).rank = mine === r.total && !gone ? 1 : 2;
    this.fill($('overTable'), first ? [me, him] : [him, me]);
    this.offerFriend(r);
    $('again').firstElementChild!.textContent = gone ? 'Yeni rakip bul' : 'Rövanş';
  }

  /** Tanımadığı rakibi beğendiyse arkadaş olmak ister */
  private offerFriend(r: Rival): void {
    const b = $('overFriend');
    if (!b.hidden) return;
    b.hidden = !r.tag || r.bond === 'arkadas' || r.bond === 'giden';
    b.firstElementChild!.textContent = `${r.name} ile arkadaş ol`;
    b.onclick = () =>
      this.friends.ask(r.tag!, (bond) => {
        b.hidden = false;
        b.firstElementChild!.textContent = bond === 'arkadas' ? 'Arkadaş oldunuz' : 'İstek gönderildi';
        b.onclick = null;
      });
  }

  /** Oyun sonu ekranındaki ilk düğme; true dönerse iş burada görüldü */
  again(): boolean {
    if (this.game.mode !== 'duello') return false;
    const text = $('again').textContent;
    if (text === 'Linki gönder' && this.playing) this.send({ code: this.playing.code, owner: null, mine: true, left: 0, rows: [{ rank: 1, name: '', total: this.game.total, goals: 0, me: true }] });
    else if (text === 'Yeni rakip bul') void this.seek();
    else void this.rematch();
    return true;
  }

  // Oyun ---------------------------------------------------------------------------------------------

  begin(day: string): void {
    this.turn++;
    this.ended++;
    this.posted = null;
    if (this.online.enabled && this.game.mode !== 'duello') this.online.begin(this.game.mode, this.game.seed, day);
  }

  /** Oyuncu yarıda bitirdi: o ana kadarki puan sayılır. Günün maçı ve düello eksik atışla sayılmaz. */
  quit(): void {
    const g = this.game;
    if (this.online.enabled && g.total && (g.mode === 'sonsuz' || g.mode === 'sure')) void this.online.finish(shotsOf(g)).catch(() => {});
  }

  /** Oyun bitti: atışlar gönderilir, sıra ya da düello sonucu gelince yazılır. */
  async over(): Promise<void> {
    const { game } = this;
    this.turn++;
    const { ended } = this;
    const duel = game.mode === 'duello';
    const line = $('overRank');
    $('again').firstElementChild!.textContent = duel ? (this.rival ? 'Rövanş' : 'Linki gönder') : 'Yeniden oyna';
    $('share').firstElementChild!.textContent = duel ? 'Yeni düello' : 'Paylaş';
    $('overTable').replaceChildren();
    $('overName').hidden = $('overFriend').hidden = true;
    this.overDone = null;
    $('overOnline').hidden = !this.online.enabled || !game.results.length || (!duel && !game.total);
    if (!this.online.enabled || !game.results.length) return;
    line.textContent = duel ? 'Sonuç yükleniyor' : 'Sıran hesaplanıyor';
    try {
      const f = await this.online.finish(shotsOf(game));
      // Geciken yanıt, bu arada başlayan yeni oyuna yazılmaz
      if (ended !== this.ended) return;
      if (duel) {
        // Rakibin durumunu follow yazar; rakip daha başlamadıysa bu yazı kalır
        this.posted = f;
        if (line.textContent === 'Sonuç yükleniyor') line.textContent = this.rival ? `${nick(this.rival)} bekleniyor` : 'Arkadaşın linki açıp oynayınca sonucu Düello penceresinde görürsün.';
        return;
      }
      if (!f.rank) return;
      const where = game.mode === 'gunluk' ? 'Bugünün maçında' : 'Bu hafta';
      const tell = () => {
        line.textContent = this.saved.name ? `${where} ${f.rank}. sıradasın` : `${where} ${f.rank}. sıraya girdin, adın eksik`;
        $('overName').hidden = !!this.saved.name;
      };
      this.overDone = tell;
      tell();
    } catch (e) {
      if (ended === this.ended) line.textContent = e instanceof OnlineError && e.code === 'surum' ? trouble('surum') : 'Puanın sunucuya gönderilemedi, sayılmadı.';
    }
  }
}
