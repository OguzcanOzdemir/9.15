import { LIVES, type Game, type Phase, type ShotResult } from '../core/game';
import { BALLS, levelOf, missionOf, type MissionSpec } from '../core/progress';
import { FIRE, kmh, multFor } from '../core/scoring';
import type { Saved } from '../core/storage';
import { canTap, KINDS, ringAt, RUNUP, TAP_AT, windowOf } from '../core/strike';
import { SHOTS_PER_GAME, type Setup } from '../physics/setup';
import type { Kind, Touch } from '../physics/shot';
import { advice, BONUS, dec, int, missCall, TOUCH, twistBadge } from './text';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const all = (q: string) => document.querySelectorAll<HTMLElement>(q);
const SOUND_ON = '<svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 19V5L7.5 9.5zM15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/></svg>';
const SOUND_OFF = '<svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 19V5L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5"/></svg>';

function el(tag: string, text = '', cls = ''): HTMLElement {
  const e = document.createElement(tag);
  e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

export type Lesson = 'draw' | 'strike' | 'bend' | null;
const LESSONS = { draw: 'Toptan kaleye çiz ve bırak', strike: 'Halka topa oturunca dokun', bend: 'Ekrana basılı tut, kaydırıp topu bük' };
/** Türlerin yandan görünen yolu */
const PATHS: Record<Kind, string> = { plase: 'M4 19C14 21 24 14 29 5', fuze: 'M4 17L30 7M4 11l9-3.500M8 21l9-3.500', yaprak: 'M4 20C10 2 21 0 28 19' };

/** HTML arayüzü. Oyunun durumunu yalnızca okur. */
export class Hud {
  private shownTotal = 0;
  private last = '';
  /** Dokunuştan sonra halkanın kaldığı büyüklük */
  private frozen = 1;

  /** Vuruş türü düğmeleri */
  kinds(pick: (k: Kind) => void): void {
    $('kinds').replaceChildren(
      ...Object.values(KINDS).map((k) => {
        const b = el('button') as HTMLButtonElement;
        b.dataset.kind = k.id;
        b.innerHTML = `<svg viewBox="0 0 34 24" aria-hidden="true"><path d="${PATHS[k.id]}"/></svg>`;
        b.append(el('b', k.name), el('small', k.hint));
        b.addEventListener('click', () => pick(k.id));
        return b;
      }),
    );
  }

  kind(k: Kind): void {
    for (const b of all('#kinds button')) b.setAttribute('aria-pressed', String(b.dataset.kind === k));
  }

  /** Dokunuşun sonucu halkanın üstünde kalır. */
  touch(q: Touch, t: number | null): void {
    this.frozen = ringAt(t ?? 0);
    const r = $('ring');
    r.dataset.touch = q;
    $('ringWord').textContent = t === null ? 'Vurmadın' : TOUCH[q];
  }

  /** Topun çevresinde kapanan halka; yeşil bant tam vuruş aralığıdır. */
  private ring(game: Game, ball: { x: number; y: number; r: number }): void {
    const r = $('ring');
    const on = game.phase === 'run' || (game.phase === 'flight' && game.t < 0.22);
    if (r.hidden === on) r.hidden = !on;
    if (!on) return;
    if (game.phase === 'run') {
      if (!game.touch) delete r.dataset.touch;
      const size = Math.max(40, ball.r * 1.7);
      const band = size * (ringAt(TAP_AT - windowOf(game.stroke?.kind ?? 'plase', game.setup.skill)) - 1) * 2;
      r.style.cssText = `--x:${ball.x.toFixed(1)}px;--y:${ball.y.toFixed(1)}px;--r:${size.toFixed(1)}px;--w:${band.toFixed(1)}px`;
      const s = game.touch ? this.frozen : ringAt(Math.max(-RUNUP, game.t));
      r.style.setProperty('--s', s.toFixed(3));
      r.toggleAttribute('data-live', !game.touch && canTap(game.t));
    }
  }

  phase(p: Phase): void {
    document.body.dataset.phase = p;
    $('menu').hidden = p !== 'menu';
    $('over').hidden = p !== 'over';
    $('slow').hidden = p !== 'replay';
    if (p !== 'flight') $('call').hidden = true;
  }

  sound(muted: boolean): void {
    for (const b of all('[data-sound]')) {
      if (b.classList.contains('icon')) b.innerHTML = muted ? SOUND_OFF : SOUND_ON;
      else b.textContent = muted ? 'Sesi aç' : 'Sesi kapat';
      b.setAttribute('aria-label', muted ? 'Sesi aç' : 'Sesi kapat');
    }
  }

  /** Menüdeki rekorlar, seviye ve görevler */
  menu(s: Saved): void {
    const best = (n: number, none: string) => (n ? `Rekor ${int(n)}` : none);
    $('bestSonsuz').textContent = best(s.best.sonsuz, 'Üç can');
    $('bestOn').textContent = best(s.best.on, 'Rekorunu kur');
    $('bestDay').textContent = best(s.best.gunluk, 'Bugün oynanmadı');
    this.progress(s);
  }

  progress(s: Saved): void {
    const l = levelOf(s.xp);
    for (const e of all('[data-level]')) e.textContent = `Seviye ${l.level}`;
    // Çubuk her açılışta dolarak gelir
    requestAnimationFrame(() => requestAnimationFrame(() => all('[data-xp]').forEach((e) => (e.style.transform = `scaleX(${l.into / l.need})`))));
    for (const box of all('[data-missions]'))
      box.replaceChildren(
        ...s.missions.map((m) => {
          const spec = missionOf(m);
          const done = m.done >= spec.goal;
          const li = el('li', spec.text, done ? 'done' : '');
          const bar = el('i');
          bar.style.setProperty('--v', String(m.done / spec.goal));
          li.append(el('span', done ? `+${spec.xp} XP` : `${int(m.done)}/${int(spec.goal)}`), bar);
          return li;
        }),
      );
  }

  begin(): void {
    this.shownTotal = 0;
    $('toasts').replaceChildren();
  }

  setup(s: Setup, game: Game): void {
    this.status(game);
    const t = $('twist');
    const b = twistBadge(s);
    t.classList.remove('in');
    t.replaceChildren();
    if (!b) return;
    t.innerHTML = `<svg viewBox="0 0 24 24" style="--c:${b.color}">${b.icon}</svg>`;
    t.append(b.text);
    void t.offsetWidth; // canlandırmayı yeniden başlatır
    t.classList.add('in');
  }

  /** Canlar ya da atış noktaları ve çarpan */
  status(game: Game): void {
    const box = $('pips');
    const lives = game.mode === 'sonsuz';
    box.classList.toggle('lives', lives);
    box.setAttribute('aria-label', lives ? `${game.lives} can` : `${game.index + 1}. atış`);
    const n = lives ? LIVES : SHOTS_PER_GAME;
    while (box.children.length > n) box.lastChild!.remove();
    while (box.children.length < n) box.append(el('li'));
    [...box.children].forEach((p, i) => {
      const r = game.results[i];
      p.className = lives ? (i < game.lives ? '' : 'gone') : r ? (r.flight.outcome === 'goal' ? 'goal' : 'miss') : i === game.index ? 'now' : '';
    });
    const m = $('mult');
    // Sıradaki golün çarpanı gösterilir
    const next = multFor(game.streak + 1);
    m.hidden = game.streak < 1;
    m.textContent = `×${dec(next)}`;
    m.classList.toggle('fire', game.streak >= FIRE);
  }

  /** Dönen sayı: bu atışta kaç bonus sesi çalınacağı */
  result(r: ShotResult, game: Game): number {
    const { flight: f, score: s } = r;
    const goal = f.outcome === 'goal';
    const c = $('call');
    c.hidden = true;
    c.className = `call${goal ? ' goal' : ''}${game.streak >= FIRE ? ' fire' : ''}`;
    if (f.outcome === 'goal') {
      const has = (id: string) => s.bonuses.some((b) => b.id === id);
      $('callTitle').textContent = r.topCorner ? 'Doksan!' : has('alt') ? 'Alttan!' : has('hedef') ? 'Tam isabet!' : game.streak >= FIRE ? 'Alev alev!' : 'Gol!';
      $('callSub').textContent = `${kmh(f)} km/s, ${dec(f.setup.distance)} metreden`;
    } else {
      $('callTitle').textContent = missCall(f.outcome, f.crossing);
      $('callSub').textContent = advice(f.outcome, f.bent > 1, f.shot.low, game.touch, game.tapped !== null);
    }
    const rows: [string, string, boolean][] = s.bonuses.map((b) => [BONUS[b.id], `+${int(b.points)}`, false]);
    if (s.gold) rows.push(['Altın top', '×2', true]);
    if (s.mult > 1) rows.push([`${game.streak} gollük seri`, `×${dec(s.mult)}`, true]);
    if (r.life) rows.push(['Can', '+1', true]);
    $('callRows').replaceChildren(
      ...rows.map(([a, b, hot], i) => {
        const li = el('li', a, hot ? 'hot' : '');
        li.style.setProperty('--i', String(i));
        li.append(el('b', b));
        return li;
      }),
    );
    $('callSum').textContent = goal ? `+${int(s.total)}` : '';
    c.hidden = false;
    this.status(game);
    return rows.length;
  }

  over(game: Game, record: boolean, best: number, gained: number, saved: Saved): void {
    $('overTag').textContent = record ? 'Yeni rekor!' : best > game.total ? `Rekoruna ${int(best - game.total)} puan kaldı` : '';
    $('overTotal').textContent = int(game.total);
    $('overXp').textContent = gained ? `+${int(gained)} XP` : '';
    const row = (a: string, b: string) => {
      const d = el('div');
      d.append(el('dt', a), el('dd', b));
      return d;
    };
    const fast = Math.max(0, ...game.results.filter((r) => r.flight.outcome === 'goal').map((r) => kmh(r.flight)));
    $('overStats').replaceChildren(row('gol', `${game.goals}/${game.results.length}`), row('en uzun seri', int(game.topStreak)), row('en sert gol, km/s', fast ? int(fast) : '-'));
    this.progress(saved);
  }

  toast(title: string, text: string): void {
    const p = el('p');
    p.append(el('b', title), text);
    $('toasts').append(p);
    setTimeout(() => (p.style.opacity = '0'), 2600);
    setTimeout(() => p.remove(), 3000);
  }

  missionDone(m: MissionSpec): void {
    this.toast(`Görev tamam, +${m.xp} XP`, m.text);
  }

  lesson(l: Lesson): void {
    const c = $('coach');
    const text = l ? LESSONS[l] : '';
    if (c.hidden === !l && $('coachText').textContent === text) return;
    c.hidden = !l;
    c.classList.toggle('bend', l !== 'draw');
    $('coachText').textContent = text;
  }

  /** Top rafı; portrait her topun küçük resmini verir */
  shelf(saved: Saved, portrait: (id: string) => string, pick: (id: string) => void): void {
    const level = levelOf(saved.xp).level;
    $('shelf').replaceChildren(
      ...BALLS.map((b) => {
        const li = el('li');
        const btn = el('button') as HTMLButtonElement;
        const img = document.createElement('img');
        img.src = portrait(b.id);
        img.alt = '';
        btn.append(img, level >= b.level ? b.name : `Seviye ${b.level}`);
        btn.disabled = level < b.level;
        btn.setAttribute('aria-pressed', String(b.id === saved.ball));
        btn.addEventListener('click', () => pick(b.id));
        li.append(btn);
        return li;
      }),
    );
  }

  frame(game: Game, dt: number, ball: { x: number; y: number; r: number }): void {
    this.ring(game, ball);
    // Puan akarak artar
    if (this.shownTotal !== game.total) {
      const d = game.total - this.shownTotal;
      this.shownTotal = d < 3 ? game.total : this.shownTotal + Math.ceil(d * (1 - Math.exp(-dt * 7)));
      $('total').textContent = int(this.shownTotal);
    } else if (game.total === 0) $('total').textContent = '0';
    const drawing = game.phase === 'aim' && !!game.stroke && !!game.preview;
    const key = `${drawing}|${game.focus.toFixed(3)}|${game.bending}`;
    if (key === this.last) return;
    this.last = key;
    const body = document.body;
    body.toggleAttribute('data-draw', drawing);
    body.toggleAttribute('data-bend', game.bending);
    $('focus').style.setProperty('--v', game.focus.toFixed(3));
  }
}
