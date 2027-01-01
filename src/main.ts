import './style.css';
import { ACTS, danceOf } from './actors/party';
import { Sound } from './core/audio';
import { Game, type Mode } from './core/game';
import { daySeed, shotsIn } from './core/rules';
import { repairLook, unlocksAt } from './core/locker';
import { BALLS, fillMissions, levelOf, missionOf, trackMissions } from './core/progress';
import { keyOf, LINES, Spiker, WORN } from './core/spiker';
import { load, loadAlbum, loadHeard, save, today } from './core/storage';
import { joinStreak } from './core/streak';
import { kmh, multFor } from './core/scoring';
import { bindControls } from './input/controls';
import { Assets } from './scene/assets';
import { portraits } from './scene/portrait';
import { guessQuality } from './scene/quality';
import { SHOW_END, SHOW_TAIL, STEPS } from './scene/show';
import { Stage } from './scene/stage';
import { World } from './scene/world';
import { Cloud } from './net/cloud';
import { HOME, move } from './net/move';
import { Online } from './net/online';
import { ShareCard } from './ui/card';
import { Hud } from './ui/hud';
import { LockerUi } from './ui/locker';
import { OnlineUi } from './ui/online';
import { fastest, int, MODES, placeOf } from './ui/text';

/** Ses paketinin özeti: yeni sözler gelince telefon eskisini önbellekten çalmasın */
declare const __SES__: string;
/** Derlendiği an */
declare const __SURUM__: string;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

function fail(text: string): void {
  $('loadText').textContent = text;
}

/** Destekleyen telefonlarda kısa titreşim */
function buzz(pattern: number | number[]): void {
  navigator.vibrate?.(pattern);
}

