import { RECORD_DT } from '../physics/constants';
import { predict, type Preview } from '../physics/predict';
import { endlessLevel, makeSetup, SHOTS_PER_GAME, type Setup } from '../physics/setup';
import { solveShot, type Kind, type Stroke, type Touch } from '../physics/shot';
import { FlightSim, type Flight, type FlightEvent } from '../physics/simulate';
import { clamp } from '../physics/vec';
import { FIRE, isTopCorner, NO_SCORE, scoreGoal, type Score } from './scoring';
import { applyTouch, canTap, judgeTap, RUNUP } from './strike';

export type Phase = 'menu' | 'aim' | 'run' | 'flight' | 'replay' | 'over';
/** sonsuz: üç can, bitene kadar. on: on atış. gunluk: herkese aynı on atış. */
export type Mode = 'sonsuz' | 'on' | 'gunluk';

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
  /** Koşu başlarken ve ayak topa değerken gelir; ikincisi gerçek uçuştur */
  shot: (f: Flight) => void;
  /** Oyuncu topa vurdu ya da vurmayı kaçırdı */
  touch: (q: Touch) => void;
  /** Uçuş sırasındaki çarpma anları (tekrarda da gelir) */
  hit: (e: FlightEvent, replay: boolean) => void;
  result: (r: ShotResult) => void;
  replay: (f: Flight) => void;
  over: () => void;
}

export const LIVES = 3;
export const REPLAY_SPEED = 0.5;
/** Havada bükerken zamanın hızı */
export const SLOW = 0.2;
/** Dolu göstergenin gerçek zamanda yettiği süre */
const FOCUS_TIME = 4;

/** Oyunun kuralları ve zaman akışı. Çizimi ve arayüzü bilmez. */
export class Game {
  phase: Phase = 'menu';
  mode: Mode = 'sonsuz';
  setup: Setup;
  index = 0;
  total = 0;
  streak = 0;
  topStreak = 0;
  lives = LIVES;
  results: ShotResult[] = [];
  /** Zaman bükme gücü 0..1; goller doldurur */
  focus = 1;
  /** Şu an zaman bükülüyor mu */
  bending = false;
  /** Seçili vuruş türü; atıştan atışa kalır */
  kind: Kind = 'plase';
  /** Bu atışta topa nasıl vurulduğu ve dokunuşun zamanı */
  touch: Touch | null = null;
  tapped: number | null = null;
  /** Vurmayı öğrenirken halka topa yaklaşınca zaman ağırlaşır */
  teach = false;
  private late = 0;
  /** Atış zamanı: temas anı 0 */
  t = -RUNUP;
  /** Dizilişin yaşı; gezen hedef buna göre yer değiştirir */
  age = 0;
  /** Oyuncunun o an çizdiği vuruş ve topun ondan doğan yolu */
  stroke: Stroke | null = null;
  preview: Preview | null = null;
  flight: Flight | null = null;
  private sim: FlightSim | null = null;
  private dirty = false;
  private seed: number;
  private shown = false;
  private cursor = 0;
  private freeze = 0;
  /** Tekrarda gerçek zaman, sonuçta bekleme */
  private wait = 0;

  constructor(private readonly on: GameEvents, private readonly newSeed: () => number = () => (Math.random() * 2 ** 31) | 0) {
    this.seed = newSeed();
    this.setup = makeSetup(this.seed, 0);
  }

  get fire(): boolean {
    return this.streak >= FIRE;
  }

  get goals(): number {
    return this.results.filter((r) => r.flight.outcome === 'goal').length;
  }

  private go(p: Phase): void {
    this.phase = p;
    this.on.phase(p);
  }

  /** seed yalnızca günlük maçta verilir */
  start(mode: Mode = this.mode, seed = this.newSeed()): void {
    this.mode = mode;
    this.seed = seed;
    this.index = this.total = this.streak = this.topStreak = 0;
    this.lives = LIVES;
    this.focus = 1;
    this.results = [];
    this.next();
  }

  toMenu(): void {
    this.clear();
    this.go('menu');
  }

  private clear(): void {
    this.flight = this.sim = this.stroke = this.preview = this.touch = this.tapped = null;
    this.bending = this.shown = this.dirty = false;
    this.freeze = this.wait = 0;
    this.t = -RUNUP;
  }

  private next(): void {
    this.clear();
    this.setup = makeSetup(this.seed, this.index, this.mode === 'sonsuz' ? endlessLevel(this.index) : undefined);
    this.age = 0;
    this.on.setup(this.setup);
    this.go('aim');
  }

  /** Çizilmekte olan vuruşu gösterir; null çizimi siler. */
  draw(s: Stroke | null): void {
    if (this.phase !== 'aim') return;
    this.stroke = s;
    this.dirty = true;
    if (!s) this.preview = null;
  }

  /** Çizilen vuruş için oyuncuyu topa koşturur. */
  shoot(s: Stroke | null = this.stroke): boolean {
    if (this.phase !== 'aim' || !s) return false;
    this.stroke = s;
    this.touch = this.tapped = null;
    this.cursor = 0;
    this.t = -RUNUP;
    this.fly(s, this.age + RUNUP);
    this.go('run');
    return true;
  }

  private fly(s: Stroke, age: number): void {
    this.sim = new FlightSim(this.setup, solveShot(this.setup.ball, s), age);
    this.flight = this.sim.flight;
    this.on.shot(this.flight);
  }

  /** Koşu sırasında topa vurma anı; her atışta bir kez. */
  strike(): boolean {
    if (this.phase !== 'run' || this.touch || !canTap(this.t)) return false;
    this.tapped = this.t;
    this.meet(this.t);
    return true;
  }

