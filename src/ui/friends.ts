import type { Saved } from '../core/storage';
import type { Bond, Hello, Online, Person, Players } from '../net/online';
import { OnlineError } from '../net/online';
import type { PlayerUi } from './player';
import { int } from './text';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

type Tab = 'arkadas' | 'oyuncu';
/** Başlık ve altındaki oyuncular */
type Group = [string, Person[]];
/** Yeni gelen düğmeye bu kadar süre basılamaz: çift dokunuşun ikincisi az önce yapılanı geri almasın, ms */
const SETTLE = 600;

export interface FriendHooks {
  open: (d: HTMLDialogElement) => void;
  /** Takma ad sorar, kaydedilince then çalışır */
  askName: (then: () => void) => void;
  /** Giriş yapmış mı; misafir yalnızca oyuncu listesine bakar */
  member: () => boolean;
  /** Giriş penceresini açar; giriş yolu yoksa düğmesi görünmez */
  login: () => void;
  canLogin: () => boolean;
  /** Arkadaşı düelloya çağırır */
  call: (p: Person) => void;
  toast: (title: string, text: string) => void;
  reason: (e: unknown) => string;
}

/** Oyuncuların kiminle ne durumda olduğu. Sunucudan geç gelen eski liste, az önce yapılanı geri almış gibi göstermesin diye son işlem hatırlanır. */
export class Bonds {
  private readonly done = new Map<string, { bond: Bond; at: number }>();

  /** İşlem bitti; bundan önce sorulmuş listeler artık eskidir */
  set(tag: string, bond: Bond, now = performance.now()): void {
    this.done.set(tag, { bond, at: now });
  }
  /** asked: listenin sunucudan istendiği an */
  of(tag: string, bond: Bond, asked: number): Bond {
    const d = this.done.get(tag);
    return d && d.at >= asked ? d.bond : bond;
  }
  fix(list: Person[], asked: number): Person[] {
    return list.map((p) => ({ ...p, bond: this.of(p.tag, p.bond, asked) }));
  }
}

/** Arkadaşlar penceresi: arkadaşlar ve istekler, bütün oyuncular ve arama */
export class FriendsUi {
  readonly box = $<HTMLDialogElement>('friendsBox');
  readonly bonds = new Bonds();
  private tab: Tab = 'arkadas';
  /** Geç gelen yanıt başka sekmeyi bozmasın diye */
  private turn = 0;
  /** Bildirilmiş istek sayısı */
  private told = 0;
  /** Çevrim içi arkadaşı var, çağrı gelebilir */
  near = false;
  private typing = 0;
  /** Listelenmiş oyuncular ve "Daha fazla göster" ile gelmiş sayfa sayısı */
  private far: Person[] = [];
  private pages = 0;
  /** Ekrandaki satırlar */
  private rows = new Map<string, { p: Person; li: HTMLElement }>();
  /** Çizilmiş listenin içeriği: değişmeyen liste yeniden çizilip parmağın altından çekilmez */
  private drawn = '';

  constructor(private readonly online: Online, private readonly saved: Saved, private readonly sheet: PlayerUi, private readonly on: FriendHooks) {
    $('friends').addEventListener('click', () => this.open('arkadas'));
    $('live').addEventListener('click', () => this.open('oyuncu'));
    $('friendMore').addEventListener('click', () => void this.more());
    $('friendsLogin').addEventListener('click', () => this.on.login());
    $('friendsClose').addEventListener('click', () => this.box.close());
    this.box.addEventListener('close', () => this.turn++);
    for (const b of $('friendTabs').querySelectorAll<HTMLElement>('button')) b.addEventListener('click', () => this.show(b.dataset.tab as Tab));
    $('findField').addEventListener('input', () => {
      clearTimeout(this.typing);
      this.typing = window.setTimeout(() => void this.fill(), 350);
    });
    $('findForm').addEventListener('submit', (e) => {
      e.preventDefault();
      $('findField').blur();
    });
  }

