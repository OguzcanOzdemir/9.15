import { LIVES, type Game, type Phase, type ShotResult } from '../core/game';
import { unlocksAt } from '../core/locker';
import { levelOf, missionOf, type MissionSpec } from '../core/progress';
import { CAST, type Who } from '../core/spiker';
import { kmh, multFor } from '../core/scoring';
import { today, type Saved } from '../core/storage';
import { streakDays } from '../core/streak';
import { shotsIn, KICKS, TURN_TIME } from '../core/rules';
import type { Setup } from '../physics/setup';
import { advice, BONUS, dared, dec, fastest, int, missCall, motto, streakCall, twistBadge } from './text';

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

/** HTML arayüzü. Oyunun durumunu yalnızca okur. */
export class Hud {
  /** link: sayfanın adresindeki sorgu; skor linkiyle gelene o skor hatırlatılır */
  constructor(private readonly link = '') {
    // Tablo sonradan dolar: sözün yeri yeniden bulunur
    const o = new ResizeObserver(() => this.seat());
    for (const e of document.querySelectorAll('#over :is(.title, .dock)')) o.observe(e);
  }

  private shownTotal = 0;
  private second = -1;
  /** Geçilecek rekor ve bu oyunda geçilip geçilmediği */
  private best = 0;
  private beaten = false;
  /** Düellodaki rakibin adı */
  private rival = '';
  /** Sıra yazısının ekrandaki hali */
  private sign = '';
  private count = 0;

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

  spikerOn(on: boolean): void {
    for (const b of all('[data-spiker]')) b.textContent = on ? 'Spikeri sustur' : 'Spikeri aç';
  }

  /** Kabinde o an söylenen söz; başındaki harf konuşanı söyler, oyunculuk notu gösterilmez */
  subtitle(text: string | null): void {
    const p = $('booth');
    p.hidden = !text;
    if (!text) return;
    const who = text[0] as Who;
    const name = document.createElement('b');
    name.textContent = CAST[who];
    p.dataset.who = who;
    p.replaceChildren(name, text.slice(3).replace(/\[.*?\] */g, ''));
    p.getAnimations().forEach((a) => (a.currentTime = 0));
    this.seat();
  }

  /** Sonuç ekranında söz, sonuçla düğmelerin arasındaki boşlukta durur; boşluk yetmezse yazısı gizlenir, sesi sürer. */
  private seat(): void {
    const booth = $('booth');
    if (booth.hidden || $('over').hidden) return booth.classList.remove('full');
    const dock = $('over').querySelector('.dock')!.getBoundingClientRect();
    const last = [...$('over').querySelector('.title')!.querySelectorAll('*')].reduce((y, e) => Math.max(y, e.getBoundingClientRect().bottom), 0);
    document.body.style.setProperty('--dock', `${innerHeight - dock.top}px`);
    // Yatay ekranda düğmeler sağdadır, sözün üstü boştur
    booth.classList.toggle('full', dock.left < innerWidth / 3 && dock.top - last < booth.offsetHeight + 20);
  }

