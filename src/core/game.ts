import { makeSetup, SHOTS_PER_GAME, type Setup } from '../physics/setup';
import { openYaw, powerZone, predict, type PowerZone, type Preview } from '../physics/predict';
import { MAX_YAW, type ShotInput } from '../physics/shot';
import { simulate, type Flight, type FlightEvent } from '../physics/simulate';
import { clamp } from '../physics/vec';
import { isTopCorner, NO_SCORE, scoreGoal, type Score } from './scoring';

export type Phase = 'menu' | 'aim' | 'charge' | 'run' | 'flight' | 'replay' | 'over';

export interface ShotResult {
  flight: Flight;
  score: Score;
  topCorner: boolean;
}

export interface GameEvents {
  phase: (p: Phase) => void;
  setup: (s: Setup) => void;
  shot: (f: Flight) => void;
  /** Uçuş sırasındaki çarpma anları (tekrarda da gelir) */
  hit: (e: FlightEvent, replay: boolean) => void;
  result: (r: ShotResult) => void;
  replay: (f: Flight) => void;
  over: (total: number, goals: number) => void;
}

export const RUNUP = 0.55;
/** Güç göstergesinin dolma süresi; dolunca geri iner. */
export const CHARGE_TIME = 1.3;
export const REPLAY_SPEED = 0.55;
/** Gösterge buradan başlar; daha hafif vuruş kaleye zaten ulaşmaz. */
const MIN_POWER = 0.25;

export const chargeAt = (t: number): number => {
  const c = (t / CHARGE_TIME) % 2;
  return MIN_POWER + (1 - MIN_POWER) * (c <= 1 ? c : 2 - c);
};

/** Dokunma gecikmesini telafi eder: yeşil bölgeyi kıl payı kaçıran güç kenarına çekilir. */
export const forgive = (power: number, z: PowerZone | null): number =>
  !z || power < z.from - 0.08 || power > z.to + 0.08 ? power : clamp(power, z.from, z.to);

/** Oyunun kuralları ve zaman akışı. Çizimi ve arayüzü bilmez. */
export class Game {
  phase: Phase = 'menu';
  setup: Setup;
  index = 0;
  total = 0;
  streak = 0;
  results: ShotResult[] = [];
  yaw = 0;
  contact = { x: 0, y: -0.35 };
  power = 0;
  /** Atış zamanı: temas anı 0 */
  t = -RUNUP;
  flight: Flight | null = null;
  /** Seçili yön ve temas noktasında kaleyi bulan güçler */
  zone: PowerZone | null = null;
  /** Topun tahmini yolu; nişan ve güç değiştikçe yenilenir */
  preview: Preview | null = null;
  private zoneKey = '';
  private zoneWait = 0;
  private pathKey = '';
  private seed: number;
  private held = 0;
  private shown = false;
  private cursor = 0;

  constructor(private readonly on: GameEvents, private readonly newSeed: () => number = () => (Math.random() * 2 ** 31) | 0) {
    this.seed = newSeed();
    this.setup = makeSetup(this.seed, 0);
  }

  private go(p: Phase): void {
    this.phase = p;
    this.on.phase(p);
  }

  start(): void {
    this.seed = this.newSeed();
    this.index = 0;
    this.total = 0;
    this.streak = 0;
    this.results = [];
    this.next();
  }

  toMenu(): void {
    this.flight = null;
    this.t = -RUNUP;
    this.go('menu');
  }

  private next(): void {
    this.setup = makeSetup(this.seed, this.index);
    this.flight = null;
    this.yaw = clamp(openYaw(this.setup), -MAX_YAW, MAX_YAW);
    this.power = 0;
    this.t = -RUNUP;
    this.shown = false;
    this.zoneKey = this.pathKey = '';
    this.zoneWait = 0;
    this.guide(0);
    this.on.setup(this.setup);
    this.go('aim');
  }

  aim(delta: number): void {
    if (this.phase === 'aim' || this.phase === 'charge') this.yaw = clamp(this.yaw + delta, -MAX_YAW, MAX_YAW);
  }

  setContact(x: number, y: number): void {
    if (this.phase !== 'aim' && this.phase !== 'charge') return;
    const r = Math.hypot(x, y);
    const k = r > 0.92 ? 0.92 / r : 1;
    this.contact = { x: x * k, y: y * k };
  }

