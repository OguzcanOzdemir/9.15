import type { Game, Phase, ShotResult } from '../core/game';
import type { Saved } from '../core/storage';
import { SHOTS_PER_GAME, type Setup } from '../physics/setup';
import { CALLS, dec, describeContact, int, SHORT } from './text';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const SOUND_ON = '<svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 19V5L7.5 9.5zM15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/></svg>';
const SOUND_OFF = '<svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 19V5L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5"/></svg>';

/** HTML arayüzü. Oyunun durumunu yalnızca okur. */
export class Hud {
  private readonly pips: HTMLElement[];
  private last = '';
  private tips: string[] = [];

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
      if (this.tips.length === 1) this.tips = [];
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
  }

  result(r: ShotResult, game: Game): void {
    const goal = r.flight.outcome === 'goal';
    const s = r.score;
    $('callTitle').textContent = goal ? (r.topCorner ? 'Doksan!' : 'Gol!') : CALLS[r.flight.outcome as keyof typeof CALLS];
    const rows: [string, string][] = goal
      ? ([['Gol', s.base], ['Mesafe', s.distance], ['Açı', s.angle], ['İsabet', s.accuracy]] as [string, number][]).filter((x) => x[1] > 0).map(([a, b]) => [a, `+${int(b)}`])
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
    $('overLine').textContent = goals === 0 ? 'Bu sefer gol yok. Kaleci günündeydi.' : `${SHOTS_PER_GAME} frikikte ${goals} gol.`;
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

  /** İlk oyunda sırayla üç ipucu */
  startTips(): void {
    const touch = matchMedia('(pointer: coarse)').matches;
    this.tips = touch
      ? ['Yön için sahada parmağını kaydır', 'Topta vuracağın yere dokun', 'Vur düğmesine basılı tut, yeşilde bırak']
      : ['Yön için sahayı sürükle ya da ← → kullan', 'Topta vuracağın yere tıkla', 'Boşluk tuşuna basılı tut, yeşilde bırak'];
  }

  tipDone(step: 'aim' | 'contact'): void {
    const need = step === 'aim' ? 3 : 2;
    if (this.tips.length !== need) return;
    this.tips.shift();
    this.showTip(document.body.dataset.phase as Phase);
  }

  private showTip(p: Phase): void {
    const t = $('tip');
    t.hidden = p !== 'aim' || !this.tips.length;
    if (this.tips.length) t.textContent = this.tips[0]!;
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
    const hint = z ? (game.phase === 'charge' ? (inside ? 'bırak!' : 'bekle') : 'basılı tut') : game.preview?.end === 'wall' ? 'baraj önde' : 'kale dışı';
    if ($('hint').textContent !== hint) $('hint').textContent = hint;
    $('pct').textContent = game.phase === 'charge' ? `${Math.round(p * 100)}` : 'Vur';
  }
}