  private meet(t: number | null): void {
    const { touch, late } = judgeTap(t, this.stroke!.kind ?? 'plase', this.setup.skill);
    this.touch = touch;
    this.late = late;
    this.on.touch(touch);
  }

  /** Top havadayken zamanı yavaşlatıp büker; x sağ, y yukarı, -1..1. */
  bend(on: boolean, x = 0, y = 0): void {
    const can = on && this.phase === 'flight' && !this.shown && this.focus > 0 && !!this.sim && !this.sim.decided && this.t > 0.04;
    this.bending = can;
    if (!this.sim) return;
    this.sim.bend.x = can ? clamp(x, -1, 1) : 0;
    this.sim.bend.y = can ? clamp(y, -1, 1) : 0;
  }

  /** Sonuç belli olduktan sonra dokunuş beklemeyi atlar. */
  skip(): void {
    if (this.phase === 'replay' || (this.phase === 'flight' && this.shown && this.wait > 0.25)) this.advance();
  }

  private advance(): void {
    this.index++;
    const end = this.mode === 'sonsuz' ? this.lives <= 0 : this.index >= SHOTS_PER_GAME;
    if (!end) return this.next();
    this.bending = false;
    this.go('over');
    this.on.over();
  }

  /** Sahne zamanının gerçek zamana oranı */
  get speed(): number {
    if (this.freeze > 0) return 0.02;
    if (this.phase === 'replay') return REPLAY_SPEED;
    if (this.phase === 'run' && this.teach && !this.touch && this.t > -0.55) return 0.4;
    if (this.phase !== 'flight') return 1;
    if (this.bending) return SLOW;
    // Gol anı kısa bir ağır çekimle vurgulanır
    if (this.shown && this.flight!.outcome === 'goal' && this.wait < 0.55) return 0.3;
    return 1;
  }

  /** Gerçek dt ile ilerler, sahnenin ilerlediği süreyi döndürür. */
  update(dt: number): number {
    const sdt = dt * this.speed;
    this.freeze = Math.max(0, this.freeze - dt);
    this.age += sdt;
    if (this.phase === 'aim') {
      if (this.dirty && this.stroke) {
        this.preview = predict(this.setup, solveShot(this.setup.ball, this.stroke));
        this.dirty = false;
      }
      return sdt;
    }
    const f = this.flight;
    if (!f) return sdt;
    if (this.phase === 'run') {
      this.t += sdt;
      if (this.t >= 0) {
        if (!this.touch) this.meet(null);
        // Topun gerçek yolu dokunuşla belli olur
        this.fly(applyTouch(this.stroke!, this.touch!, this.late), this.age);
        this.sim!.advance(this.t + RECORD_DT * 2);
        // Temas anında kısacık donma vuruşu hissettirir
        this.freeze = this.touch === 'tam' ? 0.11 : 0.05;
        this.go('flight');
        this.fireEvents(false);
      }
    } else if (this.phase === 'flight') {
      this.t += sdt;
      if (this.bending) {
        this.focus = Math.max(0, this.focus - dt / FOCUS_TIME);
        if (!this.focus) this.bend(false);
      }
      this.sim!.advance(this.t + RECORD_DT * 2);
      this.fireEvents(false);
      const goal = f.outcome === 'goal';
      if (!this.shown && this.t >= f.decided + (goal ? 0.02 : 0.12)) this.finish(f);
      if (!this.shown) return sdt;
      this.wait += dt;
      if (this.wait < (goal ? 1.75 : 1.15)) return sdt;
      if (goal && this.special(this.results[this.results.length - 1]!)) {
        this.t = -0.1;
        this.cursor = 0;
        this.on.replay(f);
        this.go('replay');
      } else this.advance();
    } else if (this.phase === 'replay') {
      this.t += sdt;
      this.fireEvents(true);
      if (this.t >= f.decided + 0.4) this.advance();
    }
    return sdt;
  }

  /** Yalnızca güzel goller tekrar edilir; tempo düşmez. */
  private special(r: ShotResult): boolean {
    return r.topCorner || r.score.bonuses.some((b) => b.id === 'alt' || b.id === 'direk' || (b.id === 'hedef' && r.flight.setup.twist === 'moving'));
  }

  private fireEvents(replay: boolean): void {
    const f = this.flight!;
    while (this.cursor < f.events.length && f.events[this.cursor]!.t <= this.t) {
      const e = f.events[this.cursor++]!;
      if (!replay && (e.type === 'post' || e.type === 'goal')) this.freeze = 0.06;
      this.on.hit(e, replay);
    }
  }

  private finish(f: Flight): void {
    this.shown = true;
    this.bend(false);
    const goal = f.outcome === 'goal';
    this.streak = goal ? this.streak + 1 : 0;
    this.topStreak = Math.max(this.topStreak, this.streak);
    const score = goal ? scoreGoal(f, this.streak) : NO_SCORE;
    this.total += score.total;
    let life = false;
    if (this.mode === 'sonsuz') {
      if (!goal) this.lives--;
      else if (this.streak % 5 === 0 && this.lives < LIVES) {
        this.lives++;
        life = true;
      }
    }
    if (goal) this.focus = Math.min(1, this.focus + 0.7 + 0.12 * score.bonuses.length);
    else this.focus = Math.min(1, this.focus + 0.7);
    const r: ShotResult = { flight: f, score, topCorner: goal && !!f.crossing && isTopCorner(f.crossing.x, f.crossing.y), life };
    this.results.push(r);
    this.on.result(r);
  }
}

/** Günün tohumu: aynı gün herkes aynı dizilişleri oynar. */
export function daySeed(day: string): number {
  let h = 0x811c9dc5;
  for (const c of day) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  return h >>> 1;
}