  open(tab: Tab): void {
    this.on.open(this.box);
    this.dress();
    this.show(this.on.member() ? tab : 'oyuncu');
  }

  /** Pencereyi üyeye ya da misafire göre düzenler */
  private dress(): void {
    const member = this.on.member();
    $('friendsTitle').textContent = member ? 'Arkadaşlar' : 'Oyuncular';
    $('friendTabs').hidden = !member;
    $('friendsLogin').hidden = member || !this.on.canLogin();
  }

  /** Oyuncu bu sırada giriş yapmış ya da oturumu kapanmışsa açık pencere ona uyar */
  who(): void {
    if (!this.box.open) return;
    this.dress();
    this.show(this.on.member() ? this.tab : 'oyuncu');
  }

  private show(tab: Tab): void {
    this.tab = tab;
    for (const b of $('friendTabs').querySelectorAll<HTMLElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
    this.pages = 0;
    $('findForm').hidden = tab !== 'oyuncu';
    $('crowd').hidden = $('friendMore').hidden = true;
    $<HTMLInputElement>('findField').value = '';
    $('friendList').replaceChildren();
    this.drawn = '';
    $('friendNote').textContent = 'Yükleniyor';
    $('people').scrollTop = 0;
    void this.fill();
  }

  /** Sunucudan düzenli gelen haber */
  hello(h: Hello): void {
    this.near = h.near;
    $('friendNews').textContent = h.requests ? String(h.requests) : '';
    if (this.on.member() && h.requests > this.told && !this.box.open) this.on.toast('Arkadaşlık isteği', 'Arkadaşlar\'dan yanıtlayabilirsin');
    this.told = h.requests;
    if (!this.box.open || this.sheet.box.open) return;
    // Uzun listede gezinen oyuncunun altından liste çekilmesin: yalnızca durumu değişen satırlar yenilenir
    if (this.pages || this.query) void this.renew();
    else void this.fill();
  }

  private get query(): string {
    return this.tab === 'oyuncu' ? $<HTMLInputElement>('findField').value.trim() : '';
  }

  private async fill(): Promise<void> {
    const turn = ++this.turn;
    const asked = performance.now();
    const { query } = this;
    try {
      if (this.tab === 'arkadas') {
        const all = this.bonds.fix(await this.mine(), asked);
        if (turn !== this.turn) return;
        const of = (f: (p: Person) => boolean) => all.filter(f);
        this.draw([
          ['Gelen istekler', of((p) => p.bond === 'gelen')],
          ['Çevrim içi', of((p) => p.bond === 'arkadas' && p.on)],
          ['Çevrim dışı', of((p) => p.bond === 'arkadas' && !p.on)],
          ['Yanıt bekleyenler', of((p) => p.bond === 'giden')],
        ], all.some((p) => p.bond) ? '' : 'Henüz arkadaşın yok. Oyuncular bölümünden birine istek gönder.');
      } else if (query.length > 1) {
        const rows = this.bonds.fix(await this.online.find(query), asked);
        if (turn !== this.turn) return;
        this.draw([['Sonuçlar', rows]], rows.length ? '' : 'Bu adla oyuncu yok. Arkadaşın önce üye olup takma ad yazmalı.');
      } else {
        const p = await this.online.players();
        if (turn !== this.turn) return;
        this.pages = 0;
        this.far = this.bonds.fix(p.far, asked);
        this.drawAll({ ...p, near: this.bonds.fix(p.near, asked) });
      }
    } catch (e) {
      if (turn === this.turn) $('friendNote').textContent = this.on.reason(e);
    }
  }

  /** Listenin yerini bozmadan arkadaşlık durumlarını tazeler */
  private async renew(): Promise<void> {
    if (!this.on.member()) return;
    const { turn } = this;
    const asked = performance.now();
    const list = await this.online.friends().catch(() => null);
    if (turn !== this.turn || !list) return;
    const now = new Map(list.map((p) => [p.tag, p.bond]));
    for (const { p } of [...this.rows.values()]) {
      const bond = this.bonds.of(p.tag, now.get(p.tag) ?? null, asked);
      if (!p.me && bond !== p.bond) this.swap({ ...p, bond });
    }
  }

  private draw(groups: Group[], note = ''): void {
    const shown = groups.filter(([, rows]) => rows.length);
    const now = JSON.stringify([shown, note, this.on.member()]);
    $('crowd').hidden = $('friendMore').hidden = true;
    if (now === this.drawn) return;
    this.drawn = now;
    this.rows.clear();
    $('friendList').replaceChildren(
      ...shown.flatMap(([title, rows]) => {
        const head = document.createElement('li');
        head.className = 'head';
        head.textContent = title;
        return [head, ...rows.map((p) => this.row(p))];
      }),
    );
    $('friendNote').textContent = note;
  }

  /** Bütün oyuncular: üstte sayılar, altında çevrim içi olanlar ve ötekiler */
  private drawAll(p: Players): void {
    const guests = Math.max(0, p.online - p.named);
    this.draw([[`Çevrim içi${guests ? ` · ${p.near.length ? 'ayrıca ' : ''}${int(guests)} misafir` : ''}`, p.near], ['Çevrim dışı', this.far]], p.total ? '' : 'Henüz adını yazan oyuncu yok. İlk sen ol.');
    $('crowd').hidden = false;
    $('crowd').firstElementChild!.textContent = `${int(p.online)} çevrim içi${p.playing ? `, ${int(p.playing)} oyunda` : ''}`;
    $('crowd').lastElementChild!.textContent = `${int(p.total)} oyuncu`;
    $('friendMore').hidden = p.named + this.far.length >= p.total || !p.far.length;
  }

  /** Çevrim dışı oyuncuların sonraki sayfası */
  private async more(): Promise<void> {
    const turn = ++this.turn;
    const asked = performance.now();
    const b = $<HTMLButtonElement>('friendMore');
    b.disabled = true;
    try {
      const p = await this.online.players(this.far.length);
      if (turn !== this.turn) return;
      this.pages++;
      // O arada çıkan ya da giren oyuncu iki kez görünmesin
      const news = this.bonds.fix(p.far, asked).filter((x) => !this.rows.has(x.tag));
      this.far.push(...news);
      this.drawn = '';
      $('friendList').append(...news.map((x) => this.row(x)));
      b.hidden = p.far.length < 50;
    } catch (e) {
      if (turn === this.turn) $('friendNote').textContent = this.on.reason(e);
    } finally {
      b.disabled = false;
    }
  }

  /** Oyuncunun satırını yerinde yeniler; satır bu arada listeden çıktıysa bir şey yapmaz */
  private swap(p: Person): void {
    const old = this.rows.get(p.tag);
    if (!old) return;
    this.drawn = '';
    old.li.replaceWith(this.row(p));
  }

  private row(p: Person): HTMLElement {
    const li = document.createElement('li');
    this.rows.set(p.tag, { p, li });
    const born = performance.now();
    li.classList.toggle('on', p.on);
    li.classList.toggle('sent', p.bond === 'giden');
    li.classList.toggle('asks', p.bond === 'gelen');
    const who = document.createElement('span');
    const name = document.createElement('b');
    name.textContent = p.name;
    const small = document.createElement('small');
    const best = p.best ? `Rekoru ${int(p.best)}` : 'Henüz rekoru yok';
    small.textContent = p.me ? 'Sen' : p.play && p.bond !== 'gelen' && p.bond !== 'giden' ? `${p.bond === 'arkadas' ? 'Arkadaşın · ' : ''}Şu an oynuyor` : p.bond === 'gelen' ? 'Arkadaş olmak istiyor' : p.bond === 'giden' ? 'İstek gönderildi' : p.bond === 'arkadas' ? (p.guest ? 'Arkadaşın · Üye değil, düello yapamaz' : `Arkadaşın · ${best}`) : p.guest ? `Misafir · ${best}` : best;
    who.append(name, small);
    li.append(who);
    const add = (text: string, cls: string, run: () => void, label = '') => {
      const b = document.createElement('button');
      b.textContent = text;
      b.className = cls;
      if (label) b.setAttribute('aria-label', label);
      b.addEventListener('click', () => {
        if (performance.now() - born > SETTLE) run();
      });
      li.append(b);
    };
    const act = (f: () => Promise<Bond | void>) => () => void this.act(p, f);
    // Şikâyet ve engel misafire de açıktır
    const more = () => add('⋯', 'dots', () => this.options(p), `${p.name} için seçenekler`);
    if (p.me) return li;
    if (!this.on.member()) {
      more();
      return li;
    }
    if (p.bond === 'gelen') {
      add('Kabul', 'yes', act(() => this.online.answer(p.tag, true)));
      add('Reddet', '', act(() => this.online.answer(p.tag, false)));
    } else if (p.bond === 'arkadas' && p.on && !p.guest) add('Düello', 'yes', () => {
      this.box.close();
      this.on.call(p);
    });
    else if (!p.bond && !p.guest) add('Ekle', '', () => this.ask(p.tag, () => this.swap({ ...p, bond: this.bonds.of(p.tag, null, 0) }), li), `${p.name} için arkadaşlık isteği gönder`);
    more();
    return li;
  }

  /** Arkadaşlıktan çıkarma, şikâyet ve engel ayrı pencerededir */
  private options(p: Person): void {
    const drop = p.bond === 'arkadas' ? 'Arkadaşlıktan çıkar' : p.bond === 'giden' ? 'İsteği geri çek' : '';
    this.sheet.open(p, () => void this.fill(), drop ? [drop, () => this.act(p, () => this.online.unfriend(p.tag))] : null);
  }

  /** İş sürerken satırın düğmelerine yeniden basılamaz */
  private lock(li: HTMLElement | undefined, on: boolean): void {
    for (const b of li instanceof HTMLButtonElement ? [li] : li?.querySelectorAll('button') ?? []) b.disabled = on;
  }

  /** Düğmenin işini yapar, yalnızca o satırı yeniler; liste oyuncunun altından kaymaz. */
  private async act(p: Person, f: () => Promise<Bond | void>): Promise<void> {
    const li = this.rows.get(p.tag)?.li;
    this.lock(li, true);
    try {
      const bond = (await f()) ?? null;
      this.bonds.set(p.tag, bond);
      if (this.tab === 'arkadas') await this.fill();
      else this.swap({ ...p, bond });
    } catch (e) {
      this.lock(li, false);
      this.on.toast('Olmadı', this.on.reason(e));
    }
  }

  /** İstek gönderir, öteki daha önce istemişse kabul eder; oyuncunun kendi adı yoksa önce onu sorar. */
  ask(tag: string, done: (bond: Bond) => void, li?: HTMLElement): void {
    const go = async (again = true): Promise<void> => {
      this.lock(li, true);
      try {
        const bond = await this.online.ask(tag);
        this.bonds.set(tag, bond);
        if (bond === 'arkadas') this.on.toast('Arkadaş oldunuz', 'Artık birbirinizi düelloya çağırabilirsiniz');
        done(bond);
      } catch (e) {
        this.lock(li, false);
        // Ad bu telefonda var ama hesaba yazılmamış
        if (again && this.saved.name && e instanceof OnlineError && e.code === 'ad_gerek' && (await this.online.setName(this.saved.name).then(() => true, () => false))) return go(false);
        this.on.toast('İstek gönderilemedi', this.on.reason(e));
      }
    };
    if (this.saved.name) void go();
    else this.on.askName(() => void go());
  }

  private async mine(): Promise<Person[]> {
    const all = await this.online.friends();
    this.near = all.some((p) => p.bond === 'arkadas' && p.on);
    return all;
  }

  /** Şu an çevrim içi olan ve çağrılabilecek arkadaşlar */
  async around(): Promise<Person[]> {
    if (!this.on.member()) return [];
    return (await this.mine().catch(() => [])).filter((p) => p.bond === 'arkadas' && p.on && !p.guest);
  }
}
