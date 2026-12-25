import './style.css';
import { Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, type Mesh } from 'three';
import { Sound } from './core/audio';
import { Game, REPLAY_SPEED } from './core/game';
import { load, save } from './core/storage';
import { bindControls } from './input/controls';
import { Assets } from './scene/assets';
import { guessQuality } from './scene/quality';
import { Stage } from './scene/stage';
import { World } from './scene/world';
import { Hud } from './ui/hud';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

function fail(text: string): void {
  $('loadText').textContent = text;
}

/** Destekleyen telefonlarda kısa titreşim */
function buzz(pattern: number | number[]): void {
  navigator.vibrate?.(pattern);
}

/** Temas seçicideki top görseli, sahnedeki topun kendisinden çizilir. */
function ballPortrait(stage: Stage, ball: Mesh): string {
  const s = new Scene();
  s.background = new Color(0x9fb0b4);
  s.environment = stage.scene.environment;
  s.environmentIntensity = 0.5;
  const sun = new DirectionalLight(0xffffff, 2.6);
  sun.position.set(-1.5, 2.6, 3);
  s.add(sun, new HemisphereLight(0xffffff, 0x5a7a5a, 1.1));
  const m = ball.clone();
  m.position.set(0, 0, 0);
  m.rotation.set(0.35, 0.5, 0.1);
  s.add(m);
  const cam = new PerspectiveCamera(14, 1, 0.1, 5);
  cam.position.z = 0.909;
  const r = stage.renderer;
  r.setPixelRatio(1);
  r.setSize(400, 400, false);
  r.render(s, cam);
  const url = r.domElement.toDataURL('image/webp', 0.9);
  stage.resize();
  return url;
}

