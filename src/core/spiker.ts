import type { Dance } from '../actors/party';
import type { Game, ShotResult } from './game';
import type { Voice } from './audio';
import RAW from './lines.json';
import { nearMiss } from './scoring';

export type Cue = keyof typeof RAW;

/** Kabindekiler: maçı ciddiye alan spiker, panik Mırtaza, kaprisli Diva ve hiçbir şeyi umursamayan Dayı */
export const CAST = { S: 'Spiker', B: 'Mırtaza', D: 'Diva', R: 'Dayı' } as const;
export type Who = keyof typeof CAST;

/** Bir sohbet: sırayla söylenen, başında konuşanın harfi ve köşeli ayraçta oyunculuk notu olan cümleler. Dosyada tek cümlelikler düz yazılır. */
export type Talk = readonly string[];
export const LINES = Object.fromEntries(Object.entries(RAW).map(([cue, talks]) => [cue, talks.map((t) => (typeof t === 'string' ? [t] : t))])) as unknown as Record<Cue, readonly Talk[]>;

/** Oyuncu bu kadar oyalanınca spiker söylenir, s */
const IDLE = 6;
/** Kalanı bu kadarsa süren sohbet yeni sonuçta da bitirilir; uzunsa o anki cümleyle kapanır, s */
const TAIL = 1.2;
/** Sıradan sonucun sözü en çok bu kadar bekler, sonra bayatlar, s */
const STALE = 1.5;
/** İlk atışta oyuncu biraz daha oyalanır, s */
const SETTLE = 1.5;
/** Oyuncunun temposu öğrenilene dek: düdükten sonuca, golden ve kaçandan sonraki düdüğe süre, s */
const PACE = { aim: 3.5, goal: 3.4, miss: 0.95 };
/** Düdükten sonra söze girme ve söz bitmediyse vazgeçme anları, s */
const ENTER = 0.3;
const GIVE_UP = 1.4;
/** Son atışın sözüyle kapanış arasındaki nefes, s */
const BREATH = 0.35;
const SLOW_POWER = 0.45;
/** Sıradan golde konuşmadan önce sessiz geçmesi gereken gol sayısı; hedef vurulduysa biri yeter */
const QUIET = 2;
/** Bu goller her zaman söz ister */
const GREAT: readonly Cue[] = ['rekor', 'can', 'alt', 'direk_gol', 'doksan'];
/** Sahneli golde spikerin, sahnenin sözünden önce sıradan bir gol sözü de söyleme olasılığı ve o sözün en uzunu, s */
const EXTRA = 0.45;
const SHORT = 3.4;
/** Duyulan söz, araya en az bu kadar başka sohbet girmeden yinelenmez: on oyundan uzun sürer */
export const REST = 150;
/** Konuşulan golde şakadan önce haykırma olasılığı; her golde olunca hep aynı şey duyuluyordu */
const CALL = 0.3;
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
  const pool: Cue[] = ['baraj', 'baraj', 'hazir', 'laf', 'laf', 'laf', 'memleket'];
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

/** Duyulan sözlerin defteri, en son duyulan sonda; oyun kapanınca da kalır */
export interface Heard extends Iterable<string> {
  has(key: string): boolean;
  /** Sona ekler; defterde varsa sona taşır */
  add(key: string): void;
}
/** Sözün kısa adı */
export const keyOf = (t: Talk): string => {
  let h = 5381;
  for (const c of t.join('|')) h = (h * 33 + c.codePointAt(0)!) >>> 0;
  return h.toString(36);
};

/** Yalnızca bellekte tutulan defter */
export function diary(first: Iterable<string> = []): Heard {
  const set = new Set(first);
  return {
    has: (k) => set.has(k),
    add(k) {
      set.delete(k);
      set.add(k);
    },
    [Symbol.iterator]: () => set[Symbol.iterator](),
  };
}

/** Eski düzende her açılışta dönüp duran sevinçler ve sözler */
export const WORN: readonly Cue[] = ['guller', 'kolbasti', 'topal', 'halay', 'balik', 'krampon', 'nida', 'hedef', 'son_can', 'doksan', 'seri'];

/** Sözleri seçer: hiç duyulmamış olan öne geçer, duyulan söz araya REST sohbet girmeden yinelenmez. */
export class Bag {
  /** heard: önceki oyunlarda duyulanlar */
  constructor(private readonly rnd: Rnd = Math.random, private readonly heard: Heard = diary()) {}

  /** cues: sırayla bakılan durumlar, ilkinde duyulmamış söz yoksa ötekine geçilir; fits: şu an söylenebilecek sözler. Hiçbiri taze değilse null */
  draw(cues: readonly Cue[], fits: (t: Talk) => boolean = () => true): Talk | null {
    const order = [...this.heard];
    const recent = new Set(order.slice(-REST));
    const find = (ok: (key: string) => boolean): Talk | null => {
      for (const cue of cues) {
        const able = LINES[cue].filter((t) => fits(t) && ok(keyOf(t)));
        if (able.length) return one(able, this.rnd);
      }
      return null;
    };
    return find((k) => !this.heard.has(k)) ?? find((k) => !recent.has(k));
  }

