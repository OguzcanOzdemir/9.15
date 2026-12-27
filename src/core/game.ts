import type { Setup } from '../physics/setup';
import { simulate, type Flight, type FlightEvent } from '../physics/simulate';
import { Path, type Strike } from '../physics/strike';
import { packShot, type Shot } from './judge';
import { count, countPass, finished, firstKicks, fresh, KICKS, LIVES, RUNUP, setupFor, SHOW_GOAL, SHOW_MISS, SKIP_AFTER, START_TIME, TURN_TIME, type Mode, type Tally } from './rules';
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

/** Düelloda bir oyuncunun durumu; marks: yaptığı vuruşların sonucu */
export interface Side extends Tally {
  marks: ('goal' | 'miss')[];
}
const side = (): Side => ({ ...fresh(), marks: [] });

export interface GameEvents {
  phase: (p: Phase) => void;
  setup: (s: Setup) => void;
  shot: (f: Flight) => void;
  /** Uçuş sırasındaki çarpma anları (tekrarda da gelir) */
  hit: (e: FlightEvent, replay: boolean) => void;
  result: (r: ShotResult) => void;
  replay: (f: Flight) => void;
  over: () => void;
  /** Düelloda oyuncunun kendi vuruşu; null: süresi doldu */
  kick?: (n: number, s: Shot | null) => void;
  /** Düelloda sırası gelen vurmadı */
  pass?: () => void;
}

/** Golden bu kadar sonra kamera golcüye döner; sevinç dahil bekleme, s */
const PARTY_AT = 0.8;
const PARTY_END = 3.4;
/** Rakibin sevinci kısa sürer, sıra çabuk gelir */
const WATCH_END = 2.6;
/** Rakibin vuruşu gelmiş olsa da dizilişe bakılacak kadar beklenir; süresi dolanın yazısı bu kadar durur, s */
const WATCH_AIM = 0.9;
const PASS_END = 1.3;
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
export class Game implements Side {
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
  marks: Side['marks'] = [];
  /** Düellonun rakibi. results yalnızca oyuncunun kendi vuruşlarıdır. */
  foe: Side = side();
  /** Düelloda kaçıncı vuruşta olunduğu, 0..9 ve sıranın oyuncuda olup olmadığı */
  kick = 0;
  mine = true;
  /** Sırası gelen oyuncunun kalan süresi, s */
  turn = TURN_TIME;
  /** İlk turu oyuncu mu açtı */
  private first = true;
  /** Sunucudaki bütün vuruşlar ve oyuncunun ekranında geçmiş kendi vuruşları */
  private kicks: readonly (Shot | null)[] = [];
  private done: (Shot | null)[] = [];
  /** Süresi dolan vuruşun yazısı ekranda, kalan s */
  private passing = 0;
  private ending = false;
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

  /** Vuruşu yapan: tek kişilik oyunlarda hep oyuncu */
  get who(): Side {
    return this.mine ? this : this.foe;
  }

