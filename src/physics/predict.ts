import { flyStep, ground } from './ball';
import { jumpHeight } from './bodies';
import { BALL_R, GOAL_H, GOAL_W } from './constants';
import type { Setup } from './setup';
import { launch, type ShotInput } from './shot';
import type { Vec3 } from './vec';

const DT = 1 / 120;
const HEAD = 1.84;
/** Sıçrayan oyuncunun ayak altı */
export const FEET = 0.02;

export interface Preview {
  /** Topun geçeceği noktalar, vuruştan kale çizgisine ya da baraja kadar */
  path: Vec3[];
  end: 'goal' | 'wall' | 'miss';
}

/** Kaleciyi hesaba katmayan hızlı tahmin; rüzgâr dahildir. */
export function predict(setup: Setup, shot: ShotInput): Preview {
  const b = launch(setup.ball, shot);
  const path = [b.p];
  for (let i = 1; i < 2.8 / DT; i++) {
    const prev = b.p;
    flyStep(b, DT, setup.wind);
    ground(b, DT);
    path.push({ ...b.p });
    for (const w of setup.wall) {
      if (Math.hypot(b.p.x - w.x, b.p.z - w.z) > 0.24 + BALL_R) continue;
      const h = jumpHeight(w, i * DT);
      if (b.p.y < HEAD + BALL_R + h && b.p.y + BALL_R > h + FEET) return { path, end: 'wall' };
    }
    if (b.p.z <= 0) {
      const k = prev.z / (prev.z - b.p.z);
      const x = prev.x + (b.p.x - prev.x) * k;
      const y = prev.y + (b.p.y - prev.y) * k;
      return { path, end: Math.abs(x) < GOAL_W / 2 - BALL_R && y < GOAL_H - BALL_R ? 'goal' : 'miss' };
    }
    if (b.v.z > -2) break;
  }
  return { path, end: 'miss' };
}
