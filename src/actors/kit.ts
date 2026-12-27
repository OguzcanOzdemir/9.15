import { CanvasTexture, SRGBColorSpace, type Texture } from 'three';

/** Tekrarlı desenler: her biri kendi karosunu çizer */
type Motif = 'ekose' | 'dalga' | 'dama' | 'limon' | 'kamuflaj' | 'nazar' | 'kaplan' | 'alev' | 'lale' | 'simsek' | 'senlik' | 'izgara' | 'pul' | 'elmas';

export interface Kit {
  shirt: string;
  trim: string;
  shorts: string;
  socks: string;
  boots: string;
  ink: string;
  pattern?: 'sash' | 'hoops' | 'halves' | 'stripes' | 'pinstripes' | 'chevron' | 'band' | 'fade' | 'karpuz' | 'kilim' | 'cini' | 'galaksi' | Motif;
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
  const g = c.getContext('2d', { willReadFrequently: true })!;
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
  } else DRAW[kind as Motif]({ g, k, col, x0, w, h, cx: cx * N, back: cx < 0.3 });
  g.restore();
}

interface Panel {
  g: CanvasRenderingContext2D;
  k: Kit;
  col: string;
  x0: number;
  w: number;
  h: number;
  /** Panelin ortası */
  cx: number;
  back: boolean;
}

/** Sabit serpiştirme: her çizimde aynı yer */
const scatter = (i: number, p: Panel): [number, number] => [p.x0 + ((i * 0.61803 + 0.13) % 1) * p.w, ((i * 0.75487 + 0.31) % 1) * p.h];
const dot = (g: CanvasRenderingContext2D, x: number, y: number, r: number, c: string): void => {
  g.fillStyle = c;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
};
const poly = (g: CanvasRenderingContext2D, c: string, pts: [number, number][]): void => {
  g.fillStyle = c;
  g.beginPath();
  for (const [x, y] of pts) g.lineTo(x, y);
  g.closePath();
  g.fill();
};
/** Sırtta ad ve numara okunsun diye desenin üstüne inen kumaş rengi perde */
const calm = ({ g, k, x0, w, h, back }: Panel, a = 0.45): void => {
  if (!back) return;
  g.globalAlpha = a;
  g.fillStyle = k.shirt;
  g.fillRect(x0, 0, w, h);
  g.globalAlpha = 1;
};

