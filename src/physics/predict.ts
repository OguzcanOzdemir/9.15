import { flyStep, ground } from './ball';
import { jumpHeight } from './bodies';
import { BALL_R, GOAL_H, GOAL_W } from './constants';
import type { Setup } from './setup';
import { launch, type ShotInput } from './shot';
import type { Vec3 } from './vec';

const DT = 1 / 120;
const HEAD = 1.84;

export interface Preview {
  /** Topun geçeceği noktalar, vuruştan kale çizgisine ya da baraja kadar */
  path: Vec3[];
  end: 'goal' | 'wall' | 'miss';
}

/** Kaleciyi hesaba katmayan hızlı tahmin: nişan çizgisi ve güç kılavuzu bunu kullanır. */
export function predict(setup: Setup, shot: ShotInput): Preview {
  const b = launch(setup.ball, shot);
  const path = [b.p];
  for (let i = 1; i < 2.4 / DT; i++) {
    const prev = b.p;
    flyStep(b, DT);
    ground(b, DT);
    path.push({ ...b.p });
    for (const w of setup.wall)
      if (Math.hypot(b.p.x - w.x, b.p.z - w.z) < 0.24 + BALL_R && b.p.y < HEAD + BALL_R + jumpHeight(w, i * DT)) return { path, end: 'wall' };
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

export interface PowerZone {
  from: number;
  to: number;
}

const FIRST = 0.25;
const STEPS = 30;

/** Bu yön ve temas noktasıyla topu kaleye gönderen en geniş güç aralığı */
export function powerZone(setup: Setup, aim: Omit<ShotInput, 'power'>): PowerZone | null {
  const at = (i: number) => FIRST + ((1 - FIRST) * i) / STEPS;
  let best: PowerZone | null = null;
  let start = -1;
  for (let i = 0; i <= STEPS + 1; i++) {
    if (i <= STEPS && predict(setup, { ...aim, power: at(i) }).end === 'goal') {
      if (start < 0) start = i;
    } else if (start >= 0) {
      const z = { from: at(start), to: at(i - 1) };
      if (z.to > z.from && (!best || z.to - z.from > best.to - best.from)) best = z;
      start = -1;
    }
  }
  return best;
}

/** Yeni atışta nişan, barajın kapatmadığı yarıya bakar. */
export function openYaw(setup: Setup): number {
  const { x, z } = setup.ball;
  const tx = -setup.wallSide * 2.5;
  return Math.atan2(tx - x, z) - Math.atan2(-x, z);
}
