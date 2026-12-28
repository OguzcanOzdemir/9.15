import { kitIcon } from '../actors/kit';
import { backName, BOOTS, HAIR_COLORS, HAIRS, KITS, newBetween, SKINS, type BootSkin, type Tint } from '../core/locker';
import { BALLS, levelOf } from '../core/progress';
import type { Saved } from '../core/storage';
import { trickle } from '../core/trickle';
import type { Closeup } from '../scene/world';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = (tag: string, text = '', cls = ''): HTMLElement => {
  const e = document.createElement(tag);
  e.textContent = text;
  if (cls) e.className = cls;
  return e;
};

type Tab = 'forma' | 'krampon' | 'top' | 'gorunum';
const LOOKS_AT: Record<Tab, Closeup> = { forma: 'sirt', krampon: 'ayak', top: 'top', gorunum: 'yuz' };

export interface LockerHost {
  /** Seçim değişti: sahnedeki oyuncu ve kayıt yenilenir */
  change: () => void;
  look: (at: Closeup | null, spin: number) => void;
  /** Topun resmi; hazır olunca kendiliğinden dolar */
  portrait: (ball: string) => HTMLCanvasElement;
  ao: () => CanvasImageSource;
  /** Saç modellerini getirir */
  wigs: () => Promise<void>;
  /** Takma ad penceresi; çevrimiçi kapalıysa null */
  rename: (() => void) | null;
  closed: () => void;
  toast: (title: string, text: string) => void;
}

const boot = ({ boot: b }: BootSkin): string =>
  `<svg viewBox="0 0 96 72" aria-hidden="true"><path fill="${b.sole}" d="M10 53h78c1 5-1 9-6 9H16c-5 0-7-4-6-9zM17 60h7l-1 8h-5zM31 60h7l-1 8h-5zM60 60h7l-1 8h-5zM75 60h7l-1 8h-5z"/><path fill="${b.base}" stroke="#ffffff2e" d="M12 12c7 4 17 4 25 0 5 13 15 20 28 24 14 4 22 8 23 18H10c-2-14 3-27 2-42z"/><path fill="${b.trim}" d="M14 47c12-2 21-9 25-21l7 7c-5 9-15 16-32 17z"/><path stroke="${b.lace}" stroke-width="3" stroke-linecap="round" d="m43 22 7-5M49 28l7-5M56 33l6-6"/></svg>`;

/** Soyunma odası: oyuncu sahada durur, altındaki listeden giydirilir. */
export class LockerUi {
  private tab: Tab = 'forma';
  private spin = 0;
  /** Girişte yeni olanlar pencere kapanana kadar işaretli kalır */
  private seen = 0;
  private readonly icons = new Map<string, HTMLCanvasElement>();

