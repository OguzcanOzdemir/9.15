import type { Online, Person, Why } from '../net/online';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

type Who = Pick<Person, 'tag' | 'name'>;
export interface PlayerHooks {
  open: (d: HTMLDialogElement) => void;
  reason: (e: unknown) => string;
}

const WHY: [Why, string][] = [['ad', 'Adı uygunsuz'], ['hile', 'Hile yapıyor'], ['davranis', 'Rahatsız ediyor']];
const SURE = 'Emin misin? Yine dokun';

/** Başka bir oyuncu için şikâyet ve engelleme penceresi; tabloda, listede ve düello sonunda aynı pencere açılır */
export class PlayerUi {
  readonly box = $<HTMLDialogElement>('playerBox');
  readonly blocked = $<HTMLDialogElement>('blockedBox');

  constructor(private readonly online: Online, private readonly on: PlayerHooks) {
    $('playerClose').addEventListener('click', () => this.box.close());
    $('blocks').addEventListener('click', () => this.on.open(this.blocked));
    $('blockedClose').addEventListener('click', () => this.blocked.close());
  }

  /** gone: oyuncu engellendi, arkadaki liste yenilenmeli. drop: arkadaşlığı bitiren düğmenin yazısı ve işi */
  open(p: Who, gone: () => void, drop: [string, () => Promise<void>] | null = null): void {
    $('playerName').textContent = p.name;
    $('playerNote').textContent = '';
    $('playerAsk').hidden = false;
    $('playerWhy').replaceChildren(
      ...WHY.map(([why, text]) => this.button(text, async () => {
        await this.online.report(p.tag, why);
        this.done('Şikâyetin alındı, bakılıp gereği yapılacak. Bu oyuncuyu görmek istemezsen engelle.', false);
      })),
    );
    $('playerActs').replaceChildren(
      ...(drop ? [this.careful(drop[0], async () => {
        await drop[1]();
        this.box.close();
      })] : []),
      this.careful('Engelle', async () => {
        await this.online.block(p.tag);
        this.done('Engellendi. Artık birbirinizi görmez, eşleşmezsiniz. Hesap ayarlarından geri alabilirsin.', true);
        gone();
      }, 'no'),
    );
    this.on.open(this.box);
  }

  /** Sonuç pencerenin içinde yazar: açık pencerenin arkasındaki bildirim görünmez. all: yapacak başka iş kalmadı */
  private done(text: string, all: boolean): void {
    $('playerNote').textContent = text;
    $('playerWhy').replaceChildren();
    if (all) $('playerAsk').hidden = true;
  }

  /** Hesap penceresindeki "Engellediklerim"; engellediği yoksa düğmesi görünmez */
  async load(): Promise<void> {
    $('blocks').hidden = true;
    const list = await this.online.blocks().catch(() => []);
    $('blocks').hidden = !list.length;
    $('blockedList').replaceChildren(...list.map((p) => this.row(p)));
  }

  private row(p: Who): HTMLElement {
    const li = document.createElement('li');
    const name = document.createElement('b');
    name.textContent = p.name;
    $('blockedNote').textContent = '';
    li.append(name, this.button('Engeli kaldır', async () => {
      await this.online.unblock(p.tag);
      li.remove();
      if ($('blockedList').children.length) return;
      this.blocked.close();
      $('blocks').hidden = true;
    }, '', 'blockedNote'));
    return li;
  }

  /** İşi olmazsa nedenini note'a yazan düğme */
  private button(text: string, run: () => Promise<void>, cls = '', note = 'playerNote'): HTMLButtonElement {
    const b = document.createElement('button');
    const label = document.createElement('b');
    label.textContent = text;
    b.className = `mode ${cls}`.trim();
    b.append(label);
    b.addEventListener('click', async () => {
      b.disabled = true;
      await run().catch((e: unknown) => ($(note).textContent = this.on.reason(e)));
      b.disabled = false;
    });
    return b;
  }

  /** Geri dönüşü zor iş iki dokunuş ister */
  private careful(text: string, run: () => Promise<void>, cls = ''): HTMLButtonElement {
    const b = this.button(text, async () => {
      const label = b.firstElementChild!;
      if (label.textContent === SURE) await run();
      else label.textContent = SURE;
    }, cls);
    return b;
  }
}
