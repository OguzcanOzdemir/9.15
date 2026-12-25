import type { Game } from '../core/game';
import { KINDS, strokeOf } from '../core/strike';
import type { Kind, Stroke } from '../physics/shot';
import { clamp } from '../physics/vec';
import type { World } from '../scene/world';
import { readStroke, type Line, type Point } from './stroke';

export interface ControlHooks {
  /** Tarayıcının ses için beklediği ilk kullanıcı hareketi */
  gesture: () => void;
  blocked: () => boolean;
  /** Klavyeyle vuruş türü seçildi */
  kind: (k: Kind) => void;
}

/** Topun bu kadar yakınına basılırsa çizgi parmağın altından, uzağına basılırsa toptan başlar. */
const GRAB = 0.17;

/** Dokunma, fare ve klavye. Dönen fonksiyon her karede çağrılır. */
export function bindControls(game: Game, world: World, on: ControlHooks): (dt: number) => void {
  const canvas = document.getElementById('stage')!;
  let draw: { id: number; pts: Point[]; ox: number; oy: number } | null = null;
  let hold: { id: number; x: number; y: number; dx: number; dy: number; at: number; from: number } | null = null;

  const point = (e: PointerEvent): Point => ({ x: e.clientX + (draw?.ox ?? 0), y: e.clientY + (draw?.oy ?? 0), t: e.timeStamp });
  const stroke = (): Stroke | null => {
    const l = draw && readStroke(draw.pts, (x, y) => world.goalPoint(x, y));
    return l && strokeOf(game.kind, l);
  };

  canvas.addEventListener('pointerdown', (e) => {
    on.gesture();
    if (e.button !== 0 || draw || hold || on.blocked()) return;
    canvas.setPointerCapture(e.pointerId);
    if (game.phase === 'aim') {
      const b = world.ballOnScreen();
      const near = Math.hypot(e.clientX - b.x, e.clientY - b.y) < GRAB * Math.min(innerWidth, innerHeight);
      draw = { id: e.pointerId, pts: [], ox: near ? 0 : b.x - e.clientX, oy: near ? 0 : b.y - e.clientY };
      draw.pts.push(point(e));
    } else {
      // Vuruş dokunuşu basılı kalırsa bükmeye döner, ama kısa bir dokunuş zamanı yavaşlatmaz
      const hit = game.phase === 'run';
      if (hit) game.strike();
      hold = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, at: e.timeStamp, from: performance.now() + (hit ? 420 : 0) };
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (draw?.id === e.pointerId) {
      const all = e.getCoalescedEvents?.() ?? [];
      draw.pts.push(...(all.length ? all : [e]).map(point));
    } else if (hold?.id === e.pointerId) {
      const reach = Math.min(innerWidth, innerHeight) * 0.2;
      hold.dx = clamp((e.clientX - hold.x) / reach, -1, 1);
      hold.dy = clamp((hold.y - e.clientY) / reach, -1, 1);
    }
  });
  const end = (e: PointerEvent) => {
    if (draw?.id === e.pointerId) {
      if (e.type === 'pointerup') draw.pts.push(point(e));
      const s = e.type === 'pointerup' ? stroke() : null;
      draw = null;
      if (!s || !game.shoot(s)) game.draw(null);
    } else if (hold?.id === e.pointerId) {
      if (e.type === 'pointerup' && e.timeStamp - hold.at < 260) game.skip();
      hold = null;
      game.bend(false);
    }
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  // Klavye: 1 2 3 vuruş türü, oklar nişan, A D falso, Boşluk önce koşturur, sonra topa vurur; havada oklar topu büker
  const keys = new Set<string>();
  let aim: Line | null = null;
  let seen = game.setup;
  const typed = (): Stroke | null => aim && strokeOf(game.kind, aim);
  const DIGITS = ['Digit1', 'Digit2', 'Digit3'];
  const own = (code: string) => code === 'Space' || code.startsWith('Arrow') || code === 'KeyA' || code === 'KeyD' || DIGITS.includes(code);
  addEventListener('keydown', (e) => {
    if (on.blocked() || e.metaKey || e.ctrlKey || e.altKey || !own(e.code)) return;
    // Menüdeyken Boşluk odaktaki düğmeyi çalıştırır
    if (game.phase === 'menu' || game.phase === 'over') return;
    e.preventDefault();
    on.gesture();
    if (e.repeat) return;
    if (DIGITS.includes(e.code)) {
      on.kind(Object.values(KINDS)[DIGITS.indexOf(e.code)]!.id);
      return;
    }
    keys.add(e.code);
    if (game.phase === 'aim') {
      aim ??= { x: game.setup.wallSide * -2.4, y: 1.7, curve: 0 };
      if (e.code === 'Space') game.shoot(typed());
    } else if (e.code === 'Space' && !game.strike()) game.skip();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  const drop = () => {
    keys.clear();
    draw = hold = null;
    game.bend(false);
    game.draw(null);
  };
  addEventListener('blur', drop);
  document.addEventListener('visibilitychange', () => document.hidden && drop());

  return (dt) => {
    if (seen !== game.setup) {
      seen = game.setup;
      aim = null;
    }
    const axis = (a: string, b: string) => Number(keys.has(a)) - Number(keys.has(b));
    const kx = axis('ArrowRight', 'ArrowLeft');
    const ky = axis('ArrowUp', 'ArrowDown');
    if (game.phase === 'aim') {
      if (draw) game.draw(stroke());
      else if (aim) {
        aim.x = clamp(aim.x + kx * dt * 3, -4.4, 4.4);
        aim.y = clamp(aim.y + ky * dt * 2, 0.1, 3.2);
        aim.curve = clamp(aim.curve + axis('KeyD', 'KeyA') * dt * 1.6, -1, 1);
        game.draw(typed());
      }
    } else if (game.phase === 'flight') {
      if (hold && performance.now() >= hold.from) game.bend(true, hold.dx, hold.dy);
      else game.bend(kx !== 0 || ky !== 0, kx, ky);
    }
  };
}
