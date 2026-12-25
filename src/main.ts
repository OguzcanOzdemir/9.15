import './style.css';
import { Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene } from 'three';
import { Sound } from './core/audio';
import { daySeed, Game, type Mode } from './core/game';
import { BALLS, fillMissions, levelOf, missionOf, trackMissions } from './core/progress';
import { load, save, today } from './core/storage';
import { bindControls } from './input/controls';
import type { Kind } from './physics/shot';
import { Assets } from './scene/assets';
import { guessQuality } from './scene/quality';
import { Stage } from './scene/stage';
import { World } from './scene/world';
import { Hud } from './ui/hud';
import { int } from './ui/text';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

function fail(text: string): void {
  $('loadText').textContent = text;
}

/** Destekleyen telefonlarda kısa titreşim */
function buzz(pattern: number | number[]): void {
  navigator.vibrate?.(pattern);
}

/** Raftaki top resimleri sahnedeki topun kendisinden çizilir. */
function portraits(stage: Stage, world: World, current: () => string): (id: string) => string {
  const cache = new Map<string, string>();
  const s = new Scene();
  s.background = new Color(0x101a33);
  s.environment = stage.scene.environment;
  const sun = new DirectionalLight(0xffffff, 2.4);
  sun.position.set(-1.5, 2.6, 3);
  s.add(sun, new HemisphereLight(0xcfe0ff, 0x26406a, 1.2));
  const m = world.ball.mesh.clone();
  m.position.set(0, 0, 0);
  m.rotation.set(0.35, 0.5, 0.1);
  s.add(m);
  const cam = new PerspectiveCamera(14, 1, 0.1, 5);
  cam.position.z = 0.93;
  const draw = () => {
    const r = stage.renderer;
    r.setRenderTarget(null);
    r.setPixelRatio(1);
    r.setSize(160, 160, false);
    for (const b of BALLS) {
      world.ball.dress(b);
      r.render(s, cam);
      cache.set(b.id, r.domElement.toDataURL('image/webp', 0.9));
    }
    world.dress(BALLS.find((b) => b.id === current())!);
    stage.resize();
  };
  return (id) => {
    if (!cache.size) draw();
    return cache.get(id)!;
  };
}

