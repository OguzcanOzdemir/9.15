// Tarayıcı projesinde node türleri yok; dosyayı yalnızca bu test okur
// @ts-expect-error
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Game, ShotResult } from '../src/core/game';
import type { Voice } from '../src/core/audio';
import type { BonusId } from '../src/core/scoring';
import { Bag, CAST, diary, keyOf, LINES, REST, resultCue, setupCue, Spiker, type Cue } from '../src/core/spiker';
import { danceOf, PARTIES } from '../src/actors/party';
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
    expect(calm).toEqual(new Set([null, 'baraj', 'hazir', 'laf', 'memleket']));
    expect(all((r) => setupCue(game({ setup: setup({ twist: 'wind' }) }), r)).has('ruzgar')).toBe(true);
    expect(all((r) => setupCue(game({ lives: 1 }), r)).has('son_can')).toBe(true);
    expect(all((r) => setupCue(game({ mode: 'gunluk', lives: 1 }), r)).has('son_can')).toBe(false);
  });

  it('duyulan söz araya yeterince sohbet girmeden yinelenmez, taze söz bitince susulur', () => {
    const bag = new Bag();
    const next = () => {
      const t = bag.draw(['gol']);
      if (t) bag.hear(t);
      return t;
    };
    const heard = LINES.gol.map(next);
    expect(new Set(heard).size).toBe(LINES.gol.length);
    expect(next()).toBe(null);
    for (const t of Object.entries(LINES).flatMap(([k, ts]) => (k === 'gol' ? [] : ts)).slice(0, REST - LINES.gol.length + 1)) bag.hear(t);
    // Defterde en geride kalan ilk söz geri gelir
    expect(next()).toBe(heard[0]);
  });

  it('özel sözler tükenince genel havuza geçer', () => {
    const bag = new Bag();
    for (const t of LINES.hedef) bag.hear(t);
    expect(LINES.gol).toContain(bag.draw(['hedef', 'gol']));
  });

  it('önceki oyunlarda duyulanlar en sona kalır', () => {
    const heard = diary(LINES.gol.slice(3).map(keyOf));
    for (const t of [...LINES.laf, ...LINES.basla, ...LINES.bitti]) heard.add(keyOf(t));
    const bag = new Bag(Math.random, heard);
    for (let i = 0; i < 20; i++) expect(LINES.gol.slice(0, 3)).toContain(bag.draw(['gol']));
  });

  it('her cümlenin sahibi bellidir, kimse kendi lafına cevap vermez', () => {
    for (const talk of Object.values(LINES).flat()) {
      expect(talk.length).toBeLessThanOrEqual(3);
      talk.forEach((t, i) => {
        expect(t).toMatch(/^[SDR]: \[[^\]]+\] [^[\]]+$/);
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
  const make = (on = true, luck: number | (() => number) = 0.5) => {
    const said: (readonly string[])[] = [];
    const seen: (string | null)[] = [];
    /** Sözlerin süresi ve yarıda kapatılan sohbetlerde söylenmesine izin verilen söz sayısı */
    const sec = { now: 0.6 };
    const kept: number[] = [];
    const s = new Spiker({ speak: (t) => void said.push(t), time: () => sec.now, keep: (n) => kept.push(n), hush: () => kept.push(0), voice: () => voice.now }, (t) => seen.push(t), on, typeof luck === 'number' ? () => luck : luck);
    /** Ses kapalıyken altyazı süresiyle yürür */
    const voice: { now: Voice } = { now: 'kapali' };
    const run = (sec: number, waiting = false) => {
      for (let t = 0; t < sec; t += 1 / 60) s.update(1 / 60, waiting);
    };
    return { s, said, seen, run, voice, sec, kept };
  };

  it('güzel golde önce bağırır, sonra şakasını yapar, altyazı ikisini izler', () => {
    const { s, said, seen, run } = make(true, 0.1);
    s.result(shot('goal', { top: true }), game({ streak: 1 }), false);
    expect(LINES.nida).toContainEqual([said[0]![0]]);
    expect(LINES.doksan).toContainEqual(said[0]!.slice(1));
    run(0.6 * said[0]!.length + 0.1);
    expect(seen).toEqual([...said[0]!, null]);
  });

  it('sıradaki sonuca sığmayacak sohbete hiç başlamaz, tempoyu oyuncudan öğrenir', () => {
    const { s, said, run, sec } = make(true, 0.4);
    const play = (aim: number) => {
      for (let i = 0; i < 12; i++) {
        s.setup(game({ setup: setup({ twist: 'wind' }) }));
        run(aim);
        s.result(shot('wall'), game(), false);
        run(1);
      }
      return said.splice(0);
    };
    sec.now = 1.8;
    expect(play(6).some((t) => t.length > 1)).toBe(true);
    play(1);
    const fast = play(1);
    expect(fast.length).toBeGreaterThan(6);
    for (const t of fast) expect(t.length).toBe(1);
  });

  it('her gole konuşmaz: sıradanın ve hedefin yarısına, güzel golün hepsine', () => {
    const talk = (o: object, n = 12) => {
      const { s, said, run } = make();
      for (let i = 0; i < n; i++) {
        s.result(shot('goal', o), game(), false);
        run(8);
      }
      return said.length;
    };
    expect(talk({})).toBe(6);
    expect(talk({ bonus: ['hedef'] })).toBe(6);
    expect(talk({ top: true })).toBe(12);
  });

  it.each(PARTIES.flatMap((k) => danceOf(k) ?? []))('%s oynanırken her seferinde söyler', (dance) => {
    const { s, said, run } = make();
    for (let i = 0; i < 6; i++) {
      s.result(shot('goal'), game(), false, dance);
      run(8);
    }
    expect(said.length).toBe(6);
    // Önce sahnenin kendi sözleri; tükenince spiker başka bir gol sözü söyler
    const own = LINES[dance].length;
    for (const t of said.slice(0, own)) expect(LINES[dance]).toContainEqual(t);
    expect(new Set(said.map((t) => t.join('|'))).size).toBe(6);
    for (const t of said.slice(own)) expect(t.every((x) => x[0] === 'S')).toBe(true);
  });

  it("Kırşehir'in Gülleri ve kolbastıda yalnızca spiker konuşur", () => {
    const { s, said, run } = make();
    for (const dance of ['guller', 'kolbasti'] as const)
      for (let i = 0; i < 12; i++) {
        s.result(shot('goal'), game(), false, dance);
        run(8);
      }
    expect(said.length).toBe(24);
    expect(said.flat().every((t) => t[0] === 'S')).toBe(true);
  });

  it('sahneli goller araya girse de sıradan gol sözlerine sıra gelir', () => {
    const { s, said, run } = make();
    for (let i = 0; i < 12; i++) {
      s.result(shot('goal'), game(), false, i % 2 ? 'halay' : null);
      run(8);
    }
    const gol = LINES.gol.map((t) => t.join('|'));
    expect(said.filter((t) => gol.includes(t.join('|'))).length).toBeGreaterThanOrEqual(3);
  });

  it('sahnenin sözünden önce arada bir sıradan bir gol sözü de söyler', () => {
    const { s, said, run } = make(true, 0.1);
    s.result(shot('goal'), game(), false, 'halay');
    run(8);
    expect(LINES.gol).toContainEqual([said[0]![0]]);
    expect(LINES.halay).toContainEqual(said[0]!.slice(1));
  });

  it('uzun oyunda bile hiçbir cümle yinelenmez', () => {
    const { s, said, run } = make(true, Math.random);
    for (let i = 0; i < 80; i++) {
      s.setup(game({ index: i, setup: setup({ twist: 'wind' }) }));
      run(4);
      s.result(shot(i % 4 ? 'goal' : 'wall', { bonus: i % 2 ? ['hedef'] : [] }), game(), false);
      run(4);
    }
    const all = said.flat();
    expect(all.length).toBeGreaterThan(60);
    expect(new Set(all).size).toBe(all.length);
  });

  it('sırası gelmeden bayatlayan söz duyulmuş sayılmaz', () => {
    const heard = diary();
    const s = new Spiker({ speak: () => {}, time: () => 5, keep: () => {}, hush: () => {}, voice: () => 0 }, () => {}, true, () => 0, heard);
    s.result(shot('goal'), game(), false, 'guller');
    const n = [...heard].length;
    s.result(shot('wall'), game(), false);
    for (let i = 0; i < 180; i++) s.update(1 / 60, false);
    expect([...heard].length).toBe(n);
  });

  it('kaçana çoğu zaman takılır, her seferinde değil', () => {
    const { s, said } = make(true, 0.9);
    s.result(shot('wall'), game(), false);
    expect(said).toEqual([]);
  });

  it('yeni sonuç cümleyi ortasından kesmez: süren cümle biter, sonra yenisi söylenir', () => {
    const { s, said, seen, run, sec, kept } = make(true, 0.1);
    sec.now = 2;
    s.result(shot('goal'), game(), false, 'halay');
    run(0.2);
    s.setup(game({ index: 0 }));
    run(0.8);
    s.result(shot('goal', { top: true }), game(), false);
    // Haykırış sürüyor, ardındaki şakalar düşer
    expect(kept).toEqual([1]);
    expect(said.length).toBe(1);
    run(0.8);
    expect(said.length).toBe(1);
    run(0.4);
    expect(said.length).toBe(2);
    expect(seen.slice(0, 2)).toEqual([said[0]![0], null]);
  });

  it('bitmesine az kalan sohbeti yeni sonuçta da tamamlar, sıradan söz çok beklerse söylenmez', () => {
    const { s, said, run, sec, kept } = make();
    sec.now = 2;
    s.result(shot('goal'), game(), false, 'guller');
    run(3);
    s.result(shot('wall'), game(), false);
    expect(kept).toEqual([]);
    sec.now = 3;
    run(4);
    said.length = 0;
    s.result(shot('goal'), game(), false, 'guller');
    run(0.5);
    s.result(shot('wall'), game(), false);
    run(6);
    expect(said.length).toBe(1);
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
    run(0.5);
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
