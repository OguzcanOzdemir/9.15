// Tarayıcı projesinde node türleri yok; dosyayı yalnızca bu test okur
// @ts-expect-error
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Game, ShotResult } from '../src/core/game';
import type { Voice } from '../src/core/audio';
import type { BonusId } from '../src/core/scoring';
import { Bag, CAST, LINES, resultCue, setupCue, Spiker, type Cue } from '../src/core/spiker';
import { makeSetup, type Setup } from '../src/physics/setup';
import type { Outcome } from '../src/physics/simulate';

const setup = (o: Partial<Setup> = {}): Setup => ({ ...makeSetup(1, 0), twist: 'none', distance: 22, view: 0.4, ...o });
const game = (o: object = {}) => ({ mode: 'sonsuz', index: 3, lives: 3, streak: 0, results: [], setup: setup(), ...o }) as unknown as Game;
const shot = (outcome: Outcome, o: { bonus?: BonusId[]; top?: boolean; life?: boolean; power?: number; at?: [number, number] } = {}) =>
  ({
    flight: { outcome, strike: { power: o.power ?? 0.8 }, crossing: o.at ? { x: o.at[0], y: o.at[1], t: 1 } : null },
    score: { bonuses: (o.bonus ?? []).map((id) => ({ id, points: 1 })) }, topCorner: !!o.top, life: !!o.life,
  }) as unknown as ShotResult;
/** Rastgele seçimin verebileceği bütün sonuçlar */
const all = (f: (rnd: () => number) => Cue | null) => {
  const s = new Set<Cue | null>();
  for (let i = 0; i < 400; i++) s.add(f(Math.random));
  return s;
};

describe('spikerin sözleri', () => {
  it('olanı anlatır: baraja çarpan top için yandan aut denmez', () => {
    const g = game();
    expect(all((r) => resultCue(shot('wall'), g, false, r))).toEqual(new Set(['barajda', 'rezil']));
    expect(all((r) => resultCue(shot('post'), g, false, r))).toEqual(new Set(['direk']));
    expect(all((r) => resultCue(shot('over', { at: [0, 6] }), g, false, r))).toEqual(new Set(['ustten', 'kacti', 'rezil']));
    expect(all((r) => resultCue(shot('wide', { at: [9, 1] }), g, false, r))).toEqual(new Set(['yandan', 'kacti', 'rezil']));
    expect(all((r) => resultCue(shot('wide', { at: [3.9, 1] }), g, false, r))).toEqual(new Set(['kil_payi', 'kacti', 'rezil']));
    expect(all((r) => resultCue(shot('saved', { power: 0.2 }), g, false, r))).toEqual(new Set(['yavas', 'kurtardi', 'kacti']));
    expect(resultCue(shot('goal', { top: true }), g, false)).toBe('doksan');
    expect(resultCue(shot('goal', { bonus: ['alt'], top: true }), g, false)).toBe('alt');
    expect(resultCue(shot('goal'), g, true)).toBe('rekor');
    expect(all((r) => resultCue(shot('goal'), g, false, r))).toEqual(new Set(['gol']));
  });

  it('biten seriyi ve üst üste kaçanları fark eder', () => {
    const goal = shot('goal');
    const miss = shot('wall');
    expect(all((r) => resultCue(miss, game({ results: [goal, goal, goal, miss] }), false, r))).toEqual(new Set(['bozuldu', 'barajda', 'rezil']));
    expect(all((r) => resultCue(miss, game({ results: [goal, miss, miss] }), false, r))).toEqual(new Set(['yine_kacti', 'barajda', 'rezil']));
  });

  it('atıştan önce sahadakini söyler', () => {
    expect(setupCue(game({ index: 0 }))).toBe('basla');
    expect(setupCue(game({ index: 0, mode: 'sure' }))).toBe('basla_sure');
    const calm = all((r) => setupCue(game(), r));
    expect(calm).toEqual(new Set([null, 'baraj', 'hazir', 'memleket']));
    expect(all((r) => setupCue(game({ setup: setup({ twist: 'wind' }) }), r)).has('ruzgar')).toBe(true);
    expect(all((r) => setupCue(game({ lives: 1 }), r)).has('son_can')).toBe(true);
    expect(all((r) => setupCue(game({ mode: 'gunluk', lives: 1 }), r)).has('son_can')).toBe(false);
  });

  it('hepsi söylenmeden hiçbir söz yinelenmez', () => {
    const bag = new Bag();
    let last: readonly string[] = [];
    for (let round = 0; round < 5; round++) {
      const heard = LINES.gol.map(() => bag.draw('gol'));
      expect(new Set(heard).size).toBe(LINES.gol.length);
      expect(heard[0]).not.toBe(last);
      last = heard.at(-1)!;
    }
  });

  it('her cümlenin sahibi bellidir, kimse kendi lafına cevap vermez', () => {
    for (const talk of Object.values(LINES).flat()) {
      expect(talk.length).toBeLessThanOrEqual(3);
      talk.forEach((t, i) => {
        expect(t).toMatch(/^[SBDR]: \[[^\]]+\] [^[\]]+$/);
        expect(CAST).toHaveProperty(t[0]!);
        expect(t[0]).not.toBe(talk[i - 1]?.[0]);
      });
    }
  });

  it('kayıt paketinde her sözün sesi var', () => {
    const file = 'public/assets/spiker.bin';
    expect(existsSync(file)).toBe(true);
    const b = readFileSync(file);
    const n = b.readUInt32LE(0);
    const clips = JSON.parse(b.subarray(4, 4 + n).toString()) as Record<string, [number, number, number]>;
    expect(Object.keys(clips).sort()).toEqual(Object.values(LINES).flat(2).sort());
    for (const [from, size, sec] of Object.values(clips)) {
      expect(4 + n + from + size).toBeLessThanOrEqual(b.length);
      expect(sec).toBeGreaterThan(0.5);
      expect(sec).toBeLessThan(6);
    }
  });
});

