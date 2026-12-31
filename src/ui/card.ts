import ground from '../skor-karti.jpg';

/** Paylaşılan resimde yazanlar */
export interface Score {
  /** Takma ad; misafirde boş */
  name: string;
  mode: string;
  total: string;
  /** Sayı ve altındaki açıklama */
  stats: [number: string, label: string][];
  /** Tablodaki sıra; bilinmiyorsa boş */
  foot: string;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const TALL = '"Sofia Sans Extra Condensed Variable", "Arial Narrow", sans-serif';
const TEXT = '"Sofia Sans Variable", sans-serif';
const INK = '#f4f7fb';
const DIM = '#a9b6cc';
const VOLT = '#d8ff3e';
/** Zemindeki boş panonun yazı alanı, piksel */
const LEFT = 90;
const RIGHT = 990;

/** Skoru stat zemininin üstüne yazar. */
async function draw(s: Score): Promise<Blob> {
  const image = new Image();
  image.src = ground;
  const words = Object.values(s).flat(2).join('');
  await Promise.all([image.decode(), ...[TALL, TEXT].map((f) => document.fonts.load(`700 40px ${f}`, words))]);
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [image.width, image.height];
  const c = canvas.getContext('2d')!;
  c.drawImage(image, 0, 0);
  /** Sığmayan yazı küçülür */
  const write = (text: string, x: number, y: number, size: number, weight: number, color: string, room: number, font = TALL): number => {
    c.font = `${weight} ${size}px ${font}`;
    const wide = c.measureText(text).width;
    if (wide > room) c.font = `${weight} ${(size * room) / wide}px ${font}`;
    c.fillStyle = color;
    c.fillText(text, x, y);
    return Math.min(wide, room);
  };
  const rule = (y: number) => {
    c.fillStyle = '#ffffff1c';
    c.fillRect(LEFT, y, RIGHT - LEFT, 2);
  };
  c.textAlign = 'right';
  const mode = write(s.mode, RIGHT, 906, 36, 600, DIM, 300, TEXT);
  c.textAlign = 'left';
  write(s.name || 'Skorum', LEFT, 908, 88, 850, INK, RIGHT - LEFT - mode - 40);
  rule(940);
  // Pano, altta sıra yazmıyorsa boş kalmasın diye biraz aşağı yayılır
  const low = s.foot ? 0 : 36;
  write(s.total, LEFT - 6, 1158 + low, 280, 950, VOLT, RIGHT - LEFT);
  s.stats.forEach(([n, label], i) => {
    const x = LEFT + [0, 250, 540][i]!;
    write(n, x, 1290 + low * 1.6, 100, 850, INK, 230);
    write(label, x, 1336 + low * 1.6, 34, 500, DIM, 360, TEXT);
  });
  if (s.foot) {
    rule(1374);
    write(s.foot, LEFT, 1459, 70, 850, INK, RIGHT - LEFT);
  }
  return new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('resim çizilemedi'))), 'image/jpeg', 0.9));
}

/** Skor resmini gösterir, paylaştırır ve indirtir. */
export class ShareCard {
  private file: File | null = null;
  private words: [text: string, url: string] = ['', ''];

  /** say: resim gönderilemiyorsa yalnızca yazıyı paylaşır */
  constructor(private readonly open: (d: HTMLDialogElement) => void, private readonly say: (text: string, url: string) => void) {
    const box = $<HTMLDialogElement>('shareBox');
    $('shareSend').addEventListener('click', () => void this.send());
    $('shareClose').addEventListener('click', () => box.close());
    box.addEventListener('close', () => {
      URL.revokeObjectURL($<HTMLImageElement>('shareCard').src);
      $('shareCard').removeAttribute('src');
      this.file = null;
    });
  }

  async show(s: Score, text: string, url: string): Promise<void> {
    this.words = [text, url];
    $('shareSave').hidden = true;
    this.open($<HTMLDialogElement>('shareBox'));
    try {
      const blob = await draw(s);
      if (!$<HTMLDialogElement>('shareBox').open) return;
      this.file = new File([blob], '915-skorum.jpg', { type: blob.type });
      const link = URL.createObjectURL(blob);
      const image = $<HTMLImageElement>('shareCard');
      [image.src, image.alt] = [link, `${s.total} puan`];
      $<HTMLAnchorElement>('shareSave').href = link;
      $('shareSave').hidden = false;
    } catch (e) {
      // Zemin inmediyse yazı yine paylaşılır
      console.error(e);
    }
  }

  private async send(): Promise<void> {
    const [text, url] = this.words;
    const data = this.file && { files: [this.file], text: `${text}\n${url}` };
    if (!data || !navigator.canShare?.(data)) return this.say(text, url);
    try {
      await navigator.share(data);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') this.say(text, url);
    }
  }
}
