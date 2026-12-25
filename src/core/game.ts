import { RECORD_DT } from '../physics/constants';
import { predict, type Preview } from '../physics/predict';
import { endlessLevel, makeSetup, SHOTS_PER_GAME, type Setup } from '../physics/setup';
import { solveShot, type ShotInput, type Stroke } from '../physics/shot';
import { FlightSim, type Flight, type FlightEvent } from '../physics/simulate';
import { clamp } from '../physics/vec';
import { FIRE, isTopCorner, NO_SCORE, scoreGoal, type Score } from './scoring';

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
  shot: (f: Flight) => void;
  /** Uçuş sırasındaki çarpma anları (tekrarda da gelir) */
  hit: (e: FlightEvent, replay: boolean) => void;
  result: (r: ShotResult) => void;
  replay: (f: Flight) => void;
  over: () => void;
}

/** Bırakınca ayağın topa değmesine kadar geçen süre, s. Oyuncu çizim sırasında zaten gerilmiştir. */
export const RUNUP = 0.15;
/** Çizerken gösterilen yolun gücü */
export const BASE = 0.58;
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
  /** Atış zamanı: temas anı 0 */
  t = -RUNUP;
  /** Dizilişin yaşı; gezen hedef buna göre yer değiştirir */
  age = 0;
  /** Parmak topun üstünde: vuran geriniyor */
  armed = false;
  /** Oyuncunun o an çizdiği vuruş ve topun ondan doğan yolu */
  stroke: Stroke | null = null;
  preview: Preview | null = null;
  flight: Flight | null = null;
  private sim: FlightSim | null = null;
  private shot: ShotInput | null = null;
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
    this.flight = this.sim = this.shot = this.stroke = this.preview = null;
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

  /** Çizerken barajı aşan yol sert vurunca da aşar: gereken yerde güç biraz kısılır. */
  private fair(s: Stroke): ShotInput {
    const { ball } = this.setup;
    const ends = (power: number) => {
      const shot = solveShot(ball, { ...s, power });
      return { shot, end: predict(this.setup, shot).end };
    };
    const hard = ends(s.power);
    if (hard.end !== 'wall' || s.power <= BASE) return hard.shot;
    const calm = ends(BASE);
    if (calm.end === 'wall') return hard.shot;
    for (let k = 0.75; k > 0; k -= 0.25) {
      const mid = ends(BASE + (s.power - BASE) * k);
      if (mid.end !== 'wall') return mid.shot;
    }
    return calm.shot;
  }

  /** Çizilen vuruşu yapar. */
  shoot(s: Stroke | null = this.stroke): boolean {
    if (this.phase !== 'aim' || !s) return false;
    this.stroke = s;
    this.armed = false;
    this.shot = this.fair(s);
    this.sim = new FlightSim(this.setup, this.shot, this.age + RUNUP);
    this.flight = this.sim.flight;
    this.cursor = 0;
    this.t = -RUNUP;
    this.on.shot(this.flight);
    this.go('run');
    return true;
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
        this.sim!.advance(this.t + RECORD_DT * 2);
        // Temas anında kısacık donma vuruşu hissettirir
        this.freeze = 0.03 + 0.07 * this.shot!.power;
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