async function boot(): Promise<void> {
  const saved = load();
  const sound = new Sound(saved.muted);
  const hud = new Hud();
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let stage: Stage;
  try {
    stage = new Stage($<HTMLCanvasElement>('stage'), guessQuality());
  } catch {
    return fail('Bu tarayıcı WebGL 2 desteklemiyor. Güncel bir tarayıcıyla dene.');
  }
  const assets = new Assets();
  try {
    await Promise.all([
      assets.load(stage.renderer, (p) => ($('loadBar').style.transform = `scaleX(${p})`)),
      document.fonts.load('800 40px "Sofia Sans Extra Condensed Variable"', '0123456789 FRİKİK'),
    ]);
  } catch (e) {
    console.error(e);
    return fail('Dosyalar yüklenemedi. Bağlantını kontrol edip sayfayı yenile.');
  }
  const world = new World(stage, assets, calm);

  const game = new Game({
    phase: (p) => hud.phase(p),
    setup: (s) => {
      world.setSetup(s);
      hud.setup(s, game);
      world.scoreboard(`${game.total}`, `PUAN · ${s.index + 1}. ATIŞ`);
      sound.whistle();
    },
    shot: (f) => world.shoot(f),
    hit: (e, replay) => {
      sound.hit(e.type, replay ? e.speed * 0.55 : e.speed);
      if (e.type === 'post') world.rig.kickShake(0.05);
      if (!replay) buzz(e.type === 'kick' ? 18 : e.type === 'post' ? 45 : e.type === 'goal' ? [30, 50, 70] : 0);
      if (e.type === 'goal') {
        world.cheer(1);
        world.rig.kickShake(0.035);
      }
    },
    result: (r) => {
      hud.result(r, game);
      const o = r.flight.outcome;
      if (o === 'goal') world.celebrate(r.score.target > 0);
      world.scoreboard(o === 'goal' ? (r.topCorner ? 'DOKSAN!' : 'GOL!') : `${game.total}`, o === 'goal' ? `+${r.score.total} PUAN` : 'PUAN');
      if (o !== 'goal') world.cheer(0.12);
      if (o === 'saved' || (o === 'wide' && Math.abs(r.flight.crossing?.x ?? 9) < 4.6) || (o === 'over' && (r.flight.crossing?.y ?? 9) < 3.4)) sound.gasp();
    },
    replay: (f) => world.startReplay(f),
    over: (total, goals) => {
      const record = total > saved.best;
      saved.games++;
      saved.best = Math.max(saved.best, total);
      saved.bestGoals = Math.max(saved.bestGoals, goals);
      save(saved);
      hud.over(game, goals, record, saved);
      world.cheer(record ? 0.8 : 0.2);
    },
  });
  world.setSetup(game.setup);

  const boxes = [$<HTMLDialogElement>('pauseBox'), $<HTMLDialogElement>('helpBox')];
  const blocked = () => boxes.some((b) => b.open);
  const controls = bindControls(game, () => sound.unlock(), blocked);
  const toMenu = () => {
    game.toMenu();
    hud.menu(saved);
    world.scoreboard('9.15', 'ON FRİKİK');
  };
  const click = (id: string, f: () => void) =>
    $(id).addEventListener('click', () => {
      sound.unlock();
      f();
      (document.activeElement as HTMLElement | null)?.blur();
    });
  const start = () => {
    if (!saved.seenHelp) {
      hud.startTips();
      saved.seenHelp = true;
      save(saved);
    }
    game.start();
  };
  click('play', start);
  click('again', start);
  click('home', toMenu);
  click('help', () => {
    boxes[1]!.showModal();
    // Odak alttaki düğmeye gider ve kısa ekranda pencereyi aşağı kaydırır
    boxes[1]!.scrollTop = 0;
  });
  click('helpClose', () => boxes[1]!.close());
  const pause = () => {
    if (game.phase === 'menu' || game.phase === 'over' || blocked()) return;
    game.cancel();
    boxes[0]!.showModal();
  };
  click('pause', pause);
  click('resume', () => boxes[0]!.close());
  click('quit', () => {
    boxes[0]!.close();
    toMenu();
  });
  addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && !blocked()) {
      e.preventDefault();
      pause();
    }
  });
  for (const b of document.querySelectorAll('[data-sound]'))
    b.addEventListener('click', () => {
      sound.unlock();
      saved.muted = !saved.muted;
      sound.setMuted(saved.muted);
      hud.sound(saved.muted);
      save(saved);
    });
  hud.sound(saved.muted);
  document.addEventListener('visibilitychange', () => {
    sound.suspend(document.hidden);
    if (document.hidden) pause();
  });
  addEventListener('resize', () => stage.resize());
  $('stage').addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    location.reload();
  });

  hud.ballImage(ballPortrait(stage, world.ball));

  let clock = 0;
  let hot = false;
  const step = (dt: number) => {
    const d = blocked() ? 0 : dt;
    controls(d);
    game.update(d);
    const s = game.phase === 'replay' ? d * REPLAY_SPEED : d;
    clock += s;
    world.update(game, d, s, clock);
    hud.frame(game);
    if (hud.hot && !hot) buzz(9);
    hot = hud.hot;
  };
  // Gölgelendiriciler ilk kareden önce derlenir, oyun başında takılma olmaz
  step(0);
  await stage.renderer.compileAsync(stage.scene, stage.camera);
  stage.render();
  toMenu();
  $('load').classList.add('done');

  let last = performance.now();
  let manual = false;
  const loop = (now: number) => {
    if (manual) return;
    // rAF zamanı performance.now()'dan önce olabilir; eksi süre kamerayı kaçırır
    const ms = Math.max(0, now - last);
    last = now;
    stage.adapt(ms);
    // Atış önceden hesaplandığı için uzun kare sonucu bozmaz; yavaş telefonda da tempo gerçek zamanlı kalır
    step(Math.min(ms / 1000, 0.12));
    stage.render();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  if (import.meta.env.DEV)
    Object.assign(window, {
      oyun: {
        game, world, stage,
        /** Testler için: zamanı elle ilerletir */
        advance(seconds: number, render = true) {
          manual = true;
          for (let t = 0; t < seconds; t += 1 / 60) step(1 / 60);
          if (render) stage.render();
        },
      },
    });
}

void boot();