  constructor(private readonly saved: Saved, private readonly on: LockerHost) {
    for (const b of document.querySelectorAll<HTMLButtonElement>('#lockerTabs button')) b.addEventListener('click', () => this.show(b.dataset.tab as Tab));
    $('lockerDone').addEventListener('click', () => this.close());
    addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.active && !document.querySelector('dialog[open]')) this.close();
    });
    let from: number | null = null;
    const area = $('lockerSpin');
    area.addEventListener('pointerdown', (e) => {
      from = e.clientX;
      area.setPointerCapture(e.pointerId);
    });
    area.addEventListener('pointermove', (e) => {
      if (from === null) return;
      this.spin -= (e.clientX - from) * 0.011;
      from = e.clientX;
      $('lockerHint').hidden = true;
      this.on.look(LOOKS_AT[this.tab], this.spin);
    });
    for (const t of ['pointerup', 'pointercancel']) area.addEventListener(t, () => (from = null));
  }

  get active(): boolean {
    return !$('locker').hidden;
  }

  /** Ana ekrandaki düğmenin üstünde, son girişten beri açılanların sayısı */
  news(): void {
    const n = newBetween(this.saved.seenLevel, levelOf(this.saved.xp).level);
    $('meNews').textContent = n ? String(n) : '';
  }

  open(): void {
    this.seen = this.saved.seenLevel;
    this.saved.seenLevel = levelOf(this.saved.xp).level;
    $('menu').hidden = true;
    $('locker').hidden = false;
    $('lockerHint').hidden = false;
    this.show('forma');
  }

  close(): void {
    $('locker').hidden = true;
    this.on.look(null, 0);
    this.on.closed();
    this.news();
  }

  /** Takma ad değişince sırttaki yazı da değişir. */
  refresh(): void {
    if (this.active) this.fill();
  }

  private show(tab: Tab): void {
    this.tab = tab;
    this.spin = 0;
    for (const b of document.querySelectorAll<HTMLElement>('#lockerTabs button')) b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
    this.on.look(LOOKS_AT[tab], 0);
    this.fill();
    $('lockerItems').scrollTop = 0;
  }

  private pick(f: () => void): void {
    f();
    this.on.change();
    this.fill();
  }

  private card(x: { id: string; name: string; level: number }, picture: Element, on: boolean, pick: () => void): HTMLElement {
    const level = levelOf(this.saved.xp).level;
    const b = el('button', '', 'card') as HTMLButtonElement;
    const open = x.level <= level;
    b.append(picture, el('span', open ? x.name : `Seviye ${x.level}`));
    if (!open) {
      // Kapalı olana dokunan, ne kazanacağını ve ne kadar kaldığını görür
      b.classList.add('locked');
      b.setAttribute('aria-label', `${x.name}, ${x.level}. seviyede açılır`);
      b.addEventListener('click', () => this.on.toast(x.name, `${x.level}. seviyede açılır, sen ${level}. seviyedesin`));
      return b;
    }
    if (x.level > this.seen && x.level > 1) b.append(el('i', 'Yeni'));
    b.setAttribute('aria-pressed', String(on));
    b.addEventListener('click', () => this.pick(pick));
    return b;
  }

  /** Formanın resmi; bir kez çizilir, liste onu beklemeden açılır */
  private kitImage(id: string): Element {
    const had = this.icons.get(id);
    if (had) return had;
    const c = document.createElement('canvas');
    c.width = c.height = 144;
    this.icons.set(id, c);
    trickle(() => kitIcon(KITS.find((k) => k.id === id)!.outfit, this.on.ao(), c));
    return c;
  }

  private grid(cards: HTMLElement[]): HTMLElement {
    const g = el('div', '', 'cards');
    g.append(...cards);
    return g;
  }

  private tints(title: string, list: Tint[], now: string, pick: (id: string) => void): HTMLElement[] {
    const row = el('div', '', 'tints');
    for (const t of list) {
      const b = el('button');
      b.style.background = t.color;
      b.setAttribute('aria-label', t.name);
      b.setAttribute('aria-pressed', String(t.id === now));
      b.addEventListener('click', () => this.pick(() => pick(t.id)));
      row.append(b);
    }
    return [el('h3', title), row];
  }

  private fill(): void {
    const { look } = this.saved;
    const box = $('lockerItems');
    const top = box.scrollTop;
    if (this.tab === 'forma') box.replaceChildren(this.shirt(), this.grid(KITS.map((k) => this.card(k, this.kitImage(k.id), k.id === look.kit, () => (look.kit = k.id)))));
    else if (this.tab === 'krampon')
      box.replaceChildren(
        this.grid(
          BOOTS.map((k) => {
            const pic = el('span');
            pic.innerHTML = boot(k);
            return this.card(k, pic.firstElementChild!, k.id === look.boots, () => (look.boots = k.id));
          }),
        ),
      );
    else if (this.tab === 'top') box.replaceChildren(this.grid(BALLS.map((k) => this.card(k, this.on.portrait(k.id), k.id === this.saved.ball, () => (this.saved.ball = k.id)))));
    else {
      const hair = el('div', '', 'chips');
      for (const h of HAIRS) {
        const b = el('button', h.name);
        b.setAttribute('aria-pressed', String(h.id === look.hair));
        b.addEventListener('click', () => {
          this.pick(() => (look.hair = h.id));
          void this.on.wigs().then(() => this.on.change()).catch(() => this.on.toast('Saç yüklenemedi', 'Bağlantını kontrol edip yeniden dene'));
        });
        hair.append(b);
      }
      box.replaceChildren(
        ...this.tints('Ten rengi', SKINS, look.skin, (id) => (look.skin = id)), el('h3', 'Saç'), hair,
        ...(look.hair === 'kel' ? [] : this.tints('Saç rengi', HAIR_COLORS, look.hairColor, (id) => (look.hairColor = id))),
      );
    }
    box.scrollTop = top;
  }

  /** Sırttaki ad ve numara */
  private shirt(): HTMLElement {
    const { saved } = this;
    const row = el('div', '', 'shirt');
    if (this.on.rename) {
      const name = el('button', '', 'who');
      name.append(el('b', saved.name ? backName(saved.name) : 'Adını yaz'), el('small', saved.name ? 'Adını değiştir' : 'Formanın sırtında yazsın'));
      name.addEventListener('click', this.on.rename);
      row.append(name);
    }
    const set = el('div', '', 'number');
    const step = (d: number, text: string, label: string) => {
      const b = el('button', text);
      b.setAttribute('aria-label', label);
      b.addEventListener('click', () => this.pick(() => (saved.look.number = ((saved.look.number - 1 + d + 99) % 99) + 1)));
      return b;
    };
    set.append(step(-1, '−', 'Numarayı azalt'), el('b', String(saved.look.number)), step(1, '+', 'Numarayı artır'));
    row.append(set);
    return row;
  }
}
