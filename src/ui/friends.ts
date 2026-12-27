import type { Saved } from '../core/storage';
import type { Bond, Hello, Online, Person, Players } from '../net/online';
import { int } from './text';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

type Tab = 'arkadas' | 'oyuncu';
/** Başlık ve altındaki oyuncular */
type Group = [string, Person[]];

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

/** Arkadaşlar penceresi: arkadaşlar ve istekler, bütün oyuncular ve arama */
export class FriendsUi {
  readonly box = $<HTMLDialogElement>('friendsBox');
  private tab: Tab = 'arkadas';
  /** Geç gelen yanıt başka sekmeyi bozmasın diye */
  private turn = 0;
  /** Bildirilmiş istek sayısı */
  private told = 0;
  private typing = 0;
  /** "Çıkar" düğmesi açılmış arkadaş */
  private picked = '';
  /** Listelenmiş oyuncular ve "Daha fazla göster" ile gelmiş sayfa sayısı */
  private far: Person[] = [];
  private pages = 0;

  constructor(private readonly online: Online, private readonly saved: Saved, private readonly on: FriendHooks) {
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
    const member = this.on.member();
    $('friendsTitle').textContent = member ? 'Arkadaşlar' : 'Oyuncular';
    $('friendTabs').hidden = !member;
    $('friendsLogin').hidden = member || !this.on.canLogin();
    this.on.open(this.box);
    this.show(member ? tab : 'oyuncu');
  }