  /** Mutlaka söylenecek durumun en uzun süredir duyulmayan sözü */
  must(cue: Cue): Talk {
    const order = [...this.heard];
    const at = (t: Talk) => order.indexOf(keyOf(t));
    const old = Math.min(...LINES[cue].map(at));
    return one(LINES[cue].filter((t) => at(t) === old), this.rnd);
  }

  /** Söylenen söz defterin sonuna geçer; seçilip de sırası gelmeyen söz duyulmamış kalır */
  hear(t: Talk): void {
    this.heard.add(keyOf(t));
  }
}

export interface Mouth {
  /** Sözleri art arda söyler, öncekini keser. */
  speak(texts: readonly string[]): void;
  /** Sözün süresi, s */
  time(text: string): number;
  /** Süren sohbeti ilk n sözüyle bitirir */
  keep(n: number): void;
  voice(): Voice;
  hush(): void;
}

/** Maçı anlatıp aralarında atışan alaycı kadro. Oyunu hiç bekletmez, cümlesini de yarıda bırakmaz: sığmayacak söze başlamaz. */
export class Spiker {
  private readonly bag: Bag;
  private queue: { text: string; time: number }[] = [];
  /** Yazısı ekranda olan sözün sırası */
  private at = -1;
  /** O sözün başlamasından beri, s */
  private since = 0;
  /** Süren cümlenin bitmesini bekleyen söz */
  private held: { talks: Talk[]; left: number } | null = null;
  private pace = { ...PACE };
  /** Son düdükten ya da sonuçtan beri, s */
  private clock = 0;
  private after: 'aim' | 'goal' | 'miss' = 'aim';
  private next: { cues: readonly Cue[]; at: number; until: number; room: number } | null = null;
  private idle = 0;
  private nags = 0;
  /** Son konuşulan golden beri sessiz geçilen goller */
  private quiet = 0;

  constructor(private readonly mouth: Mouth, private readonly show: (text: string | null) => void, public on: boolean, private readonly rnd: Rnd = Math.random, heard?: Heard) {
    this.bag = new Bag(rnd, heard);
  }

  get talking(): boolean {
    return this.queue.length > 0;
  }

  setup(g: Game): void {
    if (this.after !== 'aim') this.learn('aim');
    this.clock = 0;
    this.idle = this.nags = 0;
    const cue = setupCue(g, this.rnd);
    const cues: readonly Cue[] = cue === 'basla' ? ['basla'] : cue === 'basla_sure' ? ['basla_sure', 'basla'] : cue ? [cue, 'hazir', 'laf'] : [];
    this.next = cue && { cues, at: ENTER, until: GIVE_UP, room: this.pace.aim + (cue === 'basla' ? SETTLE : 0) };
  }

  /** dance: golcü ve takımı bir yöre oyununa kalkacak; bunu her seferinde söyler, açılışı hep spiker yapar */
  result(r: ShotResult, g: Game, record: boolean, dance: Dance | null = null): void {
    this.next = this.held = null;
    const goal = r.flight.outcome === 'goal';
    this.learn(goal ? 'goal' : 'miss');
    if (!this.on) return;
    this.wrap();
    const cue = resultCue(r, g, record, this.rnd);
    if (dance) {
      // Sessiz geçen gollerin sayısı burada sıfırlanmaz: yoksa sahneler sıklaşınca gol sözlerine hiç sıra gelmez
      const extra = this.rnd() < EXTRA ? this.bag.draw([cue, 'gol'], (t) => t.length === 1 && t[0]![0] === 'S' && this.length(t) <= SHORT) : null;
      // Sahnenin sözü yakında duyulduysa yerine başka bir gol sözü gelir; sahne hiç sözsüz kalmaz
      const own = this.bag.draw([dance]) ?? (extra ? null : this.bag.draw(['gol', 'laf'], (t) => t.every((x) => x[0] === 'S') && this.length(t) <= SHORT) ?? this.bag.must(dance));
      return this.enter([extra, own], Infinity);
    }
    // Bir sonraki sonuca kadar olan süre
    const room = this.pace[this.after] + this.pace.aim;
    if (!goal) {
      if (this.rnd() >= TEASE) return;
      const o = r.flight.outcome;
      return this.enter([this.bag.draw([cue, 'kacti', ...(o === 'saved' || o === 'post' ? [] : ['rezil' as const]), 'laf'], this.fits(room))]);
    }
    // Her gole konuşmaz: güzel golü kaçırmaz, sıradanlarda arada bir söze girer
    if (!GREAT.includes(cue) && this.quiet < (cue === 'hedef' ? 1 : QUIET - 1)) {
      this.quiet++;
      return;
    }
    this.quiet = 0;
    // Süreye karşı oyunda nida ile şaka birlikte sığmaz
    const nida = g.mode !== 'sure' && this.rnd() < CALL ? this.bag.draw(['nida']) : null;
    const joke = this.bag.draw([cue, 'gol', 'laf'], this.fits(room - this.length(nida ?? [])));
    this.enter([nida, joke], GREAT.includes(cue) ? Infinity : STALE);
  }