  /** Menüdeki rekorlar, seviye ve görevler */
  menu(s: Saved): void {
    const best = (n: number) => (n ? `Rekorun ${int(n)}` : '');
    $('play').lastElementChild!.textContent = best(s.best.sonsuz) || 'Tek başına, üç can';
    $('bestSure').textContent = best(s.best.sure);
    $('bestDay').textContent = best(s.best.gunluk);
    const days = streakDays(s.streak, today());
    $('streak').textContent = days ? `${days} gün üst üste` : '';
    $('motto').textContent = dared(this.link) || motto(days, s.streak.last === today());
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

  /** best: bu modun geçilecek rekoru; rival: düellodaki rakip */
  begin(best: number, rival = ''): void {
    this.rival = rival;
    this.weak('');
    this.shownTotal = 0;
    $('total').textContent = '0';
    this.second = -1;
    this.best = best;
    this.beaten = false;
    $('toasts').replaceChildren();
  }

  /** Düelloda sıranın kimde olduğu. Oyuncunun son üç saniyesinde her yeni saniyede true döner. */
  turn(game: Game): boolean {
    const on = game.mode === 'duello' && (game.phase === 'aim' || (!game.mine && (game.phase === 'run' || game.phase === 'flight')));
    const left = Math.ceil(game.turn);
    // Her yeni frikiği, bir öncekini kapatan oyuncu açar: üst üste iki kez vurur
    const again = game.kick > 0 && game.kick % 2 === 0;
    const sign = !on ? '' : !game.mine ? `${again ? 'Yine ' : ''}${this.rival} vuruyor` : game.ready ? (again ? 'Yine sıra sende' : 'Sıra sende') : '';
    const box = $('turn');
    if (sign !== this.sign) {
      this.sign = sign;
      this.count = 0;
      box.hidden = !sign;
      box.classList.toggle('mine', game.mine);
      if (sign) document.body.dataset.turn = game.mine ? 'ben' : 'o';
      else delete document.body.dataset.turn;
      $('watch').hidden = !sign || game.mine;
      $('watch').classList.remove('nudge');
      $('watchText').textContent = game.kick === KICKS - 1 ? 'Bu son vuruş, izle' : 'Şimdi izle, sıran gelince haber veririz';
      $('turnText').textContent = sign;
      $('turnTime').hidden = !game.mine;
      box.getAnimations().forEach((a) => (a.currentTime = 0));
    }
    if (!sign || !game.mine || left === this.count) return false;
    const down = this.count > left;
    this.count = left;
    $('turnTime').textContent = String(Math.min(TURN_TIME, left));
    box.classList.toggle('low', left <= 3);
    return down && left <= 3;
  }

  /** Rakibin sırasında vurmaya çalıştı */
  early(): void {
    const w = $('watch');
    w.classList.remove('nudge');
    void w.offsetWidth; // canlandırmayı yeniden başlatır
    w.classList.add('nudge');
  }

  /** Düelloda bağlantı sorunu; boşsa kalkar */
  weak(text: string): void {
    $('weak').textContent = text;
  }

  /** Sırası gelen süresinde vurmadı */
  passed(game: Game): void {
    const c = $('call');
    c.className = 'call';
    $('callTitle').textContent = 'Süre doldu';
    $('callSub').textContent = game.mine ? 'Vuruş hakkın yandı' : `${this.rival} vurmadı`;
    $('callRows').replaceChildren();
    $('callSum').textContent = '';
    c.hidden = false;
    this.status(game);
  }

  setup(s: Setup, game: Game): void {
    $('call').hidden = true;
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
    const timed = game.mode === 'sure';
    box.hidden = timed;
    $('clock').hidden = !timed;
    if (this.rival) {
      this.best = game.foe.total;
      // Rakip yeniden geçerse "Öne geçtin" bir daha söylenebilir
      if (this.best >= game.total) this.beaten = false;
    }
    $('chase').textContent = this.rival ? `${this.rival}: ${int(this.best)}` : !this.best ? '' : game.total > this.best ? 'Rekor sende' : `Rekor ${int(this.best)}`;
    $('chase').classList.toggle('rival', !!this.rival);
    $('chase').classList.toggle('ahead', (!!this.best || !!this.rival) && game.total > this.best);
    if (this.rival) {
      const dots = el('ol', '', 'pips');
      dots.append(...Array.from({ length: shotsIn(game.mode) }, (_, i) => el('li', '', game.foe.marks[i] ?? (!game.mine && i === game.foe.index ? 'now' : ''))));
      $('chase').append(dots);
    }
    box.classList.toggle('lives', lives);
    box.setAttribute('aria-label', lives ? `${game.lives} can` : `${game.index + 1}. atış`);
    const n = lives ? LIVES : timed ? 0 : shotsIn(game.mode);
    while (box.children.length > n) box.lastChild!.remove();
    while (box.children.length < n) box.append(el('li'));
    [...box.children].forEach((p, i) => {
      p.className = lives ? (i < game.lives ? '' : 'gone') : game.marks[i] ?? (game.mine && i === game.index ? 'now' : '');
    });
    const m = $('mult');
    // Sıradaki isabetin getireceği çarpan gösterilir
    m.textContent = `Hedefe ×${multFor(game.who.chain + 1)}`;
    m.classList.toggle('fire', game.who.chain > 0);
  }

  /** Dönen sayı: bu atışta kaç bonus sesi çalınacağı */
  result(r: ShotResult, game: Game): number {
    const { flight: f, score: s } = r;
    const goal = f.outcome === 'goal';
    const c = $('call');
    c.hidden = true;
    c.className = `call${goal ? ' goal' : ''}${game.fire ? ' fire' : ''}`;
    if (f.outcome === 'goal') {
      const has = (id: string) => s.bonuses.some((b) => b.id === id);
      $('callTitle').textContent = has('hedef') ? 'Tam isabet!' : r.topCorner ? 'Doksan!' : has('alt') ? 'Alttan!' : game.fire ? 'Alev alev!' : 'Gol!';
      $('callSub').textContent = `${kmh(f)} km/s, ${dec(f.setup.distance)} metreden`;
    } else {
      $('callTitle').textContent = missCall(f.outcome, f.crossing);
      $('callSub').textContent = game.mine ? advice(f.outcome, f.strike.power, f.path.low) : '';
    }
    const rows: [string, string, boolean][] = s.bonuses.map((b) => [BONUS[b.id], `+${int(b.points)}`, false]);
    if (s.gold) rows.push(['Altın top', '×2', true]);
    if (s.mult > 1) rows.push([game.who.chain > 1 ? `${game.who.chain}. isabet` : 'Hedef çarpanı', `×${s.mult}`, true]);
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
    $('overTag').textContent = game.mode === 'duello' ? '' : record ? 'Yeni rekor!' : best > game.total ? `Rekoruna ${int(best - game.total)} puan kaldı` : '';
    $('overTotal').textContent = int(game.total);
    $('overXp').textContent = gained ? `+${int(gained)} XP` : '';
    const row = (a: string, b: string) => {
      const d = el('div');
      d.append(el('dt', a), el('dd', b));
      return d;
    };
    const fast = fastest(game.results);
    $('overStats').replaceChildren(row('gol', `${game.goals}/${game.mode === 'duello' ? game.marks.length : game.results.length}`), row('en uzun seri', int(game.topStreak)), row('en sert gol, km/s', fast ? int(fast) : '-'));
    // Sıradaki ödül, bir oyun daha oynamak için
    const { level } = levelOf(saved.xp);
    const next = [level + 1, level + 2, level + 3, level + 4].find((l) => unlocksAt(l).length);
    $('overNext').textContent = game.mode === 'gunluk' ? streakCall(streakDays(saved.streak, today())) : next ? `Seviye ${next}: ${unlocksAt(next).join(', ')}` : '';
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

  /** Fiskeyi gösteren parmak; x: topun ekrandaki yeri */
  lesson(on: boolean, x = innerWidth / 2): void {
    if (on) $('coach').style.setProperty('--ball', `${Math.round(x - innerWidth / 2)}px`);
    if ($('coach').hidden === on) $('coach').hidden = !on;
  }

  /** Vuruş anında topun hızı */
  radar(speed: number, power: number): void {
    const r = $('radar');
    r.firstElementChild!.textContent = int(speed);
    r.style.setProperty('--heat', power.toFixed(2));
    r.classList.remove('in');
    void r.offsetWidth; // canlandırmayı yeniden başlatır
    r.classList.add('in');
  }

  /** Rekor bu golle geçildiyse bir kez true döner. */
  record(total: number): boolean {
    if (this.beaten || !this.best || total <= this.best) return false;
    return (this.beaten = true);
  }

  frame(game: Game, dt: number): void {
    // Puan akarak artar
    if (this.shownTotal !== game.total) {
      const d = game.total - this.shownTotal;
      this.shownTotal = d < 3 ? game.total : this.shownTotal + Math.ceil(d * (1 - Math.exp(-dt * 7)));
      $('total').textContent = int(this.shownTotal);
    }
    document.body.toggleAttribute('data-draw', game.phase === 'aim' && !!game.strike);
    document.body.toggleAttribute('data-drama', game.dramatic);
    document.body.toggleAttribute('data-party', game.party);
  }

  /** Süreli oyunun saati. Son beş saniyede her yeni saniyede true döner. */
  clock(game: Game): boolean {
    if (game.mode !== 'sure') return false;
    const s = Math.ceil(game.clock);
    if (s === this.second) return false;
    const down = this.second > s;
    this.second = s;
    const c = $('clock');
    c.textContent = s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : String(s);
    c.classList.toggle('low', s <= 5);
    return down && s <= 5;
  }
}
