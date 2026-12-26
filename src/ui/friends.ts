import type { Saved } from '../core/storage';
import type { Bond, Hello, Online, Person } from '../net/online';
import { int } from './text';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

type Tab = 'arkadas' | 'cevrim' | 'ara';

export interface FriendHooks {
  open: (d: HTMLDialogElement) => void;
  /** Takma ad sorar, kaydedilince then çalışır */
  askName: (then: () => void) => void;
  /** Arkadaşı düelloya çağırır */
  call: (p: Person) => void;
  toast: (title: string, text: string) => void;
  reason: (e: unknown) => string;
}

/** Arkadaşlar penceresi: arkadaşlar ve istekler, çevrim içi oyuncular, ada göre arama */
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

  constructor(private readonly online: Online, private readonly saved: Saved, private readonly on: FriendHooks) {
    $('friends').addEventListener('click', () => this.open('arkadas'));
    $('live').addEventListener('click', () => this.open('cevrim'));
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
    this.show(tab);
  }

  private show(tab: Tab): void {
    this.tab = tab;
    this.picked = '';
    for (const b of $('friendTabs').querySelectorAll<HTMLElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
    $('findForm').hidden = tab !== 'ara';
    $('friendList').replaceChildren();
    $('friendNote').textContent = '';
    if (tab === 'ara') $('findField').focus();
    void this.fill();
  }

  /** Sunucudan düzenli gelen haber */
  hello(h: Hello): void {
    $('friendNews').textContent = h.requests ? String(h.requests) : '';
    if (h.requests > this.told && !this.box.open) this.on.toast('Arkadaşlık isteği', 'Arkadaşlar\'dan yanıtlayabilirsin');
    this.told = h.requests;
    if (this.box.open && this.tab !== 'ara' && !this.picked) void this.fill();
  }

  private async fill(): Promise<void> {
    const turn = ++this.turn;
    const { tab } = this;
    const note = $('friendNote');
    const old = $('friendList').childElementCount;
    try {
      let rows: Person[] = [];
      let text = '';
      if (tab === 'arkadas') {
        // Adı olmayanın arkadaşı da olamaz; boşuna hesap açılmaz
        if (this.saved.name) rows = await this.online.friends();
        text = rows.length ? '' : 'Henüz arkadaşın yok. Çevrim içi olanlara istek gönder ya da arkadaşını adıyla ara.';
      } else if (tab === 'cevrim') {
        if (!old) note.textContent = 'Yükleniyor';
        const p = await this.online.people();
        rows = p.rows;
        text = p.others ? `${rows.length ? 've ' : ''}${int(p.others)} misafir` : '';
      } else {
        const q = $<HTMLInputElement>('findField').value.trim();
        if (q.length < 2) text = 'Arkadaşının oyundaki takma adını yaz.';
        else {
          note.textContent = 'Aranıyor';
          rows = await this.online.find(q);
          text = rows.length ? '' : 'Bu adla oyuncu yok. Arkadaşın Ayarlar\'dan takma ad yazmış olmalı.';
        }
      }
      if (turn !== this.turn) return;
      $('friendList').replaceChildren(...rows.map((p) => this.row(p)));
      note.textContent = text;
    } catch (e) {
      if (turn === this.turn) note.textContent = this.on.reason(e);
    }
  }

  private row(p: Person): HTMLElement {
    const li = document.createElement('li');
    li.className = p.on ? 'on' : '';
    const who = document.createElement('span');
    const name = document.createElement('b');
    name.textContent = p.name;
    const small = document.createElement('small');
    small.textContent = p.bond === 'gelen' ? 'İstek gönderdi' : p.me ? 'Sen' : p.best ? `Rekoru ${int(p.best)}` : p.on ? 'Çevrim içi' : 'Çevrim dışı';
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
    const act = (f: () => Promise<unknown>) => () => void this.act(f);
    if (p.me) return li;
    if (p.bond === 'gelen') {
      add('Kabul', 'yes', act(() => this.online.answer(p.tag, true)));
      add('Reddet', '', act(() => this.online.answer(p.tag, false)));
    } else if (p.bond === 'arkadas' && this.picked === p.tag) {
      add('Çıkar', 'no', act(() => this.online.unfriend(p.tag)), `${p.name} arkadaşlıktan çıksın`);
      add('Vazgeç', '', () => this.pick(''));
    } else if (p.bond === 'arkadas') {
      if (p.on) add('Düello', 'yes', () => {
        this.box.close();
        this.on.call(p);
      });
      add('⋯', 'dots', () => this.pick(p.tag), `${p.name} için seçenekler`);
    } else if (p.bond === 'giden') add('İstek gönderildi', 'sent', act(() => this.online.unfriend(p.tag)), 'İstek gönderildi, geri çekmek için dokun');
    else add('Ekle', '', () => this.ask(p.tag, () => void this.fill()), `${p.name} için arkadaşlık isteği gönder`);
    return li;
  }

  private pick(tag: string): void {
    this.picked = tag;
    void this.fill();
  }

  private async act(f: () => Promise<unknown>): Promise<void> {
    try {
      await f();
      this.picked = '';
      await this.fill();
    } catch (e) {
      $('friendNote').textContent = this.on.reason(e);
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
    if (!this.saved.name) return [];
    return (await this.online.friends().catch(() => [])).filter((p) => p.bond === 'arkadas' && p.on);
  }
}