describe('spikerin sırası', () => {
  const make = (on = true, luck = 0.5) => {
    const said: (readonly string[])[] = [];
    const seen: (string | null)[] = [];
    const s = new Spiker({ speak: (t) => (said.push(t), t.map(() => 2)), hush: () => {}, voice: () => voice.now }, (t) => seen.push(t), on, () => luck);
    /** Ses kapalıyken altyazı süresiyle yürür */
    const voice: { now: Voice } = { now: 'kapali' };
    const run = (sec: number, waiting = false) => {
      for (let t = 0; t < sec; t += 1 / 60) s.update(1 / 60, waiting);
    };
    return { s, said, seen, run, voice };
  };

  it('güzel golde önce bağırır, sonra şakasını yapar, altyazı ikisini izler', () => {
    const { s, said, seen, run } = make();
    s.result(shot('goal', { top: true }), game({ streak: 1 }), false);
    expect(LINES.nida).toContainEqual([said[0]![0]]);
    expect(LINES.doksan).toContainEqual(said[0]!.slice(1));
    run(2 * said[0]!.length + 0.1);
    expect(seen).toEqual([...said[0]!, null]);
  });

  it('süreye karşı oyunda sohbet ilk sözde kesilir', () => {
    const { s, said } = make(true, 0.4);
    for (let i = 0; i < 40; i++) s.result(shot('wall'), game({ mode: 'sure' }), false);
    for (const t of said) expect(t.length).toBe(1);
    expect(said.length).toBe(40);
  });

  it('her gole konuşmaz: sıradanın üçte birine, hedefin yarısına, güzel golün hepsine', () => {
    const talk = (o: object, n = 12) => {
      const { s, said } = make();
      for (let i = 0; i < n; i++) s.result(shot('goal', o), game(), false);
      return said.length;
    };
    expect(talk({})).toBe(4);
    expect(talk({ bonus: ['hedef'] })).toBe(6);
    expect(talk({ top: true })).toBe(12);
  });

  it.each(['guller', 'kolbasti', 'topal', 'halay'] as const)('%s oynanırken her seferinde söyler', (dance) => {
    const { s, said } = make();
    for (let i = 0; i < 6; i++) s.result(shot('goal'), game(), false, dance);
    expect(said.length).toBe(6);
    for (const t of said) expect(LINES[dance]).toContainEqual(t.slice(1));
  });

  it("Kırşehir'in Gülleri ve kolbastıda yalnızca spiker konuşur", () => {
    const { s, said } = make();
    for (const dance of ['guller', 'kolbasti'] as const) for (let i = 0; i < 12; i++) s.result(shot('goal'), game(), false, dance);
    expect(said.flat().every((t) => t[0] === 'S')).toBe(true);
  });

  it('atış öncesinde aynı sözü art arda söylemez', () => {
    const { s, said, run } = make();
    for (let i = 0; i < 60; i++) {
      s.setup(game({ setup: setup({ twist: 'wind' }) }));
      run(8);
    }
    expect(said.length).toBeGreaterThan(5);
    said.forEach((t, i) => expect(said.slice(Math.max(0, i - 4), i)).not.toContainEqual(t));
  });

  it('kaçana çoğu zaman takılır, her seferinde değil', () => {
    const { s, said } = make(true, 0.9);
    s.result(shot('wall'), game(), false);
    expect(said).toEqual([]);
  });

  it('yeni sonuç eski sözü keser, süren söz varken atış öncesi laf atılmaz', () => {
    const { s, said, run } = make();
    s.result(shot('wall'), game(), false);
    s.setup(game({ index: 0 }));
    run(1.5);
    expect(said.length).toBe(1);
    s.result(shot('wall'), game(), false);
    expect(said.length).toBe(2);
  });

  it('son atışın sözü bitmeden kapanışa geçmez, ses geç başlasa da', () => {
    const { s, said, seen, run, voice } = make();
    voice.now = 'yolda';
    s.result(shot('wall'), game(), false);
    run(1);
    expect(seen).toEqual([]);
    voice.now = 0;
    s.over(false);
    run(3);
    // Yazılı süresi doldu ama sesi sürüyor
    expect(said.length).toBe(1);
    expect(seen).toEqual([said[0]![0]]);
    voice.now = 'bitti';
    run(0.2);
    expect(said.length).toBe(1);
    expect(seen.at(-1)).toBe(null);
    run(0.3);
    expect(LINES.bitti).toContainEqual(said[1]);
  });

  it('altyazı sesi izler: ses gelmezse yazı da çıkmaz, yarıda kesilirse kalkar', () => {
    const { s, said, seen, run, voice } = make();
    const goal = () => s.result(shot('goal', { top: true }), game({ streak: 1 }), false);
    voice.now = 'yolda';
    goal();
    run(1);
    voice.now = 'bitti';
    run(0.1);
    expect(seen).toEqual([]);
    expect(s.talking).toBe(false);
    voice.now = 0;
    goal();
    run(5);
    expect(seen).toEqual([said[1]![0]]);
    voice.now = 1;
    run(0.1);
    voice.now = 'bitti';
    run(0.1);
    expect(seen).toEqual([said[1]![0], said[1]![1], null]);
  });

  it('oyalanan oyuncuya takılır, vuran oyuncuyu rahat bırakır', () => {
    const { said, run } = make();
    run(10);
    expect(said.length).toBe(0);
    run(6.2, true);
    expect(LINES.bekle).toContainEqual(said[0]);
  });

  it('susturulunca ne ses ne yazı çıkar', () => {
    const { s, said, seen, run } = make(false);
    s.setup(game({ index: 0 }));
    s.result(shot('goal'), game(), false);
    s.over(false);
    run(8, true);
    expect(said).toEqual([]);
    expect(seen).toEqual([]);
  });
});
