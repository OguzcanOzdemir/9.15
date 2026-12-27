import type { Dance } from '../actors/party';
import type { Game, ShotResult } from './game';
import type { Voice } from './audio';
import RAW from './lines.json';
import { nearMiss } from './scoring';

export type Cue = keyof typeof RAW;

/** Kabindekiler: maçı ciddiye alan spiker, panik Hamdi, kaprisli Diva ve hiçbir şeyi umursamayan Dayı */
export const CAST = { S: 'Spiker', B: 'Hamdi', D: 'Diva', R: 'Dayı' } as const;
export type Who = keyof typeof CAST;

/** Bir sohbet: sırayla söylenen, başında konuşanın harfi ve köşeli ayraçta oyunculuk notu olan cümleler. Dosyada tek cümlelikler düz yazılır. */
export type Talk = readonly string[];
export const LINES = Object.fromEntries(Object.entries(RAW).map(([cue, talks]) => [cue, talks.map((t) => (typeof t === 'string' ? [t] : t))])) as unknown as Record<Cue, readonly Talk[]>;

/** Oyuncu bu kadar oyalanınca spiker söylenir, s */
const IDLE = 6;
/** Düdükten sonra söze girme ve söz bitmediyse vazgeçme anları, s */
const ENTER = 0.3;
const GIVE_UP = 1.4;
/** Son atışın sözüyle kapanış arasındaki nefes, s */
const BREATH = 0.35;
const SLOW_POWER = 0.45;
/** Sıradan golde konuşmadan önce sessiz geçmesi gereken gol sayısı; hedef vurulduysa biri yeter */
const QUIET = 3;
/** Bu goller her zaman söz ister */
const GREAT: readonly Cue[] = ['rekor', 'can', 'alt', 'direk_gol', 'doksan'];
/** Atış öncesinde son bu kadar sohbet yinelenmez; tek sözlük durumda susulur */
const FRESH = 4;
/** Kaçan atışa laf atma olasılığı */
const TEASE = 0.7;
const NARROW = (15 * Math.PI) / 180;

type Rnd = () => number;
const one = <T>(xs: readonly T[], rnd: Rnd): T => xs[Math.floor(rnd() * xs.length)]!;

/** Atıştan önce söylenecek söz; null susar. Söz yalnızca sahada gerçekten olanı anlatır. */
export function setupCue(g: Pick<Game, 'mode' | 'index' | 'lives' | 'streak' | 'setup'>, rnd: Rnd = Math.random): Cue | null {
  const { setup: s } = g;
  const quick = g.mode === 'sure';
  if (!g.index) return quick ? 'basla_sure' : 'basla';
  const twist = ({ wind: 'ruzgar', moving: 'gezen', gold: 'altin', boss: 'usta', mega: 'dev_baraj', none: null } as const)[s.twist];
  if (g.mode === 'sonsuz' && g.lives === 1 && rnd() < 0.6) return 'son_can';
  if (twist && rnd() < (quick ? 0.25 : 0.5)) return twist;
  if (rnd() > (quick ? 0.1 : 0.3)) return null;
  const pool: Cue[] = ['baraj', 'baraj', 'hazir', 'memleket', 'memleket'];
  if (s.distance < 20) pool.push('yakin', 'yakin');
  if (s.distance > 24) pool.push('uzak', 'uzak');
  if (s.view < NARROW) pool.push('aci', 'aci');
  if (g.streak >= 3) pool.push('seride', 'seride');
  return one(pool, rnd);
}

/** Sonuca uyan söz. record: rekor bu golle geçildi. */
export function resultCue(r: ShotResult, g: Pick<Game, 'streak' | 'results'>, record: boolean, rnd: Rnd = Math.random): Cue {
  const f = r.flight;
  const o = f.outcome;
  if (o === 'goal') {
    const has = (id: string) => r.score.bonuses.some((b) => b.id === id);
    if (record) return 'rekor';
    if (r.life) return 'can';
    if (has('alt')) return 'alt';
    if (has('direk')) return 'direk_gol';
    if (r.topCorner) return 'doksan';
    if (has('hedef')) return 'hedef';
    const pool: Cue[] = ['gol', 'gol'];
    if (g.streak >= 3) pool.push('seri', 'seri');
    if (has('sert')) pool.push('sert');
    return one(pool, rnd);
  }
  // Bu atıştan önceki seri ve üst üste kaçanlar
  const before = g.results.slice(0, -1).reverse();
  const run = (goal: boolean) => {
    const i = before.findIndex((x) => (x.flight.outcome === 'goal') !== goal);
    return i < 0 ? before.length : i;
  };
  if (run(true) >= 3 && rnd() < 0.6) return 'bozuldu';
  if (run(false) >= 1 && rnd() < 0.3) return 'yine_kacti';
  // Kaleyi bulmayan her vuruşa ağır laf hakkı var; kaleci kurtardıysa ya da direkten döndüyse yok
  const off = o !== 'saved' && o !== 'post';
  if (off && rnd() < 0.45) return 'rezil';
  if (o === 'post') return 'direk';
  if (o === 'wall') return 'barajda';
  if (o === 'short') return 'kisa';
  if (rnd() < (off ? 0.35 : 0.2)) return 'kacti';
  if (f.crossing && nearMiss(o, f.crossing)) return 'kil_payi';
  if (o === 'saved') return f.strike.power < SLOW_POWER && rnd() < 0.6 ? 'yavas' : 'kurtardi';
  return o === 'over' ? 'ustten' : 'yandan';
}

