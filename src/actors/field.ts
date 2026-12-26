import { GOAL_W, RECORD_DT } from '../physics/constants';
import { makeRng, range } from '../physics/rng';
import type { Setup } from '../physics/setup';
import type { Flight } from '../physics/simulate';
import { lerp, smooth } from '../physics/vec';
import { travel } from './moves';

/** Sahadaki görüntülük oyuncu: topa ve sonuca karışmaz. */
export interface Spot {
  home: boolean;
  x: number;
  z: number;
  /** Vuruşla birlikte koşacağı yer; koşmayanda durduğu yer */
  tx: number;
  tz: number;
  /** Koşuya başladığı an, s */
  delay: number;
}

/** Topun kaleye gidebileceği üçgenin z hizasındaki kenarı */
export const laneEdge = (s: Setup, side: number, z: number): number => lerp((side * GOAL_W) / 2, s.ball.x, z / s.ball.z);

/** Topun geçtiği yola hep bu kadar uzak dururlar, m */
export const LANE_GAP = 1.2;

/** Önem sırasıyla: az oyunculu kalitede baştan kesilir. side: -1 barajın karşısı, +1 baraj tarafı */
const CAST: { home: boolean; side: -1 | 1; z: number; gap: number; tz: number; tgap: number }[] = [
  { home: true, side: -1, z: 7.6, gap: 1.35, tz: 3.4, tgap: 1.3 },
  { home: false, side: -1, z: 6.2, gap: 2.6, tz: 2.8, tgap: 2.8 },
  { home: true, side: 1, z: 6.4, gap: 1.5, tz: 3.3, tgap: 1.4 },
  { home: false, side: 1, z: 5.1, gap: 2.8, tz: 2.7, tgap: 2.9 },
  { home: true, side: -1, z: 11, gap: 3.4, tz: 7, tgap: 3 },
  { home: false, side: -1, z: 9.5, gap: 4.7, tz: 5.6, tgap: 4.4 },
];

/** O dizilişte sahaya çıkanlar. İlki, vuranın yanındaki ikinci oyuncudur. */
export function fieldSpots(s: Setup, count: number): Spot[] {
  const r = makeRng(s.seed ^ 0x51d3);
  const l = Math.hypot(s.ball.x, s.ball.z);
  // Vuranın sağında, biraz geride
  const x = s.ball.x + (s.ball.z / l) * 2.7 + (s.ball.x / l) * 0.9;
  const z = s.ball.z - (s.ball.x / l) * 2.7 + (s.ball.z / l) * 0.9;
  const out: Spot[] = [{ home: true, x, z, tx: x, tz: z, delay: 0 }];
  for (const c of CAST.slice(0, count - 1)) {
    const side = c.side * s.wallSide;
    const z0 = c.z + range(r, -0.5, 0.5);
    const z1 = c.tz + range(r, -0.2, 0.4);
    out.push({
      home: c.home, x: laneEdge(s, side, z0) + side * (c.gap + range(r, 0, 0.4)), z: z0, tx: laneEdge(s, side, z1) + side * (c.tgap + range(r, 0, 0.3)), tz: z1,
      delay: (c.home ? 0.08 : 0.2) + range(r, 0, 0.12),
    });
  }
  return out;
}

export const RUN_SPEED = 5.2;

/** Koşan oyuncunun vuruştan t saniye sonraki yeri */
export function spotAt(s: Spot, t: number): { x: number; z: number; d: number; v: number } {
  const D = Math.hypot(s.tx - s.x, s.tz - s.z);
  const { d, v } = travel(D, RUN_SPEED, t - s.delay);
  const k = D ? d / D : 0;
  return { x: lerp(s.x, s.tx, k), z: lerp(s.z, s.tz, k), d, v };
}

/** Atışın kaydı bellidir: seken ya da çok kavisli top bir oyuncunun içinden geçecekse o oyuncu açılarak koşar. */
export function dodge(s: Spot, f: Flight): Spot {
  const side = Math.sign(s.tx - f.path.strike.x) || 1;
  for (let k = 0; k < 7; k++) {
    const o = { ...s, tx: s.tx + side * k * 0.6 };
    let clear = true;
    for (let i = 0; clear && i < f.frames; i += 2) {
      const y = f.samples[i * 7 + 1]!;
      if (y > 2.1) continue;
      const p = spotAt(o, i * RECORD_DT);
      clear = Math.hypot(f.samples[i * 7]! - p.x, f.samples[i * 7 + 2]! - p.z) > 0.55;
    }
    if (clear) return o;
  }
  return s;
}

/** Golcünün etrafında toplanma yeri: hep arkasında ve yanlarında, kamerayla arasına girmez. */
export function gatherAt(star: { x: number; z: number; yaw: number }, i: number): { x: number; z: number } {
  const a = star.yaw + Math.PI + [0.55, -1.15, 1.35, -0.3][i % 4]!;
  const r = [0.95, 1.05, 1.15, 1.3][i % 4]!;
  return { x: star.x + Math.sin(a) * r, z: star.z + Math.cos(a) * r };
}

export const fadeIn = (s: number): number => smooth(0, 0.45, s);