async function boot(): Promise<void> {
  const saved = load();
  const sound = new Sound(saved.muted);
  const hud = new Hud();
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let stage: Stage;
  try {
    stage = new Stage($<HTMLCanvasElement>('stage'), guessQuality());
  } catch (e) {
    console.error(e);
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
  const skin = () => BALLS.find((b) => b.id === saved.ball)!;
  world.dress(skin());

  /** Bu oyunda görevlerden kazanılan deneyim */
  let bonusXp = 0;
  const addXp = (n: number) => {
    const before = levelOf(saved.xp).level;
    saved.xp += n;
    const now = levelOf(saved.xp).level;
    if (now === before) return;
    const ball = BALLS.filter((b) => b.level > before && b.level <= now).pop();
    hud.toast(`Seviye ${now}`, ball ? `${ball.name} top açıldı` : 'Böyle devam');
    sound.fanfare();
  };
  /** Oyunu deftere geçirir: rekor ve deneyim */
  const settle = (): { record: boolean; best: number; gained: number } => {
    const best = saved.best[game.mode];
    if (!game.results.length) return { record: false, best, gained: 0 };
    const gained = Math.round(game.total / 10);
    saved.games++;
    saved.best[game.mode] = Math.max(best, game.total);
    addXp(gained);
    save(saved);
    return { record: game.total > best, best, gained: gained + bonusXp };
  };

  const game: Game = new Game({
    phase: (p) => hud.phase(p),
    setup: (s) => {
      world.setSetup(s);
      hud.setup(s, game);
      world.scoreboard(int(game.total), game.mode === 'sonsuz' ? `${s.index + 1}. FRİKİK` : `PUAN · ${s.index + 1}/10`);
      sound.whistle();
    },
    shot: (f) => {
      world.shoot(f);
      if (!saved.drawn) {
        saved.drawn = true;
        save(saved);
      }
    },
    touch: (q) => {
      hud.touch(q, game.tapped);
      if (q === 'tam') {
        sound.chime(4);
        buzz(35);
        // Öğretme, ilk tam vuruşla biter
        if (!saved.struck) {
          saved.struck = true;
          save(saved);
        }
      }
    },
    hit: (e, replay) => {
      sound.hit(e.type, replay ? e.speed * 0.55 : e.speed);
      world.impact(e, replay, game.fire, e.type === 'kick' && game.touch === 'tam');
      if (!replay) buzz(e.type === 'kick' ? (game.touch === 'tam' ? 30 : 14) : e.type === 'post' ? 45 : e.type === 'goal' ? [30, 50, 70] : 0);
    },
    result: (r) => {
      const f = r.flight;
      const goal = f.outcome === 'goal';
      const n = hud.result(r, game);
      if (goal) world.celebrate(r.score.bonuses.some((b) => b.id === 'hedef'));
      else world.cheer(0.2);
      for (let i = 0; goal && i < n; i++) setTimeout(() => sound.chime(i), 160 + i * 110);
      world.scoreboard(goal ? (r.topCorner ? 'DOKSAN!' : 'GOL!') : int(game.total), goal ? `+${int(r.score.total)} PUAN` : 'PUAN');
      if (f.outcome === 'saved' || (f.outcome === 'wide' && Math.abs(f.crossing?.x ?? 9) < 4.6) || (f.outcome === 'over' && (f.crossing?.y ?? 9) < 3.4)) sound.gasp();
      if (f.bent > 1) saved.bent = true;
      for (const m of trackMissions(saved.missions, r, game.streak, game.total)) {
        bonusXp += m.xp;
        hud.missionDone(m);
        addXp(m.xp);
      }
      save(saved);
    },
    replay: (f) => world.startReplay(f),
    over: () => {
      const s = settle();
      hud.over(game, s.record, s.best, s.gained, saved);
      world.cheer(s.record ? 0.9 : 0.25);
      if (s.record) sound.fanfare();
    },
  });
  world.setSetup(game.setup);

  const boxes = ['pauseBox', 'helpBox', 'ballsBox'].map((id) => $<HTMLDialogElement>(id));
  const [pauseBox, helpBox, ballsBox] = boxes as [HTMLDialogElement, HTMLDialogElement, HTMLDialogElement];
  const blocked = () => boxes.some((b) => b.open);
  const setKind = (k: Kind) => {
    game.kind = k;
    hud.kind(k);
  };
  hud.kinds((k) => {
    sound.unlock();
    setKind(k);
    (document.activeElement as HTMLElement | null)?.blur();
  });
  setKind(game.kind);
  const controls = bindControls(game, world, { gesture: () => sound.unlock(), blocked, kind: setKind });

  /** Biten görevlerin yerine yenileri gelir. */
  const renew = () => {
    saved.missions = saved.missions.filter((m) => m.done < missionOf(m).goal);
    saved.nextMission = fillMissions(saved.missions, saved.nextMission);
    save(saved);
  };
  const toMenu = () => {
    renew();
    game.toMenu();
    hud.menu(saved);
    world.scoreboard('9.15', 'FRİKİK GECESİ');
  };
  const click = (id: string, f: () => void) =>
    $(id).addEventListener('click', () => {
      sound.unlock();
      f();
      (document.activeElement as HTMLElement | null)?.blur();
    });
  const start = (mode: Mode) => {
    renew();
    bonusXp = 0;
    if (mode === 'gunluk' && saved.day !== today()) {
      saved.day = today();
      saved.best.gunluk = 0;
    }
    hud.begin();
    game.start(mode, mode === 'gunluk' ? daySeed(today()) : undefined);
  };
  click('play', () => start('sonsuz'));
  click('playOn', () => start('on'));
  click('playDay', () => start('gunluk'));
  click('again', () => start(game.mode));
  click('home', toMenu);
  const open = (d: HTMLDialogElement) => {
    d.showModal();
    // Odak alttaki düğmeye gider ve kısa ekranda pencereyi aşağı kaydırır
    d.scrollTop = 0;
  };
  click('help', () => open(helpBox));
  click('helpClose', () => helpBox.close());
  const portrait = portraits(stage, world, () => saved.ball);
  const fillShelf = () =>
    hud.shelf(saved, portrait, (id) => {
      saved.ball = id;
      save(saved);
      world.dress(skin());
      fillShelf();
    });
  click('balls', () => {
    fillShelf();
    open(ballsBox);
  });
  click('ballsClose', () => ballsBox.close());
  click('share', () => {
    const name = { sonsuz: 'Sonsuz', on: 'On atış', gunluk: `Günün maçı ${new Date().toLocaleDateString('tr-TR')}` }[game.mode];
    const marks = game.results.slice(-20).map((r) => (r.flight.outcome !== 'goal' ? '❌' : r.topCorner ? '🎯' : '⚽')).join('');
    const text = `9.15 · ${name}\n${int(game.total)} puan, ${game.goals} gol\n${marks}`;
    const url = location.origin + location.pathname;
    if (navigator.share) void navigator.share({ text, url }).catch(() => {});
    else
      void navigator.clipboard.writeText(`${text}\n${url}`).then(
        () => hud.toast('Panoya kopyalandı', 'İstediğin yere yapıştır'),
        () => hud.toast('Kopyalanamadı', 'Tarayıcı panoya izin vermedi'),
      );
  });
  const pause = () => {
    if (game.phase === 'menu' || game.phase === 'over' || blocked()) return;
    game.bend(false);
    open(pauseBox);
  };
  click('pause', pause);
  click('resume', () => pauseBox.close());
  click('quit', () => {
    pauseBox.close();
    settle();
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
  const resize = () => {
    stage.resize();
    world.resize();
  };
  addEventListener('resize', resize);
  world.resize();
  $('stage').addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    location.reload();
  });

  let clock = 0;
  let bending = false;
  const step = (dt: number) => {
    const d = blocked() ? 0 : dt;
    controls(d);
    game.teach = !saved.struck;
    const s = game.update(d);
    clock += s;
    world.update(game, d, s, clock);
    hud.frame(game, d, world.ballOnScreen());
    if (bending !== game.bending) {
      bending = game.bending;
      sound.slow(bending);
      if (bending) buzz(12);
    }
    const playing = game.phase !== 'menu' && game.phase !== 'over' && !blocked();
    sound.drums(game.streak, playing);
    // İlk vuruşta ya da oyuncu durakladığında çizmeyi, sonraki uçuşlarda bükmeyi öğretir
    hud.lesson(game.phase === 'aim' && !game.stroke && (!saved.drawn || game.age > 3.5) ? 'draw' : game.phase === 'run' && game.teach && !game.touch ? 'strike' : game.phase === 'flight' && !saved.bent && !bending && game.t > 0.22 && game.t < 0.9 && !game.flight!.events.some((e) => e.type === 'goal') ? 'bend' : null);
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
    // Uçuş sabit adımlarla ilerlediği için uzun kare sonucu bozmaz; yavaş telefonda da tempo gerçek zamanlı kalır
    step(Math.min(ms / 1000, 0.12));
    stage.render(ms / 1000);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  if (import.meta.env.DEV)
    Object.assign(window, {
      oyun: {
        game, world, stage, saved,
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