/** Her durumun sözleri karışık gelir, hepsi söylenmeden hiçbiri yinelenmez. */
export class Bag {
  private left = new Map<Cue, Talk[]>();
  private last = new Map<Cue, Talk>();
  constructor(private readonly rnd: Rnd = Math.random) {}

  draw(cue: Cue): Talk {
    let left = this.left.get(cue);
    if (!left?.length) {
      left = [...LINES[cue]];
      this.left.set(cue, left);
    }
    // Torba yeni dolduysa az önce söylenen söz hemen geri gelmez
    const fresh = left.length > 1 ? left.filter((x) => x !== this.last.get(cue)) : left;
    const talk = one(fresh, this.rnd);
    left.splice(left.indexOf(talk), 1);
    this.last.set(cue, talk);
    return talk;
  }
}

export interface Mouth {
  /** Sözleri art arda söyler, öncekini keser. Dönen: her sözün süresi, s */
  speak(texts: readonly string[]): number[];
  voice(): Voice;
  hush(): void;
}

/** Maçı anlatıp aralarında atışan alaycı kadro. Oyunu hiç bekletmez: yeni sonuç eski sözü keser. */
export class Spiker {
  private bag = new Bag();
  private queue: { text: string; time: number }[] = [];
  /** Yazısı ekranda olan sözün sırası */
  private at = -1;
  private next: { cue: Cue; at: number; until: number } | null = null;
  private idle = 0;
  private nags = 0;
  /** Atış öncesinde söylenen son sohbetler */
  private recent: Talk[] = [];
  /** Son konuşulan golden beri sessiz geçilen goller */
  private quiet = 0;

  constructor(private readonly mouth: Mouth, private readonly show: (text: string | null) => void, public on: boolean, private readonly rnd: Rnd = Math.random) {}

  get talking(): boolean {
    return this.queue.length > 0;
  }

  setup(g: Game): void {
    this.idle = this.nags = 0;
    const cue = setupCue(g);
    this.next = cue && { cue, at: ENTER, until: GIVE_UP };
  }

  /** dance: golcü ve takımı bir yöre oyununa kalkacak; bunu her seferinde söyler, açılışı hep spiker yapar */
  result(r: ShotResult, g: Game, record: boolean, dance: Dance | null = null): void {
    this.next = null;
    if (!this.on) return;
    if (dance) {
      this.quiet = 0;
      return this.say([...one(LINES.nida.filter(([t]) => t![0] === 'S'), this.rnd), ...this.bag.draw(dance)]);
    }
    const cue = resultCue(r, g, record);
    if (r.flight.outcome !== 'goal') return this.rnd() < TEASE ? this.say(this.reply(g, cue)) : this.stop();
    // Her gole konuşmaz: güzel golü kaçırmaz, sıradanlarda arada bir söze girer
    if (!GREAT.includes(cue) && this.quiet < (cue === 'hedef' ? 1 : QUIET - 1)) {
      this.quiet++;
      return this.stop();
    }
    this.quiet = 0;
    // Süreye karşı oyunda nida ile şaka birlikte sığmaz
    if (g.mode === 'sure') return this.say(this.reply(g, this.rnd() < 0.35 ? 'nida' : cue));
    this.say([...this.bag.draw('nida'), ...this.bag.draw(cue)]);
  }

  /** Süreye karşı oyunda sonraki atış hemen gelir, sohbetin yalnızca ilk sözü sığar. */
  private reply(g: Game, cue: Cue): Talk {
    const talk = this.bag.draw(cue);
    return g.mode === 'sure' ? talk.slice(0, 1) : talk;
  }

  /** Son sözün bitmesini bekler, sonra kapanışı yapar. */
  over(record: boolean): void {
    this.recent = [];
    this.next = { cue: record ? 'rekor' : 'bitti', at: BREATH, until: 12 };
  }

  stop(): void {
    this.next = null;
    if (this.talking) this.mouth.hush();
    this.queue = [];
    this.caption(-1);
  }

  /** waiting: oyuncu vuruşa başlamadan bekliyor */
  update(dt: number, waiting: boolean): void {
    if (this.talking) this.follow(dt);
    if (!this.on) return;
    const n = this.next;
    if (n) {
      if (!this.talking) n.at -= dt;
      n.until -= dt;
      if (n.until < 0) this.next = null;
      else if (n.at <= 0 && !this.talking) {
        this.next = null;
        const talk = this.bag.draw(n.cue);
        if (!this.recent.includes(talk)) {
          this.recent = [talk, ...this.recent].slice(0, FRESH);
          this.say(talk);
        }
      }
    }
    this.idle = waiting && !this.talking ? this.idle + dt : 0;
    if (this.idle > IDLE * (1 + this.nags)) {
      this.nags++;
      this.say(this.bag.draw('bekle'));
    }
  }

  private say(texts: Talk): void {
    if (!this.on) return;
    const times = this.mouth.speak(texts);
    this.queue = texts.map((text, i) => ({ text, time: times[i]! }));
    this.caption(-1);
    this.follow(0);
  }

  /** Yazı sesi izler: ses başlamadan çıkmaz, susunca kalkar. Oyunun sesi kapalıysa süresiyle yürür. */
  private follow(dt: number): void {
    const v = this.mouth.voice();
    if (v === 'yolda') return;
    let i = v === 'bitti' ? this.queue.length : v;
    if (i === 'kapali') {
      i = Math.max(0, this.at);
      if ((this.queue[i]!.time -= dt) <= 0) i++;
    }
    if (i >= this.queue.length) {
      this.queue = [];
      i = -1;
    }
    this.caption(i);
  }

  private caption(i: number): void {
    if (i === this.at) return;
    this.at = i;
    this.show(this.queue[i]?.text ?? null);
  }
}
