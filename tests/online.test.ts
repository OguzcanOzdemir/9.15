/**
 * Gerçek Supabase'e karşı uçtan uca deneme. Yerelde: `npx supabase start`, `npm run sunucu`, sonra
 * SUPABASE_URL ve SUPABASE_KEY (publishable) verilerek `npx vitest run tests/online.test.ts`. Adres yoksa atlanır.
 * Düello ve arkadaşlık üyelik ister: yerelde e-postayla üye olunur; buluttaysa hazır üye oturumları SUPABASE_MEMBERS ile verilir (JSON dizisi).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import type { Shot } from '../src/core/judge';
import { judge } from '../src/core/judge';
import { DUEL_SHOTS, setupFor } from '../src/core/rules';
import { repair, today } from '../src/core/storage';
import { Cloud } from '../src/net/cloud';
import { Online, OnlineError } from '../src/net/online';
import { simulate } from '../src/physics/simulate';

const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const url = env.SUPABASE_URL ?? '';
const key = env.SUPABASE_KEY ?? '';

class Memory {
  map = new Map<string, string>();
  getItem = (k: string) => this.map.get(k) ?? null;
  setItem = (k: string, v: string) => void this.map.set(k, v);
  removeItem = (k: string) => void this.map.delete(k);
}
const player = () => {
  const m = new Memory();
  return Object.assign(new Online(url, key, m), { memory: m });
};
const clientOf = (o: Online) => (o as unknown as { client(): Promise<SupabaseClient> }).client();
const ready = JSON.parse(env.SUPABASE_MEMBERS ?? '[]') as string[];
/** Giriş yapmış oyuncu */
const member = async () => {
  const p = player();
  const session = ready.pop();
  if (session) p.memory.setItem('9.15/oturum', session);
  else {
    const { error } = await (await clientOf(p)).auth.signUp({ email: `${crypto.randomUUID()}@example.com`, password: crypto.randomUUID() });
    if (error) throw error;
  }
  return p;
};
const wait = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
const why = (p: Promise<unknown>) => p.then(() => 'oldu', (e: OnlineError) => e.code);
const miss: Shot = [0, 6, 0, 0, 0.6, 1];
/** Düelloda gol atan vuruşlar arar; best kaç atışın gol olacağıdır. */
const duelShots = (seed: number, best: number): Shot[] =>
  Array.from({ length: DUEL_SHOTS }, (_, i) => {
    const s = setupFor('duello', seed, i);
    if (i < best)
      for (const p of [1, 0.8, 0.6])
        for (const x of [3.1, -3.1, 2.6, -2.6, 2, -2])
          for (const y of [1.9, 1.6, 0.6]) if (simulate(s, { x, y, sag: 0, skew: 0, power: p }, 1, true).outcome === 'goal') return [x, y, 0, 0, p, 1];
    return miss;
  });