  /** Biten bekleyişi tempoya işler, yenisini başlatır. Uzun dalmalar tempoyu bozmaz. */
  private learn(to: 'aim' | 'goal' | 'miss'): void {
    const p = this.pace;
    p[this.after] += (Math.min(this.clock, 2 * PACE[this.after]) - p[this.after]) / 2;
    this.after = to;
    this.clock = 0;
  }

  private length(t: Talk): number {
    return t.reduce((sum, x) => sum + this.mouth.time(x), 0);
  }

  /** Süren sözden sonra başlayınca room saniyeye, son TAIL saniyesi taşsa da sığan sözler */
  private fits(room: number): (t: Talk) => boolean {
    const max = room + TAIL - this.rest();
    return (t) => this.length(t) <= max;
  }

  /** Süren sohbetin kalanı, s */
  private rest(): number {
    const at = Math.max(0, this.at);
    return Math.max(0, this.queue.slice(at).reduce((sum, x) => sum + x.time, 0) - this.since);
  }

  /** Yeni sonuç geldi: süren sohbet az kaldıysa biter, çok kaldıysa o anki cümleyle kapanır. */
  private wrap(): void {
    if (!this.talking || this.rest() <= TAIL) return;
    const n = this.at + 1;
    // Sesi daha başlamadıysa hiç başlamasın
    if (!n) return this.stop();
    this.queue.length = n;
    this.mouth.keep(n);
  }

  /** Süren cümle varsa bitmesini bekleyip söze girer; en çok wait saniye */
  private enter(found: (Talk | null)[], wait = STALE): void {
    const talks = found.filter((t) => t !== null);
    if (!talks.length) return;
    if (this.talking) this.held = { talks, left: wait };
    else this.say(...talks);
  }

  /** Son sözün bitmesini bekler, sonra kapanışı yapar. anon: adını yazmamış misafire üyeliği söyler */
  over(record: boolean, anon = false): void {
    this.after = 'aim';
    // Kapanışın acelesi yok, her söz sığar
    this.next = { cues: anon ? ['uye', 'bitti'] : record ? ['rekor', 'bitti'] : ['bitti'], at: BREATH, until: 12, room: Infinity };
  }

  stop(): void {
    this.next = this.held = null;
    if (this.talking) this.mouth.hush();
    this.queue = [];
    this.caption(-1);
  }

  /** waiting: oyuncu vuruşa başlamadan bekliyor */
  update(dt: number, waiting: boolean): void {
    this.clock += dt;
    if (this.talking) this.follow(dt);
    if (!this.on) return;
    const h = this.held;
    if (h) {
      if (!this.talking) this.say(...h.talks);
      else if ((h.left -= dt) < 0) this.held = null;
    }
    const n = this.next;
    if (n) {
      if (!this.talking) n.at -= dt;
      n.until -= dt;
      if (n.until < 0) this.next = null;
      else if (n.at <= 0 && !this.talking) {
        this.next = null;
        // Sonuca dek sığanı söyler
        const talk = this.bag.draw(n.cues, this.fits(n.room - this.clock));
        if (talk) this.say(talk);
      }
    }
    this.idle = waiting && !this.talking ? this.idle + dt : 0;
    if (this.idle > IDLE * (1 + this.nags)) {
      this.nags++;
      const talk = this.bag.draw(['bekle', 'laf']);
      if (talk) this.say(talk);
    }
  }

  private say(...talks: Talk[]): void {
    if (!this.on) return;
    for (const t of talks) this.bag.hear(t);
    const texts = talks.flat();
    this.mouth.speak(texts);
    this.held = null;
    this.queue = texts.map((text) => ({ text, time: this.mouth.time(text) }));
    this.since = 0;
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
      if (this.since + dt >= this.queue[i]!.time) i++;
    }
    this.since += dt;
    if (i >= this.queue.length) {
      this.queue = [];
      i = -1;
    }
    this.caption(i);
  }

  private caption(i: number): void {
    if (i === this.at) return;
    // İlk söz since = 0'da başlar
    if (i !== 0) this.since = 0;
    this.at = i;
    this.show(this.queue[i]?.text ?? null);
  }
}