async function boot(): Promise<void> {
  await move();
  const saved = load();
  const sound = new Sound(saved.muted);
  const hud = new Hud();
  const heard = loadHeard(WORN.flatMap((c) => LINES[c].map(keyOf)));
  const spiker = new Spiker(sound, (t) => hud.subtitle(t), saved.spiker, Math.random, heard);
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
  const world = new World(stage, assets, calm, loadAlbum(WORN.slice(0, 6)));
  world.beat = (b) => sound.drum(b);
  const skin = () => BALLS.find((b) => b.id === saved.ball)!;
  /** Formayı, kramponu ve görünüşü sahnedeki oyuncuya giydirir. */
  const wear = (full = true) => world.wear(saved.look, saved.name, full);
  world.dress(skin());
  if (!['dalgali', 'kel'].includes(saved.look.hair)) await assets.loadWigs(stage.renderer).catch(console.error);
  wear();

  /** Bu oyunda görevlerden kazanılan deneyim */
  let bonusXp = 0;
  const addXp = (n: number) => {
    const before = levelOf(saved.xp).level;
    saved.xp += n;
    const now = levelOf(saved.xp).level;
    if (now === before) return;
    const won = Array.from({ length: now - before }, (_, i) => unlocksAt(before + 1 + i)).flat();
    hud.toast(`Seviye ${now}`, won.length ? `Açıldı: ${won.slice(0, 3).join(', ')}` : 'Böyle devam');
    sound.fanfare();
  };
  /** Bu oyun günün ilk oyunu */
  let firstToday = false;
  /** Hangi modda olursa olsun oyuna girmek günü seriye ekler */
  const attend = (): void => {
    const day = today();
    firstToday = saved.streak.last !== day;
    if (!firstToday) return;
    saved.streak = joinStreak(saved.streak, { from: day, last: day });
    save(saved);
  };
  /** Oyunu deftere geçirir: rekor ve deneyim */
  const settle = (): { record: boolean; best: number; gained: number } => {
    const duel = game.mode === 'duello';
    const best = saved.best[game.mode];
    if (!game.results.length) return { record: false, best, gained: 0 };
    const gained = Math.round(game.total / 5);
    saved.games++;
    // Düellonun rekoru yoktur, geçilecek olan rakiptir
    if (!duel) saved.best[game.mode] = Math.max(best, game.total);
    addXp(gained);
    save(saved);
    return { record: !duel && game.total > best, best, gained: gained + bonusXp };
  };

  const game: Game = new Game({
    phase: (p) => hud.phase(p),
    setup: (s) => {
      world.setSetup(s, multFor(game.who.chain + 1), game.mine, game.mode === 'duello' && game.kick % 2 === 1);
      hud.setup(s, game);
      if (game.mine) spiker.setup(game);
      world.scoreboard(int(game.total), shotsIn(game.mode) < Infinity ? `PUAN · ${s.index + 1}/${shotsIn(game.mode)}` : `${s.index + 1}. FRİKİK`);
      // Süreli oyunda düdük her atışta çalmaz, tempoyu bölmesin; düelloda sıranın geldiğini söyler
      if (game.mine && (game.mode !== 'sure' || !s.index)) sound.whistle();
      if (game.mode === 'duello' && game.mine) buzz(40);
      // Fiskeyi öğrenene, ikinci atışında bir kez söylenir
      if (saved.drawn && !saved.turned && game.mine && s.index === 1 && game.mode !== 'sure') {
        saved.turned = true;
        save(saved);
        hud.toast('Açını değiştir', 'Topun uzağından yana kaydır');
      }
    },
    shot: (f) => {
      world.shoot(f, game.age);
      sound.swing(f.strike.power);
      if (!saved.drawn && game.mine) {
        saved.drawn = true;
        save(saved);
      }
    },
    hit: (e, replay) => {
      sound.hit(e.type, replay ? e.speed * 0.55 : e.speed);
      world.impact(e, replay, game.fire);
      if (e.type === 'kick' && !replay) hud.radar(kmh(game.flight!), game.flight!.strike.power);
      if (!replay && game.mine) buzz(e.type === 'kick' ? Math.round(12 + 30 * game.flight!.strike.power) : e.type === 'post' ? 45 : e.type === 'goal' ? [30, 50, 70] : 0);
    },
    result: (r) => {
      const f = r.flight;
      const goal = f.outcome === 'goal';
      const n = hud.result(r, game);
      if (goal) world.celebrate(r.score.bonuses.some((b) => b.id === 'hedef'));
      else world.cheer(0.2);
      for (let i = 0; goal && i < n; i++) setTimeout(() => sound.chime(i, game.who.streak), 90 + i * 85);
      if (f.outcome === 'saved' || (f.outcome === 'wide' && Math.abs(f.crossing?.x ?? 9) < 4.6) || (f.outcome === 'over' && (f.crossing?.y ?? 9) < 3.4)) sound.gasp();
      world.scoreboard(goal ? (r.topCorner ? 'DOKSAN!' : 'GOL!') : int(game.total), goal ? `+${int(r.score.total)} PUAN` : 'PUAN');
      // Rakibin vuruşu ne görev sayılır ne de spikere iş çıkarır
      if (!game.mine) return;
      const passed = hud.record(game.total);
      const record = passed && game.mode !== 'duello';
      const act = goal && game.mode !== 'sure' ? world.act : null;
      game.encore = (act && ACTS[act].extra) || 0;
      spiker.result(r, game, record, danceOf(act));
      if (passed) {
        if (record) hud.toast('Yeni rekor!', 'Bundan sonrası bonus');
        else hud.toast('Öne geçtin!', 'Farkı aç');
        sound.fanfare();
      }
      for (const m of trackMissions(saved.missions, r, game.streak, game.total)) {
        bonusXp += m.xp;
        hud.missionDone(m);
        addXp(m.xp);
      }
      save(saved);
    },
    replay: (f) => world.startReplay(f),
    kick: (n, shot) => net.kicked(n, shot),
    pass: () => hud.passed(game),
    over: () => {
      const s = settle();
      hud.over(game, s.record, s.best, s.gained, saved, firstToday);
      void net.over(s.record);
      void cloud.sync();
      world.cheer(s.record ? 0.9 : 0.25);
      spiker.over(s.record, net.tease);
      if (s.record) sound.fanfare();
    },
  });
  world.setSetup(game.setup, multFor(1));

  const [pauseBox, helpBox, moreBox, settingsBox, shareBox] = ['pauseBox', 'helpBox', 'moreBox', 'settingsBox', 'shareBox'].map((id) => $<HTMLDialogElement>(id)) as [HTMLDialogElement, HTMLDialogElement, HTMLDialogElement, HTMLDialogElement, HTMLDialogElement];
  const open = (d: HTMLDialogElement) => {
    d.showModal();
    // Odak alttaki düğmeye gider ve kısa ekranda pencereyi aşağı kaydırır
    d.scrollTop = 0;
  };
  const send = (text: string, url: string) => {
    if (navigator.share) void navigator.share({ text, url }).catch(() => {});
    else
      void navigator.clipboard.writeText(`${text}\n${url}`).then(
        () => hud.toast('Panoya kopyalandı', 'İstediğin yere yapıştır'),
        () => hud.toast('Kopyalanamadı', 'Tarayıcı panoya izin vermedi'),
      );
  };
  const card = new ShareCard(open, send);
  const online = new Online(import.meta.env.VITE_SUPABASE_URL ?? '', import.meta.env.VITE_SUPABASE_KEY ?? '');
  /** Hesaptan gelen kıyafet oyunun ortasında değil, menüye dönünce giyilir. */
  let arrived = false;
  const arrive = () => {
    arrived = game.phase !== 'menu';
    if (arrived) return;
    if (locker.active) locker.refresh();
    else {
      hud.menu(saved);
      locker.news();
    }
    world.dress(skin());
    wear();
    if (!['dalgali', 'kel'].includes(saved.look.hair)) void assets.loadWigs(stage.renderer).then(() => wear()).catch(console.error);
  };
  const cloud = new Cloud(online, saved, () => save(saved), arrive);
  const net: OnlineUi = new OnlineUi(game, online, saved, hud, {
    open,
    sync: () => cloud.sync(),
    changed: arrive,
    share: send,
    save: () => {
      save(saved);
      // Takma ad değiştiyse formanın sırtı da değişir
      wear();
      locker.refresh();
    },
    meet: (r, rival) => {
      // Çağrı soyunma odasındayken kabul edilmiş olabilir
      if (locker.active) locker.close();
      const look = repairLook(r.look, Infinity);
      const name = rival === r.rival ? rival : '';
      world.invite(look, name);
      if (['dalgali', 'kel'].includes(look.hair) || assets.model('hair')) return;
      // Saçı daha inmediyse gelince takılır
      void assets.loadWigs(stage.renderer).then(() => world.invited && world.invite(look, name)).catch(console.error);
    },
    play: (r, rival) => {
      renew();
      bonusXp = 0;
      sound.unlock();
      attend();
      hud.begin(0, rival);
      game.start('duello', r.seed, r.first);
      net.begin(today());
    },
  });
  const locker: LockerUi = new LockerUi(saved, {
    change: () => {
      saved.chosen = true;
      save(saved);
      wear(false);
      world.dress(skin());
    },
    look: (at, spin) => world.lookAt(at, spin),
    portrait: portraits(stage),
    ao: () => assets.kitAo,
    wigs: () => assets.loadWigs(stage.renderer),
    rename: online.enabled ? () => net.rename() : null,
    closed: () => {
      save(saved);
      wear();
      hud.menu(saved);
      $('menu').hidden = false;
      void cloud.sync();
    },
    toast: (a, b) => hud.toast(a, b),
  });
  const boxes = [pauseBox, helpBox, moreBox, settingsBox, shareBox, ...net.boxes];
  const blocked = () => boxes.some((b) => b.open);
  const controls = bindControls(game, world, { gesture: () => sound.unlock(), blocked, early: () => {
    hud.early();
    buzz([30, 40, 30]);
  } });

  /** Biten görevlerin yerine yenileri gelir. */
  const renew = () => {
    saved.missions = saved.missions.filter((m) => m.done < missionOf(m).goal);
    saved.nextMission = fillMissions(saved.missions, saved.nextMission);
    save(saved);
  };
  const toMenu = () => {
    renew();
    spiker.stop();
    game.toMenu();
    world.dismiss();
    online.drop();
    hud.menu(saved);
    net.news();
    locker.news();
    world.scoreboard('9.15', 'FRİKİK GECESİ');
    if (arrived) arrive();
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
    attend();
    world.dismiss();
    hud.begin(saved.best[mode]);
    game.start(mode, mode === 'gunluk' ? daySeed(today()) : undefined);
    net.begin(today());
  };
  click('play', () => start('sonsuz'));
  const startFrom = (mode: Mode) => {
    moreBox.close();
    start(mode);
  };
  click('playSure', () => startFrom('sure'));
  click('playDay', () => startFrom('gunluk'));
  click('more', () => open(moreBox));
  click('moreClose', () => moreBox.close());
  click('settings', () => {
    const all = Object.values(LINES).flat().map(keyOf);
    $('about').textContent = `Duyduğun söz: ${all.filter((k) => heard.has(k)).length} / ${all.length} · Sürüm ${__SURUM__}`;
    open(settingsBox);
  });
  click('settingsClose', () => settingsBox.close());
  click('again', () => net.again() || start(game.mode));
  click('home', toMenu);
  click('help', () => open(helpBox));
  click('helpClose', () => helpBox.close());
  click('player', () => locker.open());
  click('share', () => {
    if (game.mode === 'duello') return net.openDuels();
    const marks = game.results.slice(-20).map((r) => (r.flight.outcome !== 'goal' ? '❌' : r.topCorner ? '🎯' : '⚽')).join('');
    const text = `9.15 · ${MODES[game.mode]}\n${int(game.total)} puan, ${game.goals} gol\n${marks}\nGeçebilir misin?`;
    void card.show({
      name: saved.name, mode: MODES[game.mode], total: int(game.total), foot: placeOf(game.mode, net.rank, 'sıradayım'),
      stats: [[`${game.goals}/${game.results.length}`, 'gol'], [int(game.topStreak), 'en uzun seri'], [int(fastest(game.results)), 'en sert gol, km/s']],
    }, text, HOME);
  });
  /** Düello iki kişiliktir, beklemeye alınamaz: pencere açıkken de sürer. */
  const live = () => game.mode === 'duello' && game.phase !== 'menu' && game.phase !== 'over';
  const pause = () => {
    if (game.phase === 'menu' || game.phase === 'over' || blocked()) return;
    game.draw(null);
    $('pauseTitle').textContent = live() ? 'Maç sürüyor' : 'Duraklatıldı';
    $('quit').textContent = live() ? 'Maçı bırak, rakip kazansın' : 'Oyunu bitir';
    open(pauseBox);
  };
  click('pause', pause);
  click('resume', () => pauseBox.close());
  click('quit', () => {
    pauseBox.close();
    settle();
    net.quit();
    toMenu();
    void cloud.sync();
  });
  addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && !blocked()) {
      e.preventDefault();
      pause();
    }
  });
  for (const b of document.querySelectorAll('[data-sound]'))
    b.addEventListener('click', () => {
      saved.muted = !saved.muted;
      // Sesi açmak isteyen onu duymuyor demektir: motor baştan kurulur
      sound.unlock(!saved.muted);
      sound.setMuted(saved.muted);
      hud.sound(saved.muted);
      save(saved);
    });
  hud.sound(saved.muted);
  for (const b of document.querySelectorAll('[data-spiker]'))
    b.addEventListener('click', () => {
      saved.spiker = spiker.on = !saved.spiker;
      if (!spiker.on) spiker.stop();
      hud.spikerOn(spiker.on);
      save(saved);
    });
  hud.spikerOn(saved.spiker);
  // Vuruş parmak kaydırmaktır, tıklama sayılmaz; kesilen ses parmak kalkınca da açılsın
  for (const e of ['touchend', 'pointerup', 'keydown'] as const) addEventListener(e, () => sound.unlock(), { capture: true, passive: true });
  addEventListener('pageshow', () => sound.suspend(false));
  document.addEventListener('visibilitychange', () => {
    sound.suspend(document.hidden);
    if (document.hidden && !live()) pause();
    else if (document.hidden) game.draw(null);
    // Öteki telefonda kazanılanlar oyuna dönünce gelir
    else if (game.phase === 'menu') {
      void cloud.sync();
      void renewPage();
    }
  });
  /** Ana ekrandan açılan oyun günlerce bellekte kalabilir: menüye dönüldüğünde yeni sürüm varsa sayfa yenilenir. */
  let asked = Date.now();
  const renewPage = async () => {
    if (import.meta.env.DEV || Date.now() - asked < 60000) return;
    asked = Date.now();
    try {
      const page = await (await fetch(location.pathname, { cache: 'no-store' })).text();
      const mine = document.querySelector<HTMLScriptElement>('script[type=module][src]')?.getAttribute('src');
      if (mine && page.includes('id="stage"') && !page.includes(mine) && game.phase === 'menu' && !blocked() && !locker.active) location.reload();
    } catch {
      /* bağlantı yoksa eldeki sürümle sürer */
    }
  };
  /** Son çizilen karenin anı */
  let drawn = 0;
  const resize = () => {
    stage.resize();
    world.resize();
    drawn = 0;
  };
  addEventListener('resize', resize);
  world.resize();
  /** Kareler kendiliğinden akmaz: ekran kartı düştü ya da test zamanı elle ilerletiyor */
  let halted = false;
  $('stage').addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    // Ekran kartı sürekli düşüyorsa sayfa sonsuza dek yenilenip durmasın
    const again = performance.now() < 15000 && (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'reload';
    if (again) {
      halted = true;
      $('load').classList.remove('done');
      return fail('Telefonun görüntüsü durdu. Öteki uygulamaları kapatıp sayfayı yenile.');
    }
    if (!document.hidden) return location.reload();
    document.addEventListener('visibilitychange', () => location.reload(), { once: true });
  });

  let clock = 0;
  let slow = false;
  /** Açılış gösterisinin saniyesi; -1 başlamadı ya da bitti */
  let opening = -1;
  const step = (dt: number) => {
    const d = blocked() && !live() ? 0 : dt;
    controls(d);
    if (opening >= 0) show(opening + dt);
    const s = game.update(d);
    clock += s;
    world.update(game, d, s, clock);
    hud.frame(game, d);
    if (hud.clock(game)) sound.tick(game.clock <= 1);
    if (hud.turn(game)) sound.tick(game.turn <= 1);
    if (slow !== game.dramatic) {
      slow = game.dramatic;
      sound.slow(slow);
    }
    const playing = game.phase !== 'menu' && game.phase !== 'over' && !blocked();
    sound.drums(game.streak, playing);
    sound.watch();
    spiker.update(dt, playing && game.ready && !game.armed && !game.strike);
    // İlk vuruşta ya da oyuncu durakladığında fiskeyi gösterir
    hud.lesson(game.ready && !game.armed && (!saved.drawn || game.age > 4), world.orbit ? world.ballOnScreen().x : undefined);
  };
  /** Yazı değiştiği anda stattaki olay da başlar. */
  const show = (s: number) => {
    const i = STEPS.findLastIndex((x) => s >= x.at);
    if (s < SHOW_END && $('loadText').textContent !== STEPS[i]!.text) {
      $('loadText').textContent = STEPS[i]!.text;
      $('loadText').getAnimations().forEach((a) => (a.currentTime = 0));
      world.scoreboard(STEPS[i]!.board[0], STEPS[i]!.board[1]);
    }
    $('loadBar').style.transform = `scaleX(${Math.min(1, s / SHOW_END)})`;
    if (opening < SHOW_END && s >= SHOW_END) enter();
    // Oyun başladıysa sahne beklemeden yerine oturur
    const on = game.phase === 'menu' && s < SHOW_TAIL;
    world.opening(on ? s : null);
    opening = on ? s : -1;
  };
  /** Açılış perdesi kalkınca tarayıcının çubuğu da geceye döner. */
  const lift = () => document.querySelector('meta[name=theme-color]')!.setAttribute('content', '#060b18');
  /** Menü gelir. */
  const enter = () => {
    toMenu();
    $('load').classList.add('done');
    lift();
    if (!online.enabled) return;
    const q = new URLSearchParams(location.search);
    const [duel, code] = [q.get('d'), q.get('code')];
    const gaveUp = q.has('error') || location.hash.includes('error=');
    if (duel || code || gaveUp || q.has('skor')) history.replaceState(null, '', location.pathname);
    if (code || gaveUp) void net.signedIn(code);
    // Arkadaşın gönderdiği link doğrudan düelloyu açar
    if (duel) void net.showDuel(duel);
  };
  const skip = () => {
    if (opening < 0 || opening >= SHOW_END) return;
    show(SHOW_TAIL);
  };
  $('load').addEventListener('pointerdown', skip);
  addEventListener('keydown', (e) => {
    if (opening < 0 || opening >= SHOW_END) return;
    e.preventDefault();
    skip();
  });

  // Gölgelendiriciler ilk kareden önce derlenir, oyun başında takılma olmaz
  step(0);
  await stage.warm();
  stage.render();
  // Giriş sayfasından dönen oyuncu açılış gösterisini az önce gördü
  if (calm || /[?&#](code|error)=/.test(location.href)) enter();
  else {
    // Hızlı açılan telefonda logo yarım kalmasın
    await new Promise((r) => setTimeout(r, 1250 - performance.now()));
    $('load').classList.add('show');
    lift();
    show(0);
  }

  let last = performance.now();
  /** Sahne ne zamandır bir pencerenin arkasında duruyor, ms */
  let idle = 0;
  const loop = (now: number) => {
    if (halted) return;
    // rAF zamanı performance.now()'dan önce olabilir; eksi süre kamerayı kaçırır
    const ms = Math.max(0, now - last);
    last = now;
    // Uçuş sabit adımlarla ilerlediği için uzun kare sonucu bozmaz; yavaş telefonda da tempo gerçek zamanlı kalır
    step(Math.min(ms / 1000, 0.12));
    idle = blocked() && !live() && opening < 0 ? idle + ms : 0;
    // Duran sahneyi durmadan çizip pencerenin arkasında yeniden bulanıklaştırmak telefonu boşuna ısıtır
    if (idle < 500 || now - drawn > 1000) {
      // Kısa süren sevinç sahnesi bütün oyunun netliğini düşürmesin
      if (!idle && !game.party) stage.adapt(ms);
      stage.render(ms / 1000);
      drawn = now;
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  // Spiker oyunun açılmasını bekletmez
  sound.loadSpeech(`${import.meta.env.BASE_URL}assets/spiker.bin?v=${__SES__}`).catch(console.error);

  if (import.meta.env.DEV)
    Object.assign(window, {
      oyun: {
        game, world, stage, hud, saved, spiker, sound, online, opening: () => opening,
        /** Testler için: zamanı elle ilerletir */
        advance(seconds: number, render = true) {
          halted = true;
          for (let t = 0; t < seconds; t += 1 / 60) step(1 / 60);
          if (render) stage.render();
        },
      },
    });
}

void boot();