describe.skipIf(!url)('sunucu', () => {
  it('oyun baştan sona: puanı sunucu hesaplar, tabloya adı olan girer', async () => {
    const a = player();
    a.begin('gunluk', 0, today());
    const shots: Shot[] = Array(10).fill(miss);
    shots[0] = [3, 1.8, 0, 0, 1, 1];
    shots[1] = [-3, 1.8, 0, 0, 1, 1];
    shots[2] = [2.7, 1.7, 0, 0, 1, 1];
    await wait(7);
    const v = judge('gunluk', null, today(), shots)!;
    const f = await a.finish(shots);
    expect(f.total).toBe(v.total);
    if (v.total) expect(f.rank).toBeGreaterThan(0);
    const name = `Deneme ${Math.floor(Math.random() * 99999)}`;
    expect((await a.leaders('gunluk', 'hafta')).rows.some((r) => r.me)).toBe(false);
    expect(await a.setName(`  ${name.replace(' ', '   ')} `)).toBe(name);
    const row = (await a.leaders('gunluk', 'hafta')).rows.find((r) => r.me);
    if (v.total) expect(row).toMatchObject({ name, total: v.total, rank: f.rank });
    // Başkası aynı satırı kendisi sanmaz
    expect((await player().leaders('gunluk', 'hafta')).rows.some((r) => r.me)).toBe(false);
    await a.deleteAccount();
    expect((await player().leaders('gunluk', 'hafta')).rows.some((r) => r.name === name)).toBe(false);
  }, 40000);

  it('hile geçmez', async () => {
    const a = player();
    const again = async (shots: unknown, after = 0) => {
      a.begin('sonsuz', 5, today());
      await wait(after);
      return why(a.finish(shots as Shot[]));
    };
    // Üç can bittikten sonra, sınır dışı vuruşla, süresinden önce
    expect(await again(Array(4).fill(miss))).toBe('gecersiz');
    expect(await again([[0, 1, 0, 0, 9, 1], miss, miss])).toBe('gecersiz');
    expect(await again('x')).toBe('gecersiz');
    a.begin('sure', 5, today());
    expect(await why(a.finish(Array(20).fill(miss)))).toBe('cok_hizli');
    // Tablolar ve puan yazan işlevler tarayıcıya kapalıdır
    const c = await clientOf(a);
    for (const t of ['games', 'players', 'duels']) {
      expect((await c.from(t).select('*')).error?.code).toBe('42501');
      expect((await c.from(t).insert({})).error?.code).toBe('42501');
    }
    const id = (await c.auth.getSession()).data.session!.user.id;
    const g = await c.rpc('start_game', { p_mode: 'sonsuz', p_seed: 5 });
    expect((await c.rpc('record_game', { p_game: g.data, p_player: id, p_total: 999999, p_goals: 9, p_shots: 9 })).error?.code).toBe('42501');
    expect((await c.rpc('game_to_judge', { p_game: g.data, p_player: id })).error?.code).toBe('42501');
    // Başkasının oyunu bitirilemez
    const b = player();
    b.begin('sonsuz', 1, today());
    await (b as unknown as { run: Promise<string> }).run;
    (b as unknown as { run: Promise<string> }).run = Promise.resolve(g.data as string);
    expect(await why(b.finish([miss, miss, miss]))).toBe('oyun_yok');
    expect(await why(a.setName('x'))).toBe('ad_gecersiz');
    expect(await why(a.setName('<b>ali</b>'))).toBe('ad_gecersiz');
    expect(await why(a.setName('S1KT1R git'))).toBe('ad_uygunsuz');
    expect(await why(a.setName('Klasik Müzik'))).toBe('oldu');
    await a.deleteAccount();
    await b.deleteAccount();
  }, 40000);

  it('canlı düello: arayan iki kişi eşleşir, birlikte başlar, birbirinin skorunu görür, rövanş yapar', async () => {
    const [a, b, c] = await Promise.all([member(), member(), member()]);
    expect(await a.seek(true)).toBeNull();
    // Aynı kişi kendisiyle eşleşmez
    expect(await a.seek(false)).toBeNull();
    const code = (await b.seek(true))!;
    expect(code).toHaveLength(7);
    expect(await a.seek(false)).toBe(code);
    // Üçüncü kişi eşleşmiş olanları kapmaz
    expect(await c.seek(true)).toBeNull();
    await c.stopSeek();
    const first = await a.room(code);
    expect(first).toMatchObject({ rival: null, in: null });
    const rb = await b.room(code);
    const ra = await a.room(code);
    expect(rb.rival).toMatch(/^Misafir \d{4}$/);
    expect(ra.in!).toBeGreaterThan(1);
    expect(Math.abs(ra.in! - rb.in!)).toBeLessThan(1.5);
    expect(ra.seed).toBe(rb.seed);
    expect(await why(c.room(code))).toBe('duello_yok');
    a.beginDuel(ra);
    b.beginDuel(rb);
    await wait(1);
    await a.live(ra.game, 1200, 2);
    expect((await b.live(rb.game, 100, 1)).rival).toMatchObject({ name: rb.rival, total: 1200, shots: 2, done: false });
    await wait(2);
    const fa = await a.finish(duelShots(ra.seed, 5));
    // Kesin puan uydurma canlı skorun yerine geçer
    const l = await b.live(rb.game, 100, 2);
    expect(l).toMatchObject({ next: null, rival: { total: fa.total, done: true } });
    await b.finish(duelShots(rb.seed, 1));
    expect((await b.viewDuel(code)).rows).toHaveLength(2);
    const again = await a.rematch(code);
    expect((await b.live(rb.game, 0, 5)).next).toBe(again);
    expect(await b.rematch(code)).toBe(again);
    await a.room(again);
    expect((await b.room(again)).in).toBeGreaterThan(1);
    expect(await why(c.rematch(code))).toBe('duello_yok');
    // Misafir adı lider tablosuna girmez
    expect(await a.myName()).toBeNull();
    for (const p of [a, b, c]) await p.deleteAccount();
  }, 60000);

  it('çevrim içi sayısı ve misafir puanlarının taşınması', async () => {
    const [a, b] = [player(), player()];
    const n = (await a.hello()).online;
    expect((await a.hello()).online).toBe(n);
    expect((await b.hello()).online).toBeGreaterThan(n - 1);
    a.begin('gunluk', 0, today());
    await a.setName('Taşınan');
    await wait(7);
    const { rank } = await a.finish([[3, 1.8, 0, 0, 1, 1], [-3, 1.8, 0, 0, 1, 1], ...Array<Shot>(8).fill(miss)]);
    // Giriş düğmesi, misafirin puanları için anahtarı saklar
    await a.signIn('google', 'http://localhost/');
    const token = a.memory.getItem('9.15/tasima')!;
    expect(token).toHaveLength(36);
    await b.stopSeek();
    b.memory.setItem('9.15/tasima', token);
    await b.move();
    expect(b.memory.getItem('9.15/tasima')).toBeNull();
    expect(await b.myName()).toBe('Taşınan');
    if (rank) expect((await b.leaders('gunluk', 'hafta')).rows.find((r) => r.me)).toMatchObject({ name: 'Taşınan', rank });
    // Anahtar bir kez geçer
    const c = player();
    await c.stopSeek();
    c.memory.setItem('9.15/tasima', token);
    await c.move();
    expect(await c.myName()).toBeNull();
    await b.deleteAccount();
    await c.deleteAccount();
  }, 40000);

  it('seviye ve seçimler hesapla gelir, başka hesaba yazılmaz', async () => {
    const [a, b] = [player(), player()];
    await a.stopSeek();
    await b.stopSeek();
    const id = async (o: Online) => (await clientOf(o)).auth.getUser().then((r) => r.data.user!.id);
    const [me, other] = [await id(a), await id(b)];
    // Misafirin ilerlemesi gönderilmez
    expect(await a.userId()).toBeNull();
    const phone = (raw: object) => {
      const saved = repair(raw);
      const server = { enabled: true, userId: async () => me, syncProgress: a.syncProgress.bind(a) };
      return { saved, cloud: new Cloud(server, saved, () => {}, () => {}) };
    };
    const one = phone({ xp: 5000, games: 4, rules: 3, best: { sonsuz: 640 }, look: { kit: 'karpuz', hair: 'topuz', number: 51 } });
    const two = phone({ xp: 120 });
    expect(await one.cloud.sync()).toBe(true);
    expect(await two.cloud.sync()).toBe(true);
    expect(two.saved).toMatchObject({ xp: 5120, games: 4, look: { kit: 'karpuz', hair: 'topuz', number: 51 } });
    expect(two.saved.best.sonsuz).toBe(640);
    two.saved.look.number = 8;
    two.saved.chosen = true;
    two.saved.xp += 30;
    expect(await two.cloud.sync()).toBe(true);
    for (let i = 0; i < 2; i++) expect(await one.cloud.sync()).toBe(true);
    expect(one.saved).toMatchObject({ xp: 5150, look: { number: 8 } });

    const { device, rev } = one.saved.link;
    expect(await why(a.syncProgress(other, device, 0, 0, rev, one.saved))).toBe('baska_hesap');
    expect(await why(a.syncProgress(me, device, -1, 0, rev, one.saved))).toBe('kayit_gecersiz');
    expect(await why(a.syncProgress(me, device, 0, 0, rev, { ...one.saved, ball: 'x'.repeat(5000) }))).toBe('kayit_gecersiz');
    // Öteki hesap bu kaydı görmez; silinen hesapla kayıt da gider
    expect(await b.syncProgress(other, device, 0, 0, 0, one.saved)).toMatchObject({ xp: 0, rev: 1 });
    await a.deleteAccount();
    await b.deleteAccount();
  }, 40000);

  it('arkadaşlık: arama, istek, çevrim içi listesi, düelloya çağırma', async () => {
    const [a, b, c] = [await member(), await member(), player()];
    const id = Math.floor(Math.random() * 99999);
    const [na, nb] = [`Işık ${id}`, `ÇAĞRI ${id}`];
    await a.setName(na);
    await a.hello();
    const [pa] = await c.find(`isik ${id}`);
    expect(pa).toMatchObject({ name: na, on: true, me: false, bond: null });
    expect(await why(b.ask(pa!.tag))).toBe('ad_gerek');
    await b.setName(nb);
    await b.hello();
    const all = await a.players();
    expect(all.near[0]).toMatchObject({ name: na, me: true, on: true });
    expect(all.near.some((p) => p.name === nb && !p.me)).toBe(true);
    expect(all.online).toBeGreaterThanOrEqual(all.named);
    expect(all.total).toBeGreaterThanOrEqual(2);
    // Oyunu hiç açmamış oyuncu da listededir, hesabı olmayan da listeyi görür
    const d = player();
    await d.setName(`Uzak ${id}`);
    const seen = await player().players();
    expect(seen.far.find((p) => p.name === `Uzak ${id}`)).toMatchObject({ on: false, me: false, bond: null });
    expect([...seen.near, ...seen.far].some((p) => p.me)).toBe(false);
    expect((await a.players(1)).near).toEqual([]);
    await d.deleteAccount();

    const [pb] = await a.find(`cagri ${id}`);
    expect(await a.ask(pb!.tag)).toBe('giden');
    expect((await b.hello()).requests).toBe(1);
    expect(await b.friends()).toMatchObject([{ name: na, bond: 'gelen' }]);
    // Reddedilen bunu görmez, yeniden istek de rahatsız etmez
    expect(await b.answer(pa!.tag, false)).toBeNull();
    expect(await a.ask(pb!.tag)).toBe('giden');
    expect((await b.hello()).requests).toBe(0);
    expect(await b.friends()).toEqual([]);
    // Reddeden sonradan isterse arkadaş olurlar
    expect(await why(a.createDuel().then((t) => a.callFriend(t.code, pb!.tag)))).toBe('oyuncu_yok');
    expect(await b.ask(pa!.tag)).toBe('arkadas');
    expect(await a.friends()).toMatchObject([{ name: nb, bond: 'arkadas', on: true }]);

    const t = await a.createDuel();
    await a.room(t.code);
    await a.callFriend(t.code, pb!.tag);
    expect((await b.hello()).invite).toEqual({ code: t.code, name: na });
    expect(await why(c.callFriend(t.code, pb!.tag))).toBe('uyelik_gerek');
    await b.decline(t.code);
    expect((await b.hello()).invite).toBeNull();
    expect((await a.room(t.code)).declined).toBe(true);
    await a.callFriend(t.code, pb!.tag);
    await b.joinDuel(t.code);
    expect((await b.room(t.code)).rival).toBe(na);
    expect((await b.hello()).invite).toBeNull();

    await a.unfriend(pb!.tag);
    expect(await b.friends()).toEqual([]);
    for (const p of [a, b, c]) await p.deleteAccount();
  }, 40000);

  it('misafir düelloya giremez, arkadaş ekleyemez ve göremez; ad yazması yetmez', async () => {
    const [a, g] = [await member(), player()];
    const id = Math.floor(Math.random() * 99999);
    await a.setName(`Üye ${id}`);
    await g.setName(`Konuk ${id}`);
    const t = await a.createDuel();
    const [pa] = await g.find(`üye ${id}`);
    const tries = [g.seek(true), g.createDuel(), g.joinDuel(t.code), g.rematch(t.code), g.ask(pa!.tag), g.answer(pa!.tag, true), g.unfriend(pa!.tag)];
    expect(await Promise.all(tries.map(why))).toEqual(tries.map(() => 'uyelik_gerek'));
    // Üyenin gönderdiği istek de misafire düşmez, giriş yapınca görünür
    const [pg] = await a.find(`konuk ${id}`);
    expect(await a.ask(pg!.tag)).toBe('giden');
    expect(await g.friends()).toEqual([]);
    expect(await g.hello()).toMatchObject({ requests: 0, invite: null });
    // Listeyi ve düellonun kimden geldiğini görür
    expect((await g.players()).total).toBeGreaterThanOrEqual(2);
    expect(await g.viewDuel(t.code)).toMatchObject({ owner: `Üye ${id}`, mine: false });
    await g.signIn('google', 'http://localhost/');
    const next = await member();
    next.memory.setItem('9.15/tasima', g.memory.getItem('9.15/tasima')!);
    await next.move();
    expect(await next.friends()).toMatchObject([{ name: `Üye ${id}`, bond: 'gelen' }]);
    await next.deleteAccount();
    await a.deleteAccount();
  }, 40000);

  it('düello: aynı beş frikik, bir hak, sıralama ve yeni sonuç haberi', async () => {
    const [ali, veli] = [await member(), await member()];
    await ali.setName('Ali');
    const t = await ali.createDuel();
    ali.beginDuel(t);
    await wait(3);
    const mine = await ali.finish(duelShots(t.seed, 1));
    expect(mine.duel).toBe(t.code);
    // Linkle gelen önce puanı görür, sonra oynar
    const seen = await veli.viewDuel(t.code.toUpperCase());
    expect(seen).toMatchObject({ owner: 'Ali', mine: false, left: 3 });
    expect(seen.rows).toEqual([{ rank: 1, name: 'Ali', total: mine.total, goals: expect.any(Number), me: false }]);
    await veli.setName('Veli');
    const u = await veli.joinDuel(t.code);
    expect(u.seed).toBe(t.seed);
    veli.beginDuel(u);
    await wait(3);
    // Yarıda bırakıp yeniden girebilir ama bitirdikten sonra giremez
    veli.beginDuel(await veli.joinDuel(t.code));
    await wait(3);
    const his = await veli.finish(duelShots(t.seed, 5));
    expect(his.total).toBeGreaterThan(mine.total);
    expect(await why(veli.joinDuel(t.code))).toBe('oynandi');
    expect((await ali.viewDuel(t.code)).rows.map((r) => [r.rank, r.name, r.me])).toEqual([[1, 'Veli', false], [2, 'Ali', true]]);
    const [d] = await ali.myDuels();
    expect(d).toMatchObject({ code: t.code, total: mine.total, rank: 2, players: 2, rival: { name: 'Veli', total: his.total } });
    expect(d!.fresh).toBeTruthy();
    expect((await veli.myDuels())[0]).toMatchObject({ rank: 1, fresh: null });
    expect(await why(ali.viewDuel('yokboyle'))).toBe('duello_yok');
    // Kuran hesabını silince ötekinin sonucu kalır
    await ali.deleteAccount();
    expect(await veli.viewDuel(t.code)).toMatchObject({ owner: null, rows: [{ rank: 1, name: 'Veli', me: true }] });
    await veli.deleteAccount();
  }, 60000);
});
