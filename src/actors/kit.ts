import { CanvasTexture, SRGBColorSpace, type Texture } from 'three';

export interface Kit {
  shirt: string;
  trim: string;
  shorts: string;
  socks: string;
  boots: string;
  ink: string;
  pattern?: 'sash' | 'hoops' | 'halves' | 'stripes' | 'pinstripes' | 'chevron' | 'band' | 'fade' | 'karpuz' | 'kilim' | 'cini' | 'galaksi';
  accent?: string;
  sleeve?: string;
  /** Göğüs yazısı */
  sponsor?: string;
  number: number;
  /** Sırtta numaranın üstündeki ad, büyük harfle */
  name?: string;
  gloves?: string;
  /** Formadan ayrı seçilmiş krampon */
  boot?: Boot;
}

export type Outfit = Omit<Kit, 'number' | 'name' | 'boot'>;

export interface Boot {
  base: string;
  trim: string;
  sole: string;
  lace: string;
}

const N = 1024;

/** Formayı atlas düzenine çizer: sırt sol üstte, göğüs orta üstte, kollar sağ üstte. size: dokunun kenarı, piksel */
export function paintKit(k: Kit, ao: CanvasImageSource, size = N): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.scale(size / N, size / N);
  const R = (col: string, x: number, y: number, w: number, h: number) => {
    g.fillStyle = col;
    g.fillRect(x * N, y * N, w * N, h * N);
  };
  R(k.shirt, 0, 0, 1, 0.4);
  R(k.shorts, 0, 0.4, 1, 0.32);
  const boot: Boot = k.boot ?? { base: k.boots, trim: k.trim, sole: '#14161a', lace: 'rgba(255,255,255,.85)' };
  R(boot.base, 0, 0.72, 0.34, 0.28);

  if (k.sleeve) R(k.sleeve, 0.71, 0, 0.29, 0.4);

  const panels = [0.168, 0.555];
  g.save();
  g.beginPath();
  g.rect(0, 0, 0.71 * N, 0.4 * N);
  g.clip();
  for (const cx of panels) {
    const col = k.accent ?? k.trim;
    if (k.pattern === 'sash') {
      const s = cx < 0.3 ? -1 : 1; // önden arkaya kesintisiz çapraz şerit
      g.strokeStyle = col;
      g.lineWidth = 0.052 * N;
      g.beginPath();
      g.moveTo((cx - s * 0.17) * N, 0.03 * N);
      g.lineTo((cx + s * 0.17) * N, 0.38 * N);
      g.stroke();
    } else if (k.pattern === 'hoops') for (let y = 0.075; y < 0.38; y += 0.09) R(col, cx - 0.17, y, 0.34, 0.034);
    else if (k.pattern === 'halves') R(col, cx < 0.3 ? cx - 0.17 : cx, 0, 0.17, 0.4);
    else if (k.pattern === 'stripes') for (let i = -2; i <= 2; i++) R(col, cx + i * 0.072 - 0.018, 0, 0.036, 0.4);
    else if (k.pattern === 'pinstripes') for (let i = -7; i <= 7; i++) R(col, cx + i * 0.024 - 0.002, 0, 0.004, 0.4);
    else if (k.pattern === 'chevron') {
      g.strokeStyle = col;
      g.lineWidth = 0.034 * N;
      for (const y of [0.13, 0.2]) {
        g.beginPath();
        g.moveTo((cx - 0.19) * N, y * N);
        g.lineTo(cx * N, (y + 0.09) * N);
        g.lineTo((cx + 0.19) * N, y * N);
        g.stroke();
      }
    }
    else if (k.pattern) motif(g, k.pattern, cx, k);
    // Yaka
    g.strokeStyle = k.trim;
    g.lineWidth = 0.016 * N;
    g.beginPath();
    g.ellipse(cx * N, 0.012 * N, 0.062 * N, (cx < 0.3 ? 0.02 : 0.05) * N, 0, 0, Math.PI);
    g.stroke();
  }
  R(k.trim, 0, 0.37, 0.71, 0.012);
  g.restore();

  // Numaralar
  g.fillStyle = k.ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const font = (px: number) => `800 ${px}px "Sofia Sans Extra Condensed Variable", "Arial Narrow", sans-serif`;
  const outline = !!k.pattern && !['pinstripes', 'fade', 'band'].includes(k.pattern);
  if (outline) {
    g.lineWidth = 14;
    g.strokeStyle = k.shirt;
    g.lineJoin = 'round';
  }
  const num = (x: number, y: number, px: number) => {
    g.font = font(px);
    if (outline) g.strokeText(String(k.number), x * N, y * N);
    g.fillText(String(k.number), x * N, y * N);
  };
  // Ad varsa numara biraz iner, ikisi birlikte sırtın ortasında durur
  num(0.168, k.name ? 0.222 : 0.165, k.name ? 168 : 196);
  if (k.name) backText(g, k.name, 0.168 * N, 0.126 * N, outline);
  num(0.507, 0.125, 58);
  // Göğüste arma ve yazı
  g.fillStyle = k.trim;
  g.strokeStyle = k.ink;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(0.592 * N, 0.103 * N);
  g.lineTo(0.624 * N, 0.103 * N);
  g.lineTo(0.624 * N, 0.128 * N);
  g.quadraticCurveTo(0.622 * N, 0.145 * N, 0.608 * N, 0.152 * N);
  g.quadraticCurveTo(0.594 * N, 0.145 * N, 0.592 * N, 0.128 * N);
  g.closePath();
  g.fill();
  g.stroke();
  if (k.sponsor) {
    g.fillStyle = k.ink;
    g.font = font(104);
    g.fillText(k.sponsor, 0.555 * N, 0.222 * N);
  }

  // Kısa kol ağızları ve kalecinin uzun kolu
  R(k.trim, 0.84, 0.44, 0.14, 0.26);
  R(k.sleeve ?? k.shirt, 0.84, 0.462, 0.14, 0.238);

  // Çorap: üstte iki şerit
  R(k.socks, 0.34, 0.74, 0.33, 0.26);
  R(k.trim, 0.34, 0.775, 0.33, 0.014);
  R(k.trim, 0.34, 0.8, 0.33, 0.014);

  if (k.gloves) {
    R(k.gloves, 0.68, 0.74, 0.32, 0.26);
    R(k.trim, 0.84, 0.74, 0.16, 0.26);
  }

  // Krampon: taban koyu, bağcık bölgesi ve yan çizgi
  const b = (x: number) => 0.02 + x * 0.28;
  const by = (y: number) => 0.72 + y * 0.27;
  g.fillStyle = boot.sole;
  g.fillRect(b(0.22) * N, by(0) * N, 0.24 * N, 0.075 * N);
  g.strokeStyle = boot.lace;
  g.lineWidth = 3;
  for (let i = 0; i < 6; i++) {
    g.beginPath();
    g.moveTo(b(0.42) * N, by(0.52 + i * 0.045) * N);
    g.lineTo(b(0.58) * N, by(0.54 + i * 0.045) * N);
    g.stroke();
  }
  g.fillStyle = boot.trim;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(b(0.5 + s * 0.2) * N, by(0.62) * N);
    g.lineTo(b(0.5 + s * 0.44) * N, by(0.34) * N);
    g.lineTo(b(0.5 + s * 0.4) * N, by(0.33) * N);
    g.closePath();
    g.fill();
  }

  // Kumaş dokusu: çok ince gürültü, sonra gölgeleme haritası
  g.globalAlpha = 0.02;
  for (let y = 0; y < N; y += 3) {
    g.fillStyle = y % 6 ? '#000' : '#fff';
    g.fillRect(0, y, N, 1);
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'multiply';
  g.drawImage(ao, 0, 0, N, 0.72 * N, 0, 0, N, 0.72 * N);
  g.globalCompositeOperation = 'source-over';

  const t = new CanvasTexture(c);
  t.flipY = false;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Forma yazıtipi */
export const KIT_FONT = '"Sofia Sans Extra Condensed Variable"';
const NAME_W = 0.155 * N;

/** Sırttaki ad: omuz çizgisine paralel hafif yay, uzun adlar daralıp küçülür */
function backText(g: CanvasRenderingContext2D, text: string, x: number, y: number, outline: boolean): void {
  const gap = 3;
  let px = 62;
  const chars = [...text];
  const wide = () => {
    g.font = `900 ${px}px ${KIT_FONT}, "Arial Narrow", sans-serif`;
    return chars.reduce((w, c) => w + g.measureText(c).width + gap, -gap);
  };
  let w = wide();
  if (w > NAME_W) {
    px = Math.max(40, (px * NAME_W) / w);
    w = wide();
  }
  // Küçülmek yetmezse harfler yandan sıkışır, taşma olmaz
  const squeeze = Math.min(1, NAME_W / w);
  const R = 2400;
  let at = -(w * squeeze) / 2;
  // Kontur, desenli kumaşta zemin renginde; düz kumaşta harfi kalınlaştırır
  g.lineJoin = 'round';
  g.lineWidth = outline ? 9 : 2.5;
  if (!outline) g.strokeStyle = g.fillStyle;
  for (const c of chars) {
    const cw = g.measureText(c).width * squeeze;
    const a = (at + cw / 2) / R;
    g.save();
    g.translate(x + Math.sin(a) * R, y + (1 - Math.cos(a)) * R);
    g.rotate(a);
    g.scale(squeeze, 1);
    g.strokeText(c, 0, 0);
    g.fillText(c, 0, 0);
    g.restore();
    at += cw + gap * squeeze;
  }
}

/** Açılan formaların desenleri. cx: panelin ortası */
function motif(g: CanvasRenderingContext2D, kind: NonNullable<Kit['pattern']>, cx: number, k: Kit): void {
  const col = k.accent ?? k.trim;
  const x0 = (cx - 0.19) * N;
  const w = 0.38 * N;
  const h = 0.4 * N;
  g.save();
  g.beginPath();
  g.rect(x0, 0, w, h);
  g.clip();
  if (kind === 'band') {
    // Göğüste geniş, altında ince şerit; sırtta numara okunsun diye aşağıda
    const y = cx < 0.3 ? 0.31 : 0.2;
    g.fillStyle = col;
    g.fillRect(x0, y * N, w, 0.05 * N);
    g.fillRect(x0, (y + 0.06) * N, w, 0.008 * N);
  } else if (kind === 'fade' || kind === 'galaksi') {
    const f = g.createLinearGradient(0, 0.06 * N, 0, 0.36 * N);
    f.addColorStop(0, k.shirt);
    f.addColorStop(1, col);
    g.fillStyle = f;
    g.fillRect(x0, 0, w, h);
    if (kind === 'galaksi')
      for (let i = 0; i < 110; i++) {
        // Sabit serpiştirme: her çizimde aynı yıldızlar
        const x = x0 + ((i * 0.61803) % 1) * w;
        const y = ((i * 0.75487) % 1) * h;
        g.fillStyle = i % 6 ? '#ffffffb0' : k.trim;
        g.beginPath();
        g.arc(x, y, i % 6 ? 1.3 + (i % 3) * 0.7 : 3.6, 0, Math.PI * 2);
        g.fill();
      }
  } else if (kind === 'karpuz') {
    g.strokeStyle = col;
    for (let i = -3; i <= 3; i++) {
      g.lineWidth = 17;
      g.beginPath();
      for (let y = -10; y <= h; y += 12) g.lineTo(cx * N + i * 56 + Math.sin(y * 0.055 + i) * 7 + Math.sin(y * 0.13) * 4, y);
      g.stroke();
    }
  } else if (kind === 'kilim') {
    // Eli belinde, baklava ve zikzaktan bir kuşak; sırtta ve göğüste numaranın altında
    const y = 0.287 * N;
    const s = 40;
    g.fillStyle = col;
    g.fillRect(x0, y, w, 74);
    g.fillStyle = k.trim;
    g.fillRect(x0, y - 9, w, 5);
    g.fillRect(x0, y + 78, w, 5);
    for (let x = cx * N - s * 5; x < cx * N + s * 6; x += s) {
      const rhomb = (r: number, c: string) => {
        g.fillStyle = c;
        g.beginPath();
        g.moveTo(x, y + 37 - r * 1.6);
        g.lineTo(x + r, y + 37);
        g.lineTo(x, y + 37 + r * 1.6);
        g.lineTo(x - r, y + 37);
        g.fill();
      };
      rhomb(19, k.trim);
      rhomb(13, k.shirt);
      rhomb(6, k.ink);
    }
    g.strokeStyle = k.trim;
    g.lineWidth = 5;
    g.beginPath();
    for (let i = -10; i <= 10; i++) g.lineTo(cx * N + i * 20, y - 17 - (i & 1 ? 14 : 0));
    g.stroke();
  } else if (kind === 'cini') {
    // Soluk lale ve yıldız çinileri; numara ve ad okunur kalır
    const s = 64;
    g.globalAlpha = 0.5;
    for (let i = -3; i <= 3; i++)
      for (let j = 0; j < 7; j++) {
        const x = cx * N + i * s;
        const y = j * s + 24;
        for (let a = 0; a < 8; a++) {
          g.save();
          g.translate(x, y);
          g.rotate((a * Math.PI) / 4);
          g.fillStyle = a % 2 ? col : k.trim;
          g.beginPath();
          g.ellipse(0, -15, a % 2 ? 4 : 5.5, a % 2 ? 9 : 13, 0, 0, Math.PI * 2);
          g.fill();
          g.restore();
        }
        g.fillStyle = '#d8402f';
        g.beginPath();
        g.arc(x, y, 4.5, 0, Math.PI * 2);
        g.arc(x + s / 2, y + s / 2, 4, 0, Math.PI * 2);
        g.fill();
      }
  }
  g.restore();
}

/** Listede gösterilen küçük forma: dokunun ön yüzünden kesilir */
export function kitIcon(o: Outfit, ao: CanvasImageSource): string {
  const src = paintKit({ ...o, number: 10 }, ao, 512);
  const from = src.image as HTMLCanvasElement;
  const c = document.createElement('canvas');
  c.width = c.height = 144;
  const g = c.getContext('2d')!;
  g.scale(1.5, 1.5);
  const sleeve = (s: number) => {
    g.beginPath();
    g.moveTo(48 + s * 20, 12);
    g.lineTo(48 + s * 44, 34);
    g.lineTo(48 + s * 33, 47);
    g.lineTo(48 + s * 20, 36);
    g.closePath();
    g.fillStyle = o.sleeve ?? o.shirt;
    g.fill();
    g.strokeStyle = o.trim;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(48 + s * 42.500, 34);
    g.lineTo(48 + s * 33, 45);
    g.stroke();
  };
  sleeve(-1);
  sleeve(1);
  g.beginPath();
  g.moveTo(37, 9);
  g.quadraticCurveTo(48, 18, 59, 9);
  g.lineTo(70, 13);
  g.lineTo(70, 88);
  g.lineTo(26, 88);
  g.lineTo(26, 13);
  g.closePath();
  g.save();
  g.clip();
  g.drawImage(from, 0.4 * 512, 0.012 * 512, 0.31 * 512, 0.37 * 512, 24, 9, 48, 80);
  g.restore();
  src.dispose();
  return c.toDataURL();
}

/** Kumaş kıvrımları için normal haritası (üretilmiş) */
export function foldNormals(): Texture {
  const n = 256;
  const h = new Float32Array(n * n);
  const wave = (x: number, y: number) => {
    // İki yönde uzayan yumuşak kıvrımlar
    const a = Math.sin(x * 9 + Math.sin(y * 7 + 1.3) * 1.8 + y * 5);
    const b = Math.sin(x * 15 - y * 11 + Math.sin(x * 6 + y * 3) * 2.1);
    const m = 0.5 + 0.5 * Math.sin(x * 4 + 2 * Math.sin(y * 5));
    return a * a * a * 0.7 * m + b * b * b * 0.45 * (1 - m);
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) h[y * n + x] = wave((x / n) * Math.PI * 2, (y / n) * Math.PI * 2);
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!;
  const img = g.createImageData(n, n);
  const at = (x: number, y: number) => h[((y + n) % n) * n + ((x + n) % n)]!;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 2.2;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 2.2;
      const l = Math.hypot(dx, dy, 1);
      const o = (y * n + x) * 4;
      img.data[o] = 128 - (dx / l) * 127;
      img.data[o + 1] = 128 + (dy / l) * 127;
      img.data[o + 2] = 128 + (1 / l) * 127;
      img.data[o + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.flipY = false;
  return t;
}
