import type { Game, Phase, ShotResult } from '../core/game';
import type { Saved } from '../core/storage';
import { SHOTS_PER_GAME, type Setup } from '../physics/setup';
import { dec, describeContact, int, missCall, SHORT } from './text';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const SOUND_ON = '<svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 19V5L7.5 9.5zM15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/></svg>';
const SOUND_OFF = '<svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 19V5L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5"/></svg>';

/** HTML arayüzü. Oyunun durumunu yalnızca okur. */
export class Hud {
  private readonly pips: HTMLElement[];
  private last = '';
  private tip = '';
  /** Gösterge yeşil bölgeye girdi mi */
  hot = false;

  constructor() {
    this.pips = Array.from({ length: SHOTS_PER_GAME }, () => $('pips').appendChild(document.createElement('li')));
  }

  ballImage(url: string): void {
    $('ball').style.backgroundImage = `url(${url})`;
  }

  phase(p: Phase): void {
    document.body.dataset.phase = p;
    $('menu').hidden = p !== 'menu';
    $('over').hidden = p !== 'over';
    $('slow').hidden = p !== 'replay';
    if (p !== 'flight') $('call').hidden = true;
    if (p !== 'charge') $('power').classList.remove('on');
    if (p === 'charge') {
      $('power').classList.add('on');
    }
    this.showTip(p);
  }

  menu(s: Saved): void {
    $('best').textContent = s.best ? `Rekorun ${int(s.best)} puan, en çok ${s.bestGoals} gol` : '';
  }

  sound(muted: boolean): void {
    for (const b of document.querySelectorAll<HTMLElement>('[data-sound]')) {
      if (b.classList.contains('icon')) b.innerHTML = muted ? SOUND_OFF : SOUND_ON;
      else b.textContent = muted ? 'Sesi aç' : 'Sesi kapat';
      b.setAttribute('aria-label', muted ? 'Sesi aç' : 'Sesi kapat');
    }
  }

  setup(s: Setup, game: Game): void {
    $('range').textContent = `${dec(s.distance)} m, ${s.index + 1}. atış`;
    this.score(game);
    this.pips.forEach((p, i) => {
      const r = game.results[i];
      p.className = r ? (r.flight.outcome === 'goal' ? 'goal' : 'miss') : i === s.index ? 'now' : '';
      p.setAttribute('aria-label', `${i + 1}. atış: ${r ? (r.flight.outcome === 'goal' ? 'gol' : 'gol değil') : 'bekliyor'}`);
    });
  }

  score(game: Game): void {
    $('total').textContent = int(game.total);
    $('streak').hidden = game.streak < 1;
    $('streak').textContent = `Seri ${game.streak}, sıradaki gol ×${dec(Math.min(2, 1 + 0.2 * game.streak))}`;
  }

  result(r: ShotResult, game: Game): void {
    const goal = r.flight.outcome === 'goal';
    const s = r.score;
    $('callTitle').textContent = goal ? (r.topCorner ? 'Doksan!' : s.target ? 'Tam isabet!' : 'Gol!') : missCall(r.flight.outcome as Exclude<typeof r.flight.outcome, 'goal'>, r.flight.crossing);
    const rows: [string, string][] = goal
      ? ([['Gol', s.base], ['Mesafe', s.distance], ['Açı', s.angle], ['İsabet', s.accuracy], ['Hedef', s.target]] as [string, number][]).filter((x) => x[1] > 0).map(([a, b]) => [a, `+${int(b)}`])
      : [];
    if (s.streak > 1) rows.push(['Seri', `×${dec(s.streak)}`]);
    $('callRows').replaceChildren(
      ...rows.map(([a, b]) => {
        const d = document.createElement('div');
        const dt = document.createElement('dt');
        const dd = document.createElement('dd');
        dt.textContent = a;
        dd.textContent = b;
        d.append(dt, dd);
        return d;
      }),
    );
    $('callSum').textContent = goal ? `${int(s.total)} puan` : '';
    const c = $('call');
    c.className = goal ? 'call goal' : 'call';
    c.hidden = false;
    const p = this.pips[r.flight.setup.index]!;
    p.className = goal ? 'goal' : 'miss';
    this.score(game);
  }

  over(game: Game, goals: number, record: boolean, saved: Saved): void {
    $('overTag').textContent = record ? 'Yeni rekor' : saved.best ? `Rekorun ${int(saved.best)}` : '';
    $('overTotal').textContent = int(game.total);
    $('overLine').textContent = goals === 0 ? 'Bu sefer gol yok. Kaleci günündeydi.' : `${SHOTS_PER_GAME} frikikte ${goals} gol.${!record && saved.best > game.total ? ` Rekoruna ${int(saved.best - game.total)} puan kaldı.` : ''}`;
    $('overList').replaceChildren(
      ...game.results.map((r) => {
        const li = document.createElement('li');
        const b = document.createElement('b');
        const goal = r.flight.outcome === 'goal';
        b.textContent = goal ? int(r.score.total) : '0';
        li.append(b, SHORT[r.flight.outcome]);
        if (goal) li.className = 'goal';
        return li;
      }),
    );
  }

  /** İlk oyunda, ilk vuruşa kadar görünen tek ipucu */
  startTips(): void {
    this.tip = matchMedia('(pointer: coarse)').matches
      ? 'Topa bas ve basılı tut. Kaydırıp yönünü ver, yeşilde bırak.'
      : 'Topa basılı tut, sürükleyip yönünü ver, yeşilde bırak. Klavyede oklar ve Boşluk.';
  }

  private showTip(p: Phase): void {
    if (p === 'run') this.tip = '';
    const t = $('tip');
    t.hidden = !this.tip || (p !== 'aim' && p !== 'charge');
    t.textContent = this.tip;
  }

  frame(game: Game): void {
    const { x, y } = game.contact;
    const p = game.phase === 'charge' ? game.power : 0;
    const key = `${x.toFixed(3)}|${y.toFixed(3)}|${p.toFixed(3)}|${game.phase}|${game.zone?.from}|${game.zone?.to}`;
    if (key === this.last) return;
    this.last = key;
    $('dot').style.transform = `translate(${x * 50}cqw, ${-y * 50}cqw)`;
    const text = describeContact(x, y);
    if ($('effect').textContent !== text) $('effect').textContent = text;
    const b = $('power');
    b.style.setProperty('--p', p.toFixed(3));
    const z = game.zone;
    const inside = !!z && p >= z.from && p <= z.to;
    b.style.setProperty('--a', (z?.from ?? 0).toFixed(3));
    b.style.setProperty('--b', (z?.to ?? 0).toFixed(3));
    b.classList.toggle('hot', inside);
    this.hot = inside && game.phase === 'charge';
    const hint = z ? (game.phase === 'charge' ? (inside ? 'Bırak!' : 'Bekle') : 'Basılı tut') : game.preview?.end === 'wall' ? 'Baraja çarpar' : 'Dışarı gider';
    if ($('hint').textContent !== hint) $('hint').textContent = hint;
  }
}