  private show(tab: Tab): void {
    this.tab = tab;
    this.picked = '';
    for (const b of $('friendTabs').querySelectorAll<HTMLElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
    this.pages = 0;
    $('findForm').hidden = tab !== 'oyuncu';
    $('crowd').hidden = $('friendMore').hidden = true;
    $<HTMLInputElement>('findField').value = '';
    $('friendList').replaceChildren();
    $('friendNote').textContent = 'Yükleniyor';
    $('people').scrollTop = 0;
    void this.fill();
  }

  /** Sunucudan düzenli gelen haber */
  hello(h: Hello): void {
    $('friendNews').textContent = h.requests ? String(h.requests) : '';
    if (this.on.member() && h.requests > this.told && !this.box.open) this.on.toast('Arkadaşlık isteği', 'Arkadaşlar\'dan yanıtlayabilirsin');
    this.told = h.requests;
    // Uzun listede gezinen oyuncunun altından liste çekilmesin
    if (this.box.open && !this.picked && !this.pages && !this.query) void this.fill();
  }

  private get query(): string {
    return this.tab === 'oyuncu' ? $<HTMLInputElement>('findField').value.trim() : '';
  }

  private async fill(): Promise<void> {
    const turn = ++this.turn;
    const { query } = this;
    try {
      if (this.tab === 'arkadas') {
        // Adı olmayanın arkadaşı da olamaz; boşuna hesap açılmaz
        const all = this.saved.name ? await this.online.friends() : [];
        if (turn !== this.turn) return;
        const of = (f: (p: Person) => boolean) => all.filter(f);
        this.draw([
          ['Gelen istekler', of((p) => p.bond === 'gelen')],
          ['Çevrim içi', of((p) => p.bond === 'arkadas' && p.on)],
          ['Çevrim dışı', of((p) => p.bond === 'arkadas' && !p.on)],
          ['Yanıt bekleyenler', of((p) => p.bond === 'giden')],
        ], all.length ? '' : 'Henüz arkadaşın yok. Oyuncular bölümünden birine istek gönder.');
      } else if (query.length > 1) {
        const rows = await this.online.find(query);
        if (turn !== this.turn) return;
        this.draw([['Sonuçlar', rows]], rows.length ? '' : 'Bu adla oyuncu yok. Arkadaşın önce Ayarlar\'dan takma ad yazmalı.');
      } else {
        const p = await this.online.players();
        if (turn !== this.turn) return;
        this.pages = 0;
        this.far = p.far;
        this.drawAll(p);
      }
    } catch (e) {
      if (turn === this.turn) $('friendNote').textContent = this.on.reason(e);
    }
  }

  private draw(groups: Group[], note = ''): void {
    const shown = groups.filter(([, rows]) => rows.length);
    $('friendList').replaceChildren(
      ...shown.flatMap(([title, rows]) => {
        const head = document.createElement('li');
        head.className = 'head';
        head.textContent = title;
        return [head, ...rows.map((p) => this.row(p))];
      }),
    );
    $('friendNote').textContent = note;
    $('crowd').hidden = $('friendMore').hidden = true;
  }

  /** Bütün oyuncular: üstte sayılar, altında çevrim içi olanlar ve ötekiler */
  private drawAll(p: Players): void {
    const guests = Math.max(0, p.online - p.named);
    this.draw([[`Çevrim içi${guests ? ` · ${p.near.length ? 'ayrıca ' : ''}${int(guests)} misafir` : ''}`, p.near], ['Çevrim dışı', this.far]], p.total ? '' : 'Henüz adını yazan oyuncu yok. İlk sen ol.');
    $('crowd').hidden = false;
    $('crowd').firstElementChild!.textContent = `${int(p.online)} çevrim içi`;
    $('crowd').lastElementChild!.textContent = `${int(p.total)} oyuncu`;
    $('friendMore').hidden = p.named + this.far.length >= p.total || !p.far.length;
  }

  /** Çevrim dışı oyuncuların sonraki sayfası */
  private async more(): Promise<void> {
    const turn = ++this.turn;
    const b = $<HTMLButtonElement>('friendMore');
    b.disabled = true;
    try {
      const p = await this.online.players(this.far.length);
      if (turn !== this.turn) return;
      this.pages++;
      // O arada çıkan ya da giren oyuncu iki kez görünmesin
      const news = p.far.filter((x) => !this.far.some((y) => y.tag === x.tag));
      this.far.push(...news);
      $('friendList').append(...news.map((x) => this.row(x)));
      b.hidden = p.far.length < 50;
    } catch (e) {
      if (turn === this.turn) $('friendNote').textContent = this.on.reason(e);
    } finally {
      b.disabled = false;
    }
  }

  private row(p: Person): HTMLElement {
    const li = document.createElement('li');
    li.className = p.on ? 'on' : '';
    const who = document.createElement('span');
    const name = document.createElement('b');
    name.textContent = p.name;
    const small = document.createElement('small');
    small.textContent = p.bond === 'gelen' ? 'Arkadaş olmak istiyor' : p.me ? 'Sen' : p.best ? `Rekoru ${int(p.best)}` : 'Henüz rekoru yok';
    who.append(name, small);
    li.append(who);
    const add = (text: string, cls: string, run: () => void, label = '') => {
      const b = document.createElement('button');
      b.textContent = text;
      b.className = cls;
      if (label) b.setAttribute('aria-label', label);
      b.addEventListener('click', run);
      li.append(b);
    };
    const act = (f: () => Promise<Bond | void>) => () => void this.act(p, li, f);
    const redraw = (picked: string) => () => {
      this.picked = picked;
      li.replaceWith(this.row(p));
    };
    if (p.me || !this.on.member()) return li;
    if (p.bond === 'gelen') {
      add('Kabul', 'yes', act(() => this.online.answer(p.tag, true)));
      add('Reddet', '', act(() => this.online.answer(p.tag, false)));
    } else if (p.bond === 'arkadas' && this.picked === p.tag) {
      add('Çıkar', 'no', act(() => this.online.unfriend(p.tag)), `${p.name} arkadaşlıktan çıksın`);
      add('Vazgeç', '', redraw(''));
    } else if (p.bond === 'arkadas') {
      if (p.on) add('Düello', 'yes', () => {
        this.box.close();
        this.on.call(p);
      });
      add('⋯', 'dots', redraw(p.tag), `${p.name} için seçenekler`);
    } else if (p.bond === 'giden') add('İstek gönderildi', 'sent', act(() => this.online.unfriend(p.tag)), 'İstek gönderildi, geri çekmek için dokun');
    else add('Ekle', '', () => this.ask(p.tag, (bond) => li.replaceWith(this.row({ ...p, bond }))), `${p.name} için arkadaşlık isteği gönder`);
    return li;
  }

  /** Düğmenin işini yapar, yalnızca o satırı yeniler; liste oyuncunun altından kaymaz. */
  private async act(p: Person, li: HTMLElement, f: () => Promise<Bond | void>): Promise<void> {
    try {
      const bond = (await f()) ?? null;
      this.picked = '';
      if (this.tab === 'arkadas') await this.fill();
      else li.replaceWith(this.row({ ...p, bond }));
    } catch (e) {
      this.on.toast('Olmadı', this.on.reason(e));
    }
  }

  /** İstek gönderir; oyuncunun kendi adı yoksa önce onu sorar. */
  ask(tag: string, done: (bond: Bond) => void): void {
    const go = async () => {
      try {
        const bond = await this.online.ask(tag);
        if (bond === 'arkadas') this.on.toast('Arkadaş oldunuz', 'Artık birbirinizi düelloya çağırabilirsiniz');
        done(bond);
      } catch (e) {
        this.on.toast('İstek gönderilemedi', this.on.reason(e));
      }
    };
    if (this.saved.name) void go();
    else this.on.askName(() => void go());
  }

  /** Şu an çevrim içi olan arkadaşlar */
  async around(): Promise<Person[]> {
    if (!this.saved.name || !this.on.member()) return [];
    return (await this.online.friends().catch(() => [])).filter((p) => p.bond === 'arkadas' && p.on);
  }
}
