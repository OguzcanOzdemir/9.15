import { LIVES, type Game, type Phase, type ShotResult } from '../core/game';
import { BALLS, levelOf, missionOf, type MissionSpec } from '../core/progress';
import { FIRE, kmh, multFor } from '../core/scoring';
import type { Saved } from '../core/storage';
import { SHOTS_PER_GAME, targetAt, type Setup } from '../physics/setup';
import { advice, aimHint, BONUS, dec, int, missCall, twistBadge } from './text';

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

export type Lesson = 'draw' | 'bend' | null;

/** HTML arayüzü. Oyunun durumunu yalnızca okur. */
export class Hud {
  private shownTotal = 0;
  private last = '';

  constructor() {
    let d = '';
    for (let x = -3.6; x < 3.7; x += 0.4) d += `M${x.toFixed(1)} 0V-2.44`;
    for (let y = 0.4; y < 2.4; y += 0.4) d += `M-3.66 ${-y.toFixed(1)}H3.66`;
    $('scopeNet').setAttribute('d', d);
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
      $('callSub').textContent = advice(f.outcome, f.bent > 1, f.shot.low);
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
    const text = l === 'draw' ? 'Toptan kaleye çiz ve bırak' : l === 'bend' ? 'Ekrana basılı tut, kaydırıp topu bük' : '';
    if (c.hidden === !l && $('coachText').textContent === text) return;
    c.hidden = !l;
    c.classList.toggle('bend', l === 'bend');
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

  /** Çizerken kalenin yakın planı: top, hedef, kaleci ve ne olacağının sözü */
  private scope(game: Game): void {
    const { preview, setup } = game;
    const p = preview!;
    const s = game.stroke!;
    const end = p.path[p.path.length - 1]!;
    // Baraja takılan top kaleye varmaz; nişan alınan yer gösterilir
    const at = p.end === 'wall' ? s : end;
    const g = targetAt(setup, game.age);
    const move = (id: string, x: number, y: number) => {
      const e = $(id);
      e.setAttribute('cx', x.toFixed(2));
      e.setAttribute('cy', (-y).toFixed(2));
      return e;
    };
    move('scopeBall', Math.max(-4.3, Math.min(4.3, at.x)), Math.max(0.12, Math.min(2.9, at.y)));
    move('scopeTarget', g.x, g.y).setAttribute('r', String(g.r));
    $('scopeKeeper').setAttribute('transform', `translate(${setup.keeper.x.toFixed(2)} 0)`);
    $('scope').dataset.end = p.end;
    const text = aimHint(p.end, at, g, setup.keeper.x);
    if ($('scopeText').textContent !== text) $('scopeText').textContent = text;
  }

  frame(game: Game, dt: number): void {
    // Puan akarak artar
    if (this.shownTotal !== game.total) {
      const d = game.total - this.shownTotal;
      this.shownTotal = d < 3 ? game.total : this.shownTotal + Math.ceil(d * (1 - Math.exp(-dt * 7)));
      $('total').textContent = int(this.shownTotal);
    } else if (game.total === 0) $('total').textContent = '0';
    const drawing = game.phase === 'aim' && !!game.stroke && !!game.preview;
    if (drawing) this.scope(game);
    const key = `${drawing}|${game.focus.toFixed(3)}|${game.bending}`;
    if (key === this.last) return;
    this.last = key;
    const body = document.body;
    body.toggleAttribute('data-draw', drawing);
    body.toggleAttribute('data-bend', game.bending);
    $('focus').style.setProperty('--v', game.focus.toFixed(3));
  }
}