  get fire(): boolean {
    return this.who.streak >= FIRE;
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

  /** seed günün maçında ve düelloda verilir; first: düellonun ilk vuruşu oyuncunun */
  start(mode: Mode = this.mode, seed = this.newSeed(), first = true): void {
    this.mode = mode;
    this.seed = seed;
    this.first = first;
    Object.assign(this, side());
    this.foe = side();
    this.kick = 0;
    this.kicks = [];
    this.done = [];
    this.ending = false;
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
    this.freeze = this.wait = this.passing = 0;
    this.mine = true;
    this.t = -RUNUP;
  }

  private next(): void {
    this.clear();
    const { mode } = this;
    const duel = mode === 'duello';
    this.mine = !duel || this.owns(this.kick);
    this.turn = TURN_TIME;
    this.setup = setupFor(mode, this.seed, duel ? this.kick >> 1 : this.index);
    this.age = 0;
    this.on.setup(this.setup);
    this.go('aim');
  }

  /** Çizilmekte olan vuruşu gösterir; null çizimi siler. */
  draw(s: Strike | null): void {
    if (!this.ready) return;
    this.strike = s;
    this.path = s && new Path(this.setup.ball, s);
  }

  /** Çizilen vuruşu yapar. Atışın tamamı o anda bellidir. */
  shoot(s: Strike | null = this.strike): boolean {
    if (!this.ready || !s) return false;
    this.fly(s, this.age + RUNUP);
    if (this.mode === 'duello') this.report(packShot(this.flight!));
    return true;
  }

  private fly(s: Strike, age: number): void {
    this.strike = s;
    this.armed = false;
    this.flight = simulate(this.setup, s, age);
    this.drama = dramaOf(this.flight);
    this.cursor = 0;
    this.t = -RUNUP;
    this.on.shot(this.flight);
    this.go('run');
  }

  /** Oyuncu şu an vurabilir */
  get ready(): boolean {
    return this.phase === 'aim' && this.mine && !this.passing;
  }

  // Düello

  private owns(n: number): boolean {
    return firstKicks(n) === this.first;
  }

  private report(s: Shot | null): void {
    this.done[this.kick] = s;
    this.on.kick?.(this.kick, s);
  }

  /**
   * Sunucudaki bütün vuruşlar. Rakibinkiler sırası gelince oynanır. Oyuncunun ekranındaki maç sunucudakinden ayrıldıysa
   * (sayfa arkada kaldı, süresi doldu) sunucudaki geçerlidir: maç oradan sürer ve true döner.
   */
  sync(kicks: readonly (Shot | null)[]): boolean {
    this.kicks = kicks;
    if (this.mode !== 'duello' || this.phase === 'menu' || this.phase === 'over') return false;
    const same = (a: Shot | null | undefined, b: Shot | null) => a === b || (!!a && !!b && a.every((x, i) => x === b[i]));
    if (kicks.every((s, n) => !this.owns(n) || same(this.done[n], s))) return false;
    Object.assign(this, side());
    this.foe = side();
    this.results = [];
    // Rakibin son vuruşu kaçmasın, ekranda oynansın
    const last = kicks.length - 1;
    const to = this.owns(last) ? last + 1 : last;
    for (this.kick = 0; this.kick < to; this.kick++) {
      const s = kicks[this.kick]!;
      const me = this.owns(this.kick);
      const who = me ? this : this.foe;
      if (me) this.done[this.kick] = s;
      if (s) {
        const [x, y, sag, skew, power, age] = s;
        const f = simulate(setupFor('duello', this.seed, this.kick >> 1), { x, y, sag, skew, power }, age);
        const r: ShotResult = { flight: f, ...count('duello', who, f) };
        who.marks.push(f.outcome === 'goal' ? 'goal' : 'miss');
        if (me) this.results.push(r);
      } else this.lose(who);
      who.index++;
    }
    if (this.kick >= KICKS) this.finish();
    else this.next();
    return true;
  }

  private lose(who: Side): void {
    countPass(who);
    who.marks.push('miss');
  }

  /** Sırası gelenin süresi doldu */
  private pass(): void {
    if (this.mine) this.report(null);
    this.strike = this.path = null;
    this.armed = false;
    this.lose(this.who);
    this.passing = PASS_END;
    this.on.pass?.();
  }

  /** Maç yarıda bitti: rakip ya da oyuncu çıktı. Havadaki top sonucunu bulur. */
  end(): void {
    this.ending = true;
  }

  private watch(dt: number): void {
    if (this.ending) return this.finish();
    if (this.passing) {
      this.passing -= dt;
      if (this.passing <= 0) this.advance();
      return;
    }
    if (this.mine) {
      this.turn = Math.max(0, this.turn - dt);
      if (this.turn) return;
      // Parmağı topun üstündeyse çizdiği kadarı sayılır
      if (!this.shoot()) this.pass();
    } else if (this.age >= WATCH_AIM && this.kick < this.kicks.length) {
      const s = this.kicks[this.kick]!;
      if (!s) return this.pass();
      const [x, y, sag, skew, power, age] = s;
      this.fly({ x, y, sag, skew, power }, age);
    }
  }

  /** Sonuç belli olduktan sonra dokunuş beklemeyi atlar. */
  skip(): void {
    if (this.phase === 'replay' || (this.phase === 'flight' && this.shown && this.wait > SKIP_AFTER)) this.advance();
  }

  private advance(): void {
    const duel = this.mode === 'duello';
    this.who.index++;
    if (duel) this.kick++;
    if (this.ending || (duel ? this.kick >= KICKS : this.mode === 'sure' ? this.clock <= 0 : finished(this.mode, this))) this.finish();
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
    if (this.mode === 'duello' && this.phase === 'aim') {
      this.watch(dt);
      return sdt;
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
      if (this.wait < (goal ? (quick ? 0.85 : this.mine ? PARTY_END + this.encore : WATCH_END) : quick ? 0.6 : 0.95)) return sdt;
      if (goal && !quick && this.mode !== 'duello' && this.special(this.results[this.results.length - 1]!)) {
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

  /** Yalnızca çok güzel goller tekrar edilir; tempo düşmez. Düelloda öteki oyuncu bekletilmez, tekrar yoktur. */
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
    const r: ShotResult = { flight: f, ...count(this.mode, this.who, f) };
    if (this.mine) this.results.push(r);
    this.who.marks.push(f.outcome === 'goal' ? 'goal' : 'miss');
    this.on.result(r);
  }
}
