import type { Setup } from '../physics/setup';
import { simulate, type Flight, type FlightEvent } from '../physics/simulate';
import { Path, type Strike } from '../physics/strike';
import { count, finished, fresh, LIVES, RUNUP, setupFor, SHOW_GOAL, SHOW_MISS, SKIP_AFTER, START_TIME, type Mode, type Tally } from './rules';
import { FIRE, isTopCorner, nearMiss, type Score } from './scoring';

export type Phase = 'menu' | 'aim' | 'run' | 'flight' | 'replay' | 'over';
export { LIVES, RUNUP, START_TIME, type Mode };

export interface ShotResult {
  flight: Flight;
  score: Score;
  topCorner: boolean;
  /** Bu golle can kazanıldı */
  life: boolean;
}

export interface GameEvents {
  phase: (p: Phase) => void;
  setup: (s: Setup) => void;
  shot: (f: Flight) => void;
  /** Uçuş sırasındaki çarpma anları (tekrarda da gelir) */
  hit: (e: FlightEvent, replay: boolean) => void;
  result: (r: ShotResult) => void;
  replay: (f: Flight) => void;
  over: () => void;
}

/** Golden bu kadar sonra kamera golcüye döner; sevinç dahil bekleme, s */
const PARTY_AT = 0.8;
const PARTY_END = 3.4;
export const REPLAY_SPEED = 0.5;
/** Kıl payı anlarda zamanın hızı ve ağır çekimin o andan ne kadar önce başlayıp ne kadar sonra bittiği, s */
const DRAMA_SPEED = 0.2;
const DRAMA_LEAD = 0.12;
const DRAMA_TAIL = 0.02;

/** Atışın nefes kesen anı: parmak ucu, direk, doksan ya da kıl payı ıska. Yoksa null. */
export function dramaOf(f: Flight): number | null {
  const post = f.events.find((e) => e.type === 'post');
  if (post && post.t <= f.decided) return post.t;
  const c = f.crossing;
  if (f.outcome === 'goal') return f.tip.gap < 0.15 ? f.tip.t : c && isTopCorner(c.x, c.y) ? c.t : null;
  if (f.outcome === 'saved') return f.tip.gap === 0 && Math.abs(f.path.strike.x) > 2.7 ? f.tip.t : null;
  return c && nearMiss(f.outcome, c) ? c.t : null;
}

/** Oyunun kuralları ve zaman akışı. Çizimi ve arayüzü bilmez. */
export class Game implements Tally {
  phase: Phase = 'menu';
  mode: Mode = 'sonsuz';
  setup: Setup;
  index = 0;
  total = 0;
  streak = 0;
  topStreak = 0;
  /** Araya kaçan atış girmeden vurulan hedef sayısı; çarpanı bu büyütür */
  chain = 0;
  lives = LIVES;
  /** Süreli oyunda kalan süre, s */
  clock = START_TIME;
  results: ShotResult[] = [];
  /** Atış zamanı: temas anı 0 */
  t = -RUNUP;
  /** Dizilişin yaşı; gezen hedef buna göre yer değiştirir */
  age = 0;
  /** Parmak topun üstünde: vuran geriniyor */
  armed = false;
  /** Oyuncunun o an çizdiği vuruş ve topun ondan doğan yolu (rüzgârsız) */
  strike: Strike | null = null;
  path: Path | null = null;
  flight: Flight | null = null;
  private drama: number | null = null;
  seed: number;
  private shown = false;
  private cursor = 0;
  private freeze = 0;
  /** Sonuçtan beri geçen gerçek zaman */
  private wait = 0;

  constructor(private readonly on: GameEvents, private readonly newSeed: () => number = () => (Math.random() * 2 ** 31) | 0) {
    this.seed = newSeed();
    this.setup = setupFor(this.mode, this.seed, 0);
  }

  get fire(): boolean {
    return this.streak >= FIRE;
  }

  get goals(): number {
    return this.results.filter((r) => r.flight.outcome === 'goal').length;
  }

  /** Kıl payı bir an ağır çekimde mi */
  get dramatic(): boolean {
    return this.phase === 'flight' && this.drama !== null && this.t > this.drama - DRAMA_LEAD && this.t < this.drama + DRAMA_TAIL;
  }

  /** Uzun sevinçlerin fazladan süresi, s; sonuç bildirilirken verilir */
  encore = 0;

  /** Kamera golcünün sevincinde mi. Süreli oyunda tempo bölünmesin diye kaleden ayrılmaz. */
  get party(): boolean {
    return this.phase === 'flight' && this.shown && this.mode !== 'sure' && this.flight!.outcome === 'goal' && this.wait > PARTY_AT;
  }

  private go(p: Phase): void {
    this.phase = p;
    this.on.phase(p);
  }

  /** seed günün maçında ve düelloda verilir */
  start(mode: Mode = this.mode, seed = this.newSeed()): void {
    this.mode = mode;
    this.seed = seed;
    Object.assign(this, fresh());
    this.clock = START_TIME;
    this.results = [];
    this.next();
  }