const DRAW: Record<Motif, (p: Panel) => void> = {
  ekose(p) {
    const { g, k, col, x0, w, h, cx } = p;
    for (let i = -3; i <= 3; i++) {
      g.globalAlpha = 0.5;
      g.fillStyle = col;
      g.fillRect(cx + i * 72 - 15, 0, 30, h);
      g.fillRect(x0, i * 72 + 216, w, 30);
      g.globalAlpha = 0.85;
      g.fillStyle = k.trim;
      g.fillRect(cx + i * 72 + 34, 0, 4, h);
      g.fillRect(x0, i * 72 + 265, w, 4);
    }
    g.globalAlpha = 1;
  },
  dalga({ g, k, col, x0, w, h }) {
    // Aşağı indikçe sıklaşan dalgalar, üstlerinde köpük
    for (let j = 0; j < 6; j++) {
      const y = 0.17 * N + j * 40;
      const line = (dy: number) => {
        g.beginPath();
        for (let x = 0; x <= w; x += 6) g.lineTo(x0 + x, y + dy + 11 * Math.abs(Math.sin((x / w) * Math.PI * 5 + j * 1.3)) * -1);
      };
      g.globalAlpha = 0.25 + j * 0.13;
      g.fillStyle = col;
      line(0);
      g.lineTo(x0 + w, h);
      g.lineTo(x0, h);
      g.fill();
      g.globalAlpha = 0.8;
      g.strokeStyle = k.trim;
      g.lineWidth = 3;
      line(0);
      g.stroke();
    }
    g.globalAlpha = 1;
  },
  dama(p) {
    const { g, col, cx, h } = p;
    const s = 44;
    g.fillStyle = col;
    for (let i = -5; i < 5; i++) for (let j = 0; j * s < h; j++) if ((i + j) & 1) g.fillRect(cx + i * s, j * s, s, s);
    calm(p, 0.6);
  },
  limon(p) {
    const { g, col } = p;
    for (let i = 0; i < 17; i++) {
      const [x, y] = scatter(i, p);
      dot(g, x, y, 27, col);
      dot(g, x, y, 23, '#fffbe0');
      for (let a = 0; a < 8; a++) {
        const t = (a * Math.PI) / 4 + i;
        poly(g, '#ffd92e', [[x + Math.cos(t) * 4, y + Math.sin(t) * 4], [x + Math.cos(t - 0.31) * 20, y + Math.sin(t - 0.31) * 20], [x + Math.cos(t + 0.31) * 20, y + Math.sin(t + 0.31) * 20]]);
      }
    }
    calm(p);
  },
  kamuflaj(p) {
    const { g, k, col } = p;
    for (let i = 0; i < 46; i++) {
      const [x, y] = scatter(i, p);
      g.fillStyle = [col, '#a8a56a', k.trim][i % 3]!;
      g.beginPath();
      // Yumuşak kenarlı, eğri büğrü lekeler
      for (let a = 0; a <= 18; a++) {
        const t = (a / 18) * Math.PI * 2;
        const r = 25 + 9 * Math.sin(t * 2 + i) + 6 * Math.sin(t * 3 + i * 2.1);
        g.lineTo(x + Math.cos(t) * r * 1.35, y + Math.sin(t) * r * 0.8);
      }
      g.fill();
    }
  },
  nazar(p) {
    const { g, col, cx } = p;
    for (let j = 0; j < 7; j++)
      for (let i = -3; i <= 3; i++) {
        const x = cx + i * 66 + (j & 1 ? 33 : 0);
        const y = 24 + j * 60;
        dot(g, x, y, 23, '#0a2a7c');
        dot(g, x, y, 16, '#ffffff');
        dot(g, x, y, 10.5, col);
        dot(g, x, y, 5.5, '#0b1020');
      }
    calm(p, 0.5);
  },
  kaplan({ g, col, cx, h }) {
    // İki yandan ortaya sivrilen çizgiler
    for (const s of [-1, 1])
      for (let j = 0; j < 10; j++) {
        const y = 14 + j * 42 + (s > 0 ? 19 : 0);
        if (y > h) continue;
        const L = 96 + 40 * Math.sin(j * 2.3 + s);
        const X = (d: number) => cx + s * (190 - d);
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(X(0), y - 11);
        g.quadraticCurveTo(X(L * 0.5), y - 13, X(L), y + 14);
        g.quadraticCurveTo(X(L * 0.45), y + 8, X(0), y + 11);
        g.fill();
      }
  },
  alev({ g, k, col, x0, w, h, back }) {
    // Etekten göğe yükselen üç kat alev; sırtta numaranın altında kalır
    const tall = back ? 0.62 : 1;
    [[col, 230], [k.trim, 165], ['#ffd84a', 95]].forEach(([c, H], n) => {
      g.fillStyle = c as string;
      g.beginPath();
      g.moveTo(x0, h);
      const m = 7;
      for (let i = 0; i < m; i++) {
        const a = x0 + (i / m) * w;
        const s = w / m;
        const top = h - (H as number) * tall * (0.72 + 0.28 * Math.sin(i * 2.6 + n * 1.7));
        g.lineTo(a, h - (H as number) * 0.3 * tall);
        g.bezierCurveTo(a + s * 0.1, top + 60 * tall, a + s * 0.75, top + 70 * tall, a + s * 0.5, top);
        g.bezierCurveTo(a + s * 1.15, top + 50 * tall, a + s * 0.95, h - (H as number) * 0.5 * tall, a + s, h - (H as number) * 0.3 * tall);
      }
      g.lineTo(x0 + w, h);
      g.fill();
    });
  },
  lale(p) {
    const { g, k, col, cx } = p;
    for (let j = 0; j < 6; j++)
      for (let i = -3; i <= 3; i++) {
        const x = cx + i * 74 + (j & 1 ? 37 : 0);
        const y = 34 + j * 70;
        g.strokeStyle = '#3fa46a';
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(x, y + 8);
        g.lineTo(x, y + 34);
        g.moveTo(x, y + 30);
        g.quadraticCurveTo(x + 13, y + 22, x + 13, y + 10);
        g.stroke();
        for (const [s, c] of [[-1, col], [1, col], [0, k.trim]] as const) {
          g.fillStyle = c;
          g.beginPath();
          g.moveTo(x, y + 12);
          g.quadraticCurveTo(x + s * 20 - (s ? 0 : 9), y + 2, x + s * 14, y - 22);
          g.quadraticCurveTo(x + s * 2 + (s ? 0 : 9), y - 4, x, y + 12);
          g.fill();
        }
      }
    calm(p, 0.55);
  },
  simsek(p) {
    const { g, k, col, cx, back } = p;
    const bolt = (x: number, y: number, s: number, c: string) => poly(g, c, ([[20, -120], [-46, 14], [-6, 14], [-30, 120], [48, -26], [8, -26], [44, -120]] as [number, number][]).map(([a, b]) => [x + a * s, y + b * s]));
    g.globalAlpha = 0.28;
    for (let i = 0; i < 9; i++) bolt(...scatter(i, p), 0.42, col);
    g.globalAlpha = 1;
    if (back) return;
    bolt(cx - 78, 210, 1.42, k.shirt);
    bolt(cx - 78, 210, 1.25, col);
  },
  senlik(p) {
    const { g, k, col } = p;
    for (let i = 0; i < 95; i++) {
      const [x, y] = scatter(i, p);
      g.save();
      g.translate(x, y);
      g.rotate(i * 1.7);
      g.fillStyle = [k.trim, col, '#29b6ff', '#38c96b', '#8d5cf2'][i % 5]!;
      if (i % 3) g.fillRect(-9, -4, 18, 8);
      else {
        g.beginPath();
        g.arc(0, 0, 6, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }
    calm(p, 0.35);
  },
  izgara({ g, k, col, x0, w, h, cx }) {
    // Ufka uzanan neon ızgara ve batan güneş
    const y0 = 0.27 * N;
    const sun = g.createLinearGradient(0, y0 - 100, 0, y0);
    sun.addColorStop(0, '#ffd84a');
    sun.addColorStop(1, col);
    g.globalAlpha = 0.55;
    g.fillStyle = sun;
    g.beginPath();
    g.arc(cx, y0, 92, Math.PI, 0);
    g.fill();
    g.globalAlpha = 1;
    g.strokeStyle = col;
    g.lineWidth = 3;
    g.beginPath();
    for (let i = -9; i <= 9; i++) {
      g.moveTo(cx + i * 16, y0);
      g.lineTo(cx + i * 62, h);
    }
    for (let j = 0; j < 7; j++) {
      const y = y0 + (h - y0) * (j / 6) ** 1.7;
      g.moveTo(x0, y);
      g.lineTo(x0 + w, y);
    }
    g.stroke();
    g.fillStyle = k.ink;
    g.fillRect(x0, y0 - 2, w, 4);
  },
  pul(p) {
    const { g, k, col, cx, h } = p;
    // Alttan üste binen pullar
    for (let j = Math.ceil(h / 26); j >= 0; j--)
      for (let i = -5; i <= 5; i++) {
        const x = cx + i * 44 + (j & 1 ? 22 : 0);
        const y = j * 26;
        const f = g.createLinearGradient(0, y - 6, 0, y + 26);
        f.addColorStop(0, k.shirt);
        f.addColorStop(1, col);
        g.fillStyle = f;
        g.strokeStyle = '#06382b';
        g.lineWidth = 2.5;
        g.beginPath();
        g.moveTo(x - 22, y - 10);
        g.quadraticCurveTo(x - 22, y + 18, x, y + 27);
        g.quadraticCurveTo(x + 22, y + 18, x + 22, y - 10);
        g.fill();
        g.stroke();
      }
    calm(p, 0.35);
  },
  elmas(p) {
    const { g, col, x0, h, w } = p;
    const s = 58;
    for (let j = 0; j * s < h; j++)
      for (let i = 0; i * s < w; i++) {
        const [x, y] = [x0 + i * s, j * s];
        const f = i & 1 ? 1 : 0;
        // Işığı başka başka yönden alan üçgen yüzeyler
        for (const [n, pts] of ([[[x, y], [x + s, y], f ? [x, y + s] : [x + s, y + s]], [[x, y + s], [x + s, y + s], f ? [x + s, y] : [x, y]]] as [number, number][][]).entries()) {
          g.globalAlpha = 0.12 + 0.75 * ((Math.sin(i * 12.9 + j * 78.2 + n * 37.7) * 43758.5) % 1) ** 2;
          poly(g, col, pts);
        }
      }
    g.globalAlpha = 1;
    calm(p, 0.4);
  },
};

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
