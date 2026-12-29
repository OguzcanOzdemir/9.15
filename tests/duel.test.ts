import { describe, expect, it } from 'vitest';
import { Game, type GameEvents } from '../src/core/game';
import { judge, kickOf, type Shot } from '../src/core/judge';
import { DUEL_SHOTS, firstKicks, KICKS, TURN_TIME } from '../src/core/rules';
import { makeRng } from '../src/physics/rng';

const quiet: GameEvents = { phase() {}, setup() {}, shot() {}, hit() {}, result() {}, replay() {}, over() {} };
const DT = 1 / 30;
const MATCHES = Number((globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env.MATCHES ?? 15);

/** Sunucudaki maç: sırası gelmeyenin ve yinelenen vuruşu almaz, geçerken JSON'a çevirir */
class Table {
  kicks: (Shot | null)[] = [];
  put(first: boolean, n: number, s: Shot | null): void {
    if (n === this.kicks.length && n < KICKS && firstKicks(n) === first) this.kicks.push(kickOf(JSON.parse(JSON.stringify(s))));
  }
  side = (first: boolean) => Array.from({ length: KICKS }, (_, n) => n).filter((n) => firstKicks(n) === first).map((n) => this.kicks[n] ?? null);
}

interface Phone {
  g: Game;
  /** Başkasının ekranında görünmemesi gerekenler */
  drawn: boolean;
  order: string[];
  now: number;
}
const phone = (table: Table, first: boolean, seed: number, lag: () => number): Phone & { net: () => void } => {
  const box: { at: number; n: number; s: Shot | null }[] = [];
  const p: Phone & { net: () => void } = {
    g: new Game({ ...quiet, kick: (n, s) => void box.push({ at: p.now + lag(), n, s }), result: () => p.order.push(p.g.mine ? 'ben' : 'o'), pass: () => p.order.push(p.g.mine ? 'ben-' : 'o-') }),
    drawn: false, order: [], now: 0,
    net() {
      while (box[0] && box[0].at <= p.now) table.put(first, box[0].n, box.shift()!.s);
      p.g.sync([...table.kicks]);
    },
  };
  p.g.start('duello', seed, first);
  return p;
};

/** İki telefon bağımsız akar; idle: vurmadan süresini doldurma olasılığı */
function match(seed: number, idle = 0, skip = 0.03): { a: Phone; b: Phone; table: Table; time: number } {
  const r = makeRng(seed);
  const table = new Table();
  const lag = () => r() * 1.2;
  const all = [phone(table, true, seed, lag), phone(table, false, seed, lag)] as const;
  const lazy = new Map<string, boolean>();
  let time = 0;
  for (; all.some((p) => p.g.phase !== 'over') && time < 400; time += DT)
    for (const [i, p] of all.entries()) {
      const { g } = p;
      p.now = time;
      const key = `${i}${g.kick}`;
      if (!lazy.has(key)) lazy.set(key, r() < idle);
      if (g.ready && !lazy.get(key) && r() < 0.03) {
        const t = g.setup.target;
        g.shoot({ x: t.x + (r() - 0.5) * 1.4, y: Math.max(0.11, t.y + (r() - 0.5)), sag: (r() - 0.5) * 3, skew: r() - 0.5, power: r() });
      }
      if (r() < skip) g.skip();
      g.update(DT);
      if (r() < 0.05) p.net();
    }
  return { a: all[0], b: all[1], table, time };
}

describe('sıralı düello', () => {
  it('sıra A B, B A, A B diye döner', () => {
    expect(Array.from({ length: KICKS }, (_, n) => (firstKicks(n) ? 'A' : 'B')).join('')).toBe('ABBAABBAABBAAB');
  });

  it('iki telefon aynı maçı aynı sonuçla bitirir, puan sunucununkiyle birdir', () => {
    let goals = 0;
    for (let seed = 1; seed <= MATCHES; seed++) {
      const { a, b, table } = match(seed, seed % 3 ? 0 : 0.25);
      expect([a.g.phase, b.g.phase, table.kicks.length]).toEqual(['over', 'over', KICKS]);
      expect([a.g.total, a.g.foe.total]).toEqual([b.g.foe.total, b.g.total]);
      expect([a.g.marks, a.g.foe.marks]).toEqual([b.g.foe.marks, b.g.marks]);
      expect(a.g.marks).toHaveLength(DUEL_SHOTS);
      for (const [p, first] of [[a, true], [b, false]] as const) {
        const v = judge('duello', seed, null, table.side(first))!;
        expect([v.total, v.goals]).toEqual([p.g.total, p.g.goals]);
        goals += v.goals;
      }
      // Herkes on dört vuruşu da sırasıyla görür
      expect(a.order.map((x) => x.replace('-', '')).join(' ')).toBe('ben o o ben ben o o ben ben o o ben ben o');
      expect(b.order.map((x) => x.replace('-', '')).join(' ')).toBe('o ben ben o o ben ben o o ben ben o o ben');
    }
    expect(goals).toBeGreaterThan(MATCHES);
  }, 60_000);

  it('sırası gelmeyen vuramaz, çizemez; rakibin vuruşu çizilirken görünmez', () => {
    const g = new Game(quiet);
    g.start('duello', 5, false);
    const s = { x: 1, y: 1, sag: 0, skew: 0, power: 0.5 };
    expect([g.mine, g.ready, g.shoot(s)]).toEqual([false, false, false]);
    g.draw(s);
    expect([g.strike, g.path]).toEqual([null, null]);
    // Rakip düşünürken oyuncunun ekranı süresiz bekler
    for (let t = 0; t < 40; t += DT) g.update(DT);
    expect([g.phase, g.kick]).toEqual(['aim', 0]);
    g.sync([[1, 1, 0, 0, 0.5, 2]]);
    g.update(DT);
    expect(g.phase).toBe('run');
    // Rakibin çizgisi hiç hazırlanmaz
    expect(g.path).toBeNull();
  });

  it('on saniyede vurmayanın hakkı yanar; parmağı topun üstündeyse çizdiği sayılır', () => {
    const sent: (Shot | null)[] = [];
    const g = new Game({ ...quiet, kick: (_, s) => void sent.push(s) });
    g.start('duello', 5, true);
    for (let t = 0; t < TURN_TIME - 0.5; t += DT) g.update(DT);
    expect(sent).toEqual([]);
    for (let t = 0; t < 1; t += DT) g.update(DT);
    expect(sent).toEqual([null]);
    expect([g.marks, g.ready]).toEqual([['miss'], false]);
    for (let t = 0; t < 2; t += DT) g.update(DT);
    expect([g.kick, g.mine]).toEqual([1, false]);

    g.start('duello', 5, true);
    for (let t = 0; t < TURN_TIME + 0.5; t += DT) {
      g.draw({ x: 2, y: 1.5, sag: 0, skew: 0, power: 0.8 });
      g.update(DT);
    }
    expect(sent[1]!.slice(0, 5)).toEqual([2, 1.5, 0, 0, 0.8]);
  });

  it('arkada kalan sayfa sunucudaki maça yetişir', () => {
    const { a, table } = match(7);
    const kicks = table.kicks.slice(0, 7);
    // Oyuncu ilk vuruştan sonra kaybolmuş, sunucu onun yerine ilerlemiş
    const g = new Game(quiet);
    g.start('duello', 7, true);
    expect(g.sync(kicks)).toBe(true);
    // 6. vuruş rakibin: atlanmaz, ekranda oynanır
    expect([firstKicks(6), g.kick, g.mine]).toEqual([false, 6, false]);
    expect(g.marks).toEqual(a.g.marks.slice(0, 3));
    expect(g.sync(kicks)).toBe(false);
    for (let t = 0; t < 12 && g.kick === 6; t += DT) g.update(DT);
    expect([g.kick, g.ready]).toEqual([7, true]);
    // Süresi geçtikten sonra yapılan vuruş sayılmaz
    g.shoot({ x: 0, y: 1, sag: 0, skew: 0, power: 1 });
    expect(g.sync([...kicks, null])).toBe(true);
    expect([g.kick, g.marks.at(-1)]).toEqual([8, 'miss']);
    // Maç bitmişse doğrudan sonuca geçer
    const h = new Game(quiet);
    h.start('duello', 7, false);
    h.sync(table.kicks);
    expect([h.phase, h.total, h.foe.total]).toEqual(['over', a.g.foe.total, a.g.total]);
  });

  it('rakip çıkınca maç biter, havadaki top sonucunu bulur', () => {
    const g = new Game(quiet);
    g.start('duello', 3, true);
    g.shoot({ x: 0, y: 1, sag: 0, skew: 0, power: 0.5 });
    g.end();
    g.update(DT);
    expect(g.phase).not.toBe('over');
    for (let t = 0; t < 12; t += DT) g.update(DT);
    expect([g.phase, g.marks.length]).toEqual(['over', 1]);
    g.start('duello', 3, false);
    g.end();
    g.update(DT);
    expect(g.phase).toBe('over');
  });

  it('ağdan gelen bozuk vuruş ıska sayılır, oyunu bozmaz', () => {
    for (const x of ['x', [1, 2], [1, 1, 0, 0, 9, 1], [NaN, 1, 0, 0, 1, 1], {}, null]) expect(kickOf(x)).toBeNull();
    expect(judge('duello', 5, null, Array(DUEL_SHOTS).fill(null))).toMatchObject({ total: 0, goals: 0 });
    expect(judge('gunluk', null, '2026-12-26', Array(10).fill(null))).toBeNull();
    // On vuruşla kurulmuş maç kendi sayısıyla biter
    expect(judge('duello', 5, null, Array(5).fill(null))).toBeNull();
    expect(judge('duello', 5, null, Array(5).fill(null), 5)).toMatchObject({ total: 0, goals: 0 });
  });

  it('maç makul sürer', () => {
    const times = Array.from({ length: 12 }, (_, i) => match(100 + i, 0, 0).time);
    const avg = times.reduce((s, x) => s + x) / times.length;
    console.log(`ortalama maç ${avg.toFixed(0)} s, en uzun ${Math.max(...times).toFixed(0)} s`);
    expect(avg).toBeLessThan(130);
    // On iki maçın hesabı yavaş makinede beş saniyeyi aşar
  }, 30000);
});
