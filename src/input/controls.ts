import type { Game } from '../core/game';

const $ = (id: string) => document.getElementById(id)!;

/** Dokunma, fare ve klavye. update() basılı tutulan tuşları işler. */
export function bindControls(game: Game, onGesture: () => void, blocked: () => boolean): (dt: number) => void {
  const canvas = $('stage');
  const ball = $('ball');
  const power = $('power');
  let drag: { id: number; x: number; moved: number } | null = null;

  canvas.addEventListener('pointerdown', (e) => {
    onGesture();
    drag = { id: e.pointerId, x: e.clientX, moved: 0 };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    drag.x = e.clientX;
    drag.moved += Math.abs(dx);
    game.aim((dx / Math.min(innerWidth, 900)) * 0.55);
  });
  const end = (e: PointerEvent) => {
    if (drag?.id !== e.pointerId) return;
    if (e.type === 'pointerup' && drag.moved < 8) game.skip();
    drag = null;
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  // Tek hareketle vuruş: basılan yer temas noktası, kaydırma yön, süre güç
  let hold: { id: number; x: number; free: boolean } | null = null;
  power.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || hold) return;
    onGesture();
    hold = { id: e.pointerId, x: e.clientX, free: false };
    power.setPointerCapture(e.pointerId);
    const r = ball.getBoundingClientRect();
    game.setContact(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    game.press();
  });
  power.addEventListener('pointermove', (e) => {
    if (hold?.id !== e.pointerId) return;
    // Basarken parmağın titremesi yönü bozmasın
    if (!hold.free && Math.abs(e.clientX - hold.x) < 7) return;
    if (hold.free) game.aim(((e.clientX - hold.x) / Math.min(innerWidth, 900)) * 0.55);
    hold.free = true;
    hold.x = e.clientX;
  });
  power.addEventListener('pointerup', (e) => {
    if (hold?.id !== e.pointerId) return;
    hold = null;
    game.release();
  });
  power.addEventListener('pointercancel', (e) => {
    if (hold?.id !== e.pointerId) return;
    hold = null;
    game.cancel();
  });
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  const keys = new Set<string>();
  addEventListener('keydown', (e) => {
    if (blocked() || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) {
      // Menüdeyken boşluk, odaktaki düğmeyi çalıştırır
      if (game.phase === 'menu' || game.phase === 'over') return;
      e.preventDefault();
    }
    onGesture();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Space') {
      if (game.phase === 'aim') game.press();
      else game.skip();
    }
  });
  addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (e.code !== 'Space' || game.phase === 'menu' || game.phase === 'over') return;
    e.preventDefault();
    if (!blocked()) game.release();
  });
  const drop = () => {
    keys.clear();
    hold = null;
    game.cancel();
  };
  addEventListener('blur', drop);
  document.addEventListener('visibilitychange', () => document.hidden && drop());

  let ramp = 0;
  return (dt) => {
    const on = (a: string, b?: string) => keys.has(a) || (b !== undefined && keys.has(b));
    const turn = Number(on('ArrowRight')) - Number(on('ArrowLeft'));
    ramp = turn ? Math.min(1, ramp + dt * 1.6) : 0;
    if (turn) game.aim(turn * dt * (0.05 + 0.3 * ramp));
    const dx = Number(on('KeyD')) - Number(on('KeyA'));
    const dy = Number(on('KeyW', 'ArrowUp')) - Number(on('KeyS', 'ArrowDown'));
    if (dx || dy) game.setContact(game.contact.x + dx * dt * 1.3, game.contact.y + dy * dt * 1.3);
  };
}