  toMenu(): void {
    this.clear();
    this.go('menu');
  }

  private clear(): void {
    this.flight = this.strike = this.path = this.drama = null;
    this.shown = this.armed = false;
    this.freeze = this.wait = 0;
    this.t = -RUNUP;
  }

  private next(): void {
    this.clear();
    const { mode, index } = this;
    this.setup = setupFor(mode, this.seed, index);
    this.age = 0;
    this.on.setup(this.setup);
    this.go('aim');
  }

  /** Çizilmekte olan vuruşu gösterir; null çizimi siler. */
  draw(s: Strike | null): void {
    if (this.phase !== 'aim') return;
    this.strike = s;
    this.path = s && new Path(this.setup.ball, s);
  }

  /** Çizilen vuruşu yapar. Atışın tamamı o anda bellidir. */
  shoot(s: Strike | null = this.strike): boolean {
    if (this.phase !== 'aim' || !s) return false;
    this.strike = s;
    this.armed = false;
    this.flight = simulate(this.setup, s, this.age + RUNUP);
    this.drama = dramaOf(this.flight);
    this.cursor = 0;
    this.t = -RUNUP;
    this.on.shot(this.flight);
    this.go('run');
    return true;
  }

  /** Sonuç belli olduktan sonra dokunuş beklemeyi atlar. */
  skip(): void {
    if (this.phase === 'replay' || (this.phase === 'flight' && this.shown && this.wait > SKIP_AFTER)) this.advance();
  }

  private advance(): void {
    this.index++;
    if (this.mode === 'sure' ? this.clock <= 0 : finished(this.mode, this)) this.finish();
    else this.next();
  }

  private finish(): void {
    this.armed = false;
    this.go('over');
    this.on.over();
  }

  /** Sahne zamanının gerçek zamana oranı */
  get speed(): number {
    if (this.freeze > 0) return 0.02;
    if (this.phase === 'replay') return REPLAY_SPEED;
    if (this.dramatic) return DRAMA_SPEED;
    // Gol anı kısacık bir ağır çekimle vurgulanır
    if (this.shown && this.flight!.outcome === 'goal' && this.wait < 0.3) return 0.35;
    return 1;
  }

  /** Gerçek dt ile ilerler, sahnenin ilerlediği süreyi döndürür. */
  update(dt: number): number {
    const sdt = dt * this.speed;
    this.freeze = Math.max(0, this.freeze - dt);
    this.age += sdt;
    // Saat gerçek zamanla akar, ağır çekimde de durmaz; süre biterken havada olan top son şanstır
    if (this.mode === 'sure' && this.phase !== 'menu' && this.phase !== 'over') {
      this.clock = Math.max(0, this.clock - dt);
      if (!this.clock && this.phase === 'aim') {
        this.finish();
        return sdt;
      }
    }
    const f = this.flight;
    if (!f || this.phase === 'aim') return sdt;
    this.t += sdt;
    if (this.phase === 'run') {
      if (this.t >= 0) {
        // Temas anında kısacık donma vuruşu hissettirir
        this.freeze = 0.035 + 0.05 * f.strike.power;
        this.t = 0;
        this.go('flight');
        this.fireEvents(false);
      }
    } else if (this.phase === 'flight') {
      this.fireEvents(false);
      const goal = f.outcome === 'goal';
      if (!this.shown && this.t >= f.decided + (goal ? SHOW_GOAL : SHOW_MISS)) this.settle(f);
      if (!this.shown) return sdt;
      this.wait += dt;
      const quick = this.mode === 'sure';
      if (this.wait < (goal ? (quick ? 0.85 : PARTY_END + this.encore) : quick ? 0.6 : 0.95)) return sdt;
      if (goal && !quick && this.special(this.results[this.results.length - 1]!)) {
        this.t = -0.1;
        this.cursor = 0;
        this.on.replay(f);
        this.go('replay');
      } else this.advance();
    } else if (this.phase === 'replay') {
      this.fireEvents(true);
      if (this.t >= f.decided + 0.4) this.advance();
    }
    return sdt;
  }

  /** Yalnızca çok güzel goller tekrar edilir; tempo düşmez. */
  private special(r: ShotResult): boolean {
    return r.topCorner || r.score.bonuses.some((b) => b.id === 'alt' || b.id === 'direk');
  }

  private fireEvents(replay: boolean): void {
    const f = this.flight!;
    while (this.cursor < f.events.length && f.events[this.cursor]!.t <= this.t) {
      const e = f.events[this.cursor++]!;
      if (!replay && (e.type === 'post' || e.type === 'goal')) this.freeze = 0.06;
      this.on.hit(e, replay);
    }
  }

  private settle(f: Flight): void {
    this.shown = true;
    const r: ShotResult = { flight: f, ...count(this.mode, this, f) };
    this.results.push(r);
    this.on.result(r);
  }
}