  press(): void {
    if (this.phase !== 'aim') return;
    this.held = 0;
    this.power = 0;
    this.go('charge');
  }

  /** Basmayı iptal eder (ör. sistem hareketi araya girdi). */
  cancel(): void {
    if (this.phase !== 'charge') return;
    this.power = 0;
    this.go('aim');
  }

  release(): void {
    if (this.phase !== 'charge') return;
    // Kazara dokunuş vuruş sayılmaz
    if (this.held < 0.13) return this.cancel();
    // Yön yeni değiştiyse bölge eski kalmasın
    this.zoneWait = 0;
    this.guide(0);
    this.power = forgive(this.power, this.zone);
    const shot: ShotInput = { yaw: this.yaw, contact: { ...this.contact }, power: this.power };
    this.flight = simulate(this.setup, shot);
    this.cursor = 0;
    this.t = -RUNUP;
    this.on.shot(this.flight);
    this.go('run');
  }

  /** Sonuç belli olduktan sonra dokunuş beklemeyi atlar. */
  skip(): void {
    if (this.phase === 'replay' || (this.phase === 'flight' && this.shown)) this.advance();
  }

  private advance(): void {
    this.index++;
    if (this.index < SHOTS_PER_GAME) return this.next();
    this.go('over');
    this.on.over(this.total, this.results.filter((r) => r.flight.outcome === 'goal').length);
  }

  /** Nişan kılavuzunu tazeler. Güç taraması pahalı olduğu için seyrek yapılır. */
  private guide(dt: number): void {
    const aim = { yaw: this.yaw, contact: this.contact };
    const key = `${aim.yaw.toFixed(4)}|${aim.contact.x.toFixed(3)}|${aim.contact.y.toFixed(3)}`;
    this.zoneWait -= dt;
    if (key !== this.zoneKey && this.zoneWait <= 0) {
      this.zoneKey = key;
      this.zoneWait = 0.09;
      this.zone = powerZone(this.setup, aim);
    }
    const power = this.phase === 'charge' ? this.power : this.zone ? (this.zone.from + this.zone.to) / 2 : 0.6;
    const path = `${key}|${power.toFixed(3)}`;
    if (path === this.pathKey) return;
    this.pathKey = path;
    this.preview = predict(this.setup, { ...aim, power });
  }

  update(dt: number): void {
    const f = this.flight;
    if (this.phase === 'aim' || this.phase === 'charge') this.guide(dt);
    if (this.phase === 'charge') {
      this.held += dt;
      this.power = chargeAt(this.held);
    } else if (this.phase === 'run' && f) {
      this.t += dt;
      if (this.t >= 0) this.go('flight');
      this.fire(false);
    } else if (this.phase === 'flight' && f) {
      this.t += dt;
      this.fire(false);
      if (!this.shown && this.t >= f.decided + (f.outcome === 'goal' ? 0.05 : 0.2)) this.finish(f);
      const goal = f.outcome === 'goal';
      if (this.t >= f.decided + (goal ? 1.35 : 0.95)) {
        if (!goal) this.advance();
        else {
          this.t = -0.12;
          this.cursor = 0;
          this.on.replay(f);
          this.go('replay');
        }
      }
    } else if (this.phase === 'replay' && f) {
      this.t += dt * REPLAY_SPEED;
      this.fire(true);
      if (this.t >= f.decided + 0.45) this.advance();
    }
  }

  private fire(replay: boolean): void {
    const f = this.flight!;
    while (this.cursor < f.events.length && f.events[this.cursor]!.t <= this.t) this.on.hit(f.events[this.cursor++]!, replay);
  }

  private finish(f: Flight): void {
    this.shown = true;
    const goal = f.outcome === 'goal';
    this.streak = goal ? this.streak + 1 : 0;
    const score = goal ? scoreGoal(f, this.streak) : NO_SCORE;
    this.total += score.total;
    const r: ShotResult = { flight: f, score, topCorner: goal && !!f.crossing && isTopCorner(f.crossing.x, f.crossing.y) };
    this.results.push(r);
    this.on.result(r);
  }
}
