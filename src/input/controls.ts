import type { Game } from '../core/game';
import type { Strike } from '../physics/strike';
import { clamp } from '../physics/vec';
import { ORBIT } from '../scene/camera';
import type { World } from '../scene/world';
import { readStroke, type Point } from './stroke';

export interface ControlHooks {
  /** Tarayıcının ses için beklediği ilk kullanıcı hareketi */
  gesture: () => void;
  blocked: () => boolean;
  /** Düelloda sıra rakipteyken vurmaya çalıştı */
  early: () => void;
}

/** Topun bu kadar yakınına basılırsa iz parmağın altında kalır, uzağına basılırsa çizgi topa taşınır. */
const GRAB = 0.2;
/** Topun uzağından başlayan hareket bu kadar yol alınca fiske mi, açı değiştirme mi olduğuna bakılır, piksel */
const TELL = 12;
/** Ekranı boydan boya geçen kaydırmanın döndürdüğü açı, radyan */
const SWEEP = 1;

/** Dokunma, fare ve klavye. Dönen fonksiyon her karede çağrılır. */
export function bindControls(game: Game, world: World, on: ControlHooks): (dt: number) => void {
  const canvas = document.getElementById('stage')!;
  /** told: hareketin fiske olduğu belli oldu */
  let draw: { id: number; raw: Point[]; told: boolean } | null = null;
  /** Açı değiştiren parmak */
  let turn: { id: number; x: number; from: number } | null = null;

  /** Rakip daha vurmadı; sonucu ekrandayken dokunan ise yalnızca beklemeyi atlıyordur */
  const theirs = () => !game.mine && (game.phase === 'aim' || game.phase === 'run');
  const point = (e: PointerEvent): Point => ({ x: e.clientX, y: e.clientY, t: e.timeStamp });
  /** Parmağın izi, topun merkezinden başlatılmış olarak */
  const read = (now: number): Strike | null => {
    if (!draw) return null;
    const a = draw.raw[0]!;
    const b = world.ballOnScreen();
    const ox = b.x - a.x;
    const oy = b.y - a.y;
    const near = GRAB * Math.min(innerWidth, innerHeight);
    const far = Math.hypot(ox, oy) > near;
    const pts = draw.raw.map((p) => {
      const k = far ? 1 : Math.max(0, 1 - Math.hypot(p.x - a.x, p.y - a.y) / (2 * near));
      return { x: p.x + ox * k, y: p.y + oy * k, t: p.t };
    });
    return readStroke(pts, now, game.setup.ball, world.view);
  };

  canvas.addEventListener('pointerdown', (e) => {
    on.gesture();
    if (e.button !== 0 || draw || turn || on.blocked()) return;
    if (theirs()) return on.early();
    // Sonuç ekrandayken dokunuş hem sıradaki topu getirir hem yeni fiskeyi başlatır
    game.skip();
    if (!game.ready) return;
    canvas.setPointerCapture(e.pointerId);
    const b = world.ballOnScreen();
    // Topa basan her zaman vurur
    draw = { id: e.pointerId, raw: [point(e)], told: Math.hypot(b.x - e.clientX, b.y - e.clientY) <= GRAB * Math.min(innerWidth, innerHeight) };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (turn?.id === e.pointerId) {
      // Saha parmakla birlikte döner
      if (game.ready) world.orbit = clamp(turn.from - ((e.clientX - turn.x) / Math.min(innerWidth, 700)) * SWEEP, -ORBIT, ORBIT);
      return;
    }
    if (draw?.id !== e.pointerId) return;
    const all = e.getCoalescedEvents?.() ?? [];
    draw.raw.push(...(all.length ? all : [e]).map(point));
    if (draw.told) return;
    const a = draw.raw[0]!;
    const [dx, up] = [Math.abs(e.clientX - a.x), a.y - e.clientY];
    if (Math.hypot(dx, up) < TELL) return;
    draw.told = true;
    // Fiske yukarı gider; yana giden parmak açıyı değiştirir
    if (dx <= 2.2 * up || dx < TELL / 2) return;
    draw = null;
    game.draw(null);
    turn = { id: e.pointerId, x: e.clientX, from: world.orbit };
  });
  const end = (e: PointerEvent) => {
    if (turn?.id === e.pointerId) turn = null;
    if (draw?.id !== e.pointerId) return;
    if (e.type === 'pointerup') draw.raw.push(point(e));
    const s = e.type === 'pointerup' ? read(e.timeStamp) : null;
    draw = null;
    // Çizerken oyun duraklatıldıysa parmağın kalkması vuruş değildir
    if (!s || on.blocked() || !game.shoot(s)) game.draw(null);
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  // Klavye: oklar nişan, A D falso; Boşluk basılı tutuldukça sertleşir, bırakınca vurur
  const keys = new Set<string>();
  let aim: { x: number; y: number; sag: number } | null = null;
  let charge = -1;
  let seen = game.setup;
  const typed = (): Strike | null => aim && { ...aim, skew: 0, power: charge < 0 ? 0.3 : clamp(0.15 + charge / 0.6, 0, 1) };
  const own = (code: string) => code === 'Space' || code.startsWith('Arrow') || code === 'KeyA' || code === 'KeyD';
  addEventListener('keydown', (e) => {
    if (on.blocked() || e.metaKey || e.ctrlKey || e.altKey || !own(e.code)) return;
    // Menüdeyken Boşluk odaktaki düğmeyi çalıştırır
    if (game.phase === 'menu' || game.phase === 'over') return;
    e.preventDefault();
    on.gesture();
    if (e.repeat) return;
    if (e.code === 'Space' && theirs()) return on.early();
    if (e.code === 'Space') game.skip();
    keys.add(e.code);
    if (!game.ready) return;
    if (seen !== game.setup) reset();
    aim ??= { x: game.setup.wallSide * -2.4, y: 1.7, sag: 0 };
    if (e.code === 'Space') charge = 0;
  });
  addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (e.code !== 'Space' || charge < 0) return;
    e.preventDefault();
    const s = typed();
    charge = -1;
    if (s && !on.blocked()) game.shoot(s);
  });
  const reset = () => {
    seen = game.setup;
    aim = null;
    charge = -1;
  };
  const drop = () => {
    keys.clear();
    draw = turn = null;
    charge = -1;
    game.draw(null);
  };
  addEventListener('blur', drop);
  document.addEventListener('visibilitychange', () => document.hidden && drop());

  return (dt) => {
    if (seen !== game.setup) reset();
    // Parmak topa değince oyuncu ayağını gerer
    game.armed = game.ready && (!!draw || charge >= 0);
    if (!game.ready) return;
    if (draw) game.draw(read(performance.now()));
    else if (aim) {
      const axis = (a: string, b: string) => Number(keys.has(a)) - Number(keys.has(b));
      aim.x = clamp(aim.x + axis('ArrowRight', 'ArrowLeft') * dt * 4, -4.4, 4.4);
      aim.y = clamp(aim.y + axis('ArrowUp', 'ArrowDown') * dt * 2.6, 0.11, 3.2);
      aim.sag = clamp(aim.sag + axis('KeyD', 'KeyA') * dt * 4, -3, 3);
      if (charge >= 0) charge += dt;
      game.draw(typed());
    }
  };
}
