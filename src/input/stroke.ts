import { MAX_SAG, type Strike } from '../physics/strike';
import { BALL_R } from '../physics/constants';
import { clamp, lerp, smooth, v3, type Vec3 } from '../physics/vec';

export interface Point {
  x: number;
  y: number;
  /** ms */
  t: number;
}

/** Parmağın izini sahaya bağlayan bakış */
export interface View {
  /** Ekrandaki noktanın kale düzlemindeki karşılığı. short: çizginin kaleye kalan yol payı, 0 kaleye vardı */
  goal: (x: number, y: number) => { x: number; y: number; short: number } | null;
  /** Sahadaki noktanın ekrandaki yeri, piksel */
  screen: (p: Vec3) => { x: number; y: number };
  /** Ekran boyu, piksel */
  height: number;
}

/** Bundan kısa hareket fiske sayılmaz, piksel */
export const MIN_LENGTH = 30;
/** Fiskenin en sakin ve en sert sayıldığı hız, ekran boyu/saniye */
const CALM = 0.5;
const HARD = 2.8;

/**
 * Fiskenin sertliği: bütün hareketin ortalama hızı. Parmak ekranda oyalandıkça vuruş soğur.
 * Topun üstünde beklemek sayılmaz, süre parmak yola çıkınca başlar.
 */
export function powerOf(pts: Point[], now: number, height: number): number {
  const a = pts[0]!;
  let from = 0;
  while (from < pts.length - 1 && Math.hypot(pts[from + 1]!.x - a.x, pts[from + 1]!.y - a.y) < 8) from++;
  let l = 0;
  for (let i = from + 1; i < pts.length; i++) l += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
  const b = pts[pts.length - 1]!;
  // Titreyerek uzayan çizgi hız kazandırmaz
  l = Math.min(l, 1.35 * Math.hypot(b.x - a.x, b.y - a.y));
  const speed = ((l / height) * 1000) / Math.max(45, now - pts[from]!.t);
  return clamp((speed - CALM) / (HARD - CALM), 0, 1);
}

/** Kıl payı dışarı giden vuruş bu kadar içeri çekilir, m; fazlası oyunu kolaylaştırır */
const HELP = 0.12;
const ease = (v: number, edge: number): number => (v <= edge ? v : edge + Math.max(0, v - edge - HELP));

/** Çizginin, iki ucunu birleştiren doğrudan f oranındaki sapması, piksel; + sağ */
function deviation(pts: Point[], f: number): number {
  const a = pts[0]!;
  const b = pts[pts.length - 1]!;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const l = Math.sqrt(l2);
  let pf = 0;
  let pd = 0;
  for (const p of pts) {
    const k = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
    const d = (dx * (p.y - a.y) - dy * (p.x - a.x)) / l;
    if (k >= f) return k - pf < 1e-6 ? d : lerp(pd, d, (f - pf) / (k - pf));
    if (k > pf) {
      pf = k;
      pd = d;
    }
  }
  return 0;
}

/** Ekrandaki kavisi sahadaki kavise çevirir: top çizilen izin üstünden çıkar, kaleye yaklaşırken kancalanıp hedefe döner. */
function bendOf(pts: Point[], spot: { x: number; z: number }, to: { x: number; y: number }, view: View): { sag: number; skew: number } {
  const none = { sag: 0, skew: 0 };
  const a = view.screen(v3(spot.x, BALL_R, spot.z));
  const b = view.screen(v3(to.x, to.y, 0));
  const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  if (l2 < 100) return none;
  const first = pts[0]!;
  const last = pts[pts.length - 1]!;
  const length = Math.hypot(last.x - first.x, last.y - first.y);
  // Kısa fiskenin kavisi de kaleye kadar uzatılır
  const grow = clamp(Math.sqrt(l2) / length, 0.8, 2);
  const d = Math.hypot(to.x - spot.x, spot.z);
  const right = v3(spot.z / d, 0, (to.x - spot.x) / d);
  // En küçük kareler: açılma ve açılmanın yeri birlikte aranır
  let aa = 0, ab = 0, bb = 0, ya = 0, yb = 0, peak = 0;
  for (let s = 0.08; s < 0.95; s += 0.06) {
    const c = v3(lerp(spot.x, to.x, s), lerp(BALL_R, to.y, s), spot.z * (1 - s));
    const p = view.screen(c);
    const q = view.screen(v3(c.x + right.x, c.y, c.z + right.z));
    const f = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2;
    const px = deviation(pts, clamp(f, 0, 1));
    peak = Math.max(peak, Math.abs(px));
    const off = (px * grow) / Math.max(1, Math.hypot(q.x - p.x, q.y - p.y));
    const u = 4 * s * (1 - s);
    const w = u * (2 * s - 1);
    aa += u * u; ab += u * w; bb += w * w; ya += u * off; yb += w * off;
  }
  const det = aa * bb - ab * ab;
  const sag = (ya * bb - yb * ab) / det;
  const late = (yb * aa - ya * ab) / det;
  // Elin titremesi falso sayılmaz; asıl kavis gözle görülsün diye biraz büyütülür
  const k = 1.25 * smooth(0.015, 0.06, peak / length);
  if (Math.abs(sag * k) < 0.05) return none;
  return { sag: clamp(sag * k, -MAX_SAG, MAX_SAG), skew: clamp(late / sag, -0.7, 0.7) };
}

/** Fiskeyi vuruşa çevirir. Aşağı ya da pek kısa hareket vuruş değildir. */
export function readStroke(pts: Point[], now: number, spot: { x: number; z: number }, view: View): Strike | null {
  if (pts.length < 2) return null;
  const b = pts[pts.length - 1]!;
  if (pts[0]!.y - b.y < MIN_LENGTH) return null;
  const g = view.goal(b.x, b.y);
  if (!g) return null;
  const power = powerOf(pts, now, view.height);
  // Kaleye varmadan biten fiske hızı kadar havalanır; kalenin dibinde biten çizgi yerden gider
  const y = Math.max(g.y, BALL_R + smooth(0.12, 0.5, g.short) * lerp(0.7, 1.95, power));
  const to = { x: Math.sign(g.x) * ease(Math.min(9, Math.abs(g.x)), 3.4), y: ease(y, 2.2) };
  return { ...to, ...bendOf(pts, spot, to, view), power };
}
