import { BASE } from '../core/game';
import type { Stroke } from '../physics/shot';
import { clamp } from '../physics/vec';

export interface Point {
  x: number;
  y: number;
  /** ms */
  t: number;
}

/** Bundan kısa çizgi vuruş sayılmaz, piksel */
export const MIN_LENGTH = 36;
/** Sakin çizilen vuruşun gücü; çizerken görünen yol buna göredir */
export const EVEN = BASE;
/** Parmağın ekran boyu/saniye olarak sakin ve en sert savruluş hızı */
const CALM = 0.8;
const HARD = 2.8;
/** Hızın ölçüldüğü son dilim, ms */
const TAIL = 90;

/** Parmağın bırakırkenki hızı, ekran boyu/saniye */
export function flickOf(pts: Point[], now: number, height: number): number {
  let l = 0;
  let from = now;
  for (let i = pts.length - 1; i > 0 && now - pts[i - 1]!.t <= TAIL; i--) {
    l += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
    from = pts[i - 1]!.t;
  }
  // Pek kısa dilimde tek bir sıçrama hız sayılmaz
  return ((l / height) * 1000) / Math.max(30, now - from);
}

/** Savurdukça sertleşir; duran parmak sakin vurur. */
export const powerFor = (flick: number): number => EVEN + (1 - EVEN) * clamp((flick - CALM) / (HARD - CALM), 0, 1);

/** Çizginin kavisi: iki ucunu birleştiren doğrudan en çok saptığı yer, boyuna oranla. Sağa kavis artıdır. */
export function curveOf(pts: Point[]): number {
  const a = pts[0]!;
  const b = pts[pts.length - 1]!;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = Math.hypot(dx, dy);
  if (l < 1) return 0;
  let best = 0;
  for (const p of pts) {
    const off = (dx * (p.y - a.y) - dy * (p.x - a.x)) / l;
    if (Math.abs(off) > Math.abs(best)) best = off;
  }
  // Oran, topun ekrandaki kavisi çizilenle örtüşsün diye ölçülerek seçildi; elin titremesi falso sayılmaz
  const k = Math.max(0, Math.abs(best) / l - 0.02) / 0.3;
  return Math.sign(best) * Math.min(1, k);
}

/** Direğin ve üst direğin az dışına çizilen vuruşu biraz içeri çeker. */
function ease(v: number, edge: number): number {
  return v <= edge ? v : edge + Math.max(0, v - edge - 0.35);
}

/** Parmağın izini vuruşa çevirir. target: ekrandaki noktanın kale düzlemindeki yeri */
export function readStroke(pts: Point[], power: number, target: (x: number, y: number) => { x: number; y: number } | null): Stroke | null {
  if (pts.length < 2) return null;
  const a = pts[0]!;
  const b = pts[pts.length - 1]!;
  if (a.y - b.y < MIN_LENGTH) return null;
  const g = target(b.x, b.y);
  if (!g) return null;
  return { x: Math.sign(g.x) * ease(Math.abs(g.x), 3.4), y: ease(g.y, 2.2), curve: curveOf(pts), power };
}
