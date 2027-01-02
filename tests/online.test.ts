/**
 * Gerçek Supabase'e karşı uçtan uca deneme. Yerelde: `npx supabase start`, `npm run sunucu`, sonra
 * SUPABASE_URL ve SUPABASE_KEY (publishable) verilerek `npx vitest run tests/online.test.ts`. Adres yoksa atlanır.
 * Düello ve arkadaşlık üyelik ister: yerelde e-postayla üye olunur; buluttaysa hazır üye oturumları SUPABASE_MEMBERS ile verilir (JSON dizisi).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import type { Shot } from '../src/core/judge';
import { judge } from '../src/core/judge';
import { DUEL_SHOTS, firstKicks, KICKS, setupFor } from '../src/core/rules';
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
/** Oyuncunun düello tablosundaki satırı */
const tally = async (o: Online, period: 'hafta' | 'tum' = 'tum') => {
  const me = (await o.duelists(period)).rows.find((r) => r.me);
  return me && [me.played, me.won, me.lost];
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
    const a = await member();
    a.begin('gunluk', 0, today());
    const shots: Shot[] = Array(10).fill(miss);
    shots[0] = [3, 1.8, 0, 0, 1, 1];
    shots[1] = [-3, 1.8, 0, 0, 1, 1];
    shots[2] = [2.7, 1.7, 0, 0, 1, 1];
    await wait(7);
    const v = judge('gunluk', null, today(), shots)!;
    const before = await player().played();
    const f = await a.finish(shots);
    expect(f.total).toBe(v.total);
    expect(await player().played()).toBeGreaterThan(before);
    if (v.total) expect(f.rank).toBeGreaterThan(0);
    const name = `Deneme ${Math.floor(Math.random() * 99999)}`;
    const { rows: seen, unnamed } = await a.leaders('gunluk', 'hafta');
    expect(seen.some((r) => r.me)).toBe(false);
    expect(await a.setName(`  ${name.replace(' ', '   ')} `)).toBe(name);
    const named = await a.leaders('gunluk', 'hafta');
    // Adını yazınca listeye girer, adsızların sayısından düşer
    expect(named.unnamed).toBe(unnamed! - 1);
    const row = named.rows.find((r) => r.me);
    if (v.total) expect(row).toMatchObject({ name, total: v.total, rank: f.rank });
    // İkinci oyun birincinin yerine geçmez, tabloda ikisi de durur
    a.begin('gunluk', 0, today());
    await wait(7);
    expect((await a.finish(shots)).total).toBe(v.total);
    if (v.total) expect((await a.leaders('gunluk', 'hafta')).rows.filter((r) => r.me).map((r) => r.total)).toEqual([v.total, v.total]);
    // Başkası aynı satırı kendisi sanmaz
    expect((await player().leaders('gunluk', 'hafta')).rows.some((r) => r.me)).toBe(false);
    await a.deleteAccount();
    expect((await player().leaders('gunluk', 'hafta')).rows.some((r) => r.name === name)).toBe(false);
  }, 40000);

  it('hile geçmez', async () => {
    const a = await member();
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

  it('sıralı düello: arayan iki kişi eşleşir, sırayla vurur, aynı sonucu görür, rövanş yapar', async () => {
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
    const look = { kit: 'ay', number: 7 };
    const alone = await a.room(code, look as never);
    expect(alone).toMatchObject({ rival: null, in: null, look: null });
    // Rakip gelmeden maç yoktur, önden vurulamaz
    expect(await why(a.live(alone.game, 0, { n: 0, shot: miss }))).toBe('oyun_yok');
    const rb = await b.room(code);
    const ra = await a.room(code);
    expect(rb.rival).toMatch(/^Misafir \d{4}$/);
    expect(rb.look).toEqual(look);
    expect(ra.in!).toBeGreaterThan(1);
    expect(Math.abs(ra.in! - rb.in!)).toBeLessThan(1.5);
    expect(ra.seed).toBe(rb.seed);
    // İlk vuruş tam bir kişinindir
    expect(ra.first).toBe(!rb.first);
    expect(await why(c.room(code))).toBe('duello_dolu');
    expect(await why(c.joinDuel(code))).toBe('duello_dolu');
    expect(await why(c.live(ra.game, 0))).toBe('oyun_yok');

    const [p, q] = ra.first ? [{ o: a, r: ra }, { o: b, r: rb }] : [{ o: b, r: rb }, { o: a, r: ra }];
    // Sırası gelmeyenin vuruşu sayılmaz
    expect(await q.o.live(q.r.game, 0, { n: 0, shot: miss })).toMatchObject({ kick: 0, shots: [] });
    expect(await q.o.live(q.r.game, 0, { n: 1, shot: miss })).toMatchObject({ kick: 0, shots: [] });
    const good = duelShots(ra.seed, 5);
    const sent: (Shot | null)[] = [];
    for (let n = 0; n < KICKS; n++) {
      const [me, foe] = firstKicks(n) ? [p, q] : [q, p];
      // İlk oyuncunun hepsi gol; ikincinin biri gol, birinin süresi doluyor
      const shot = me === p || n === 2 ? good[n >> 1]! : n === 5 ? null : miss;
      sent.push(shot);
      expect(await me.o.live(me.r.game, n, { n, shot })).toMatchObject({ kick: n + 1, shots: [shot] });
      // Yanıtı yolda kaybolan istek yinelenir; vuruş ikinci kez sayılmaz, değişmez de
      expect(await me.o.live(me.r.game, n, { n, shot: [1, 1, 0, 0, 1, 1] })).toMatchObject({ kick: n + 1, shots: [shot] });
      if (n === 4) expect(await why(me.o.finishDuel(me.r.game))).toBe('surmekte');
      // Rakip aynı altı sayıyı alır, başka bir şey almaz
      expect((await foe.o.live(foe.r.game, n)).shots).toEqual([shot]);
    }
    const l = await q.o.live(q.r.game, 0);
    expect(l).toMatchObject({ over: true, left: null, wants: false, kick: KICKS, shots: sent });
    const side = (first: boolean) => sent.filter((_, n) => firstKicks(n) === first);
    // İki sonuç birden yazılır; ikisi aynı anda bitirse de
    const [fp, fq] = await Promise.all([p.o.finishDuel(p.r.game), q.o.finishDuel(q.r.game)]);
    expect([fp.total, fq.total]).toEqual([true, false].map((x) => judge('duello', ra.seed, null, side(x))!.total));
    expect([fp.foe, fq.foe]).toEqual([fq.total, fp.total]);
    expect(fp.total).toBeGreaterThan(fq.total);
    expect((await p.o.viewDuel(code)).rows.map((x) => [x.rank, x.me, x.total, x.out])).toEqual([[1, true, fp.total, false], [2, false, fq.total, false]]);
    expect((await q.o.myDuels())[0]).toMatchObject({ code, total: fq.total, rank: 2, out: false, fresh: null, rival: { total: fp.total, out: false } });
    expect(await why(p.o.joinDuel(code))).toBe('duello_dolu');

    const again = await a.rematch(code);
    expect((await b.live(rb.game, KICKS)).wants).toBe(true);
    expect((await a.live(ra.game, KICKS)).wants).toBe(false);
    expect(await b.rematch(code)).toBe(again);
    await a.room(again);
    expect((await b.room(again)).in).toBeGreaterThan(1);
    expect(await why(c.rematch(code))).toBe('duello_yok');
    // Misafir adı lider tablosuna girmez
    expect(await a.myName()).toBeNull();
    for (const x of [a, b, c]) await x.deleteAccount();
  }, 60000);

  /** Linkle kurulup başlamış maç; ilk vuran önde gelir */
  const table = async () => {
    const [a, b] = await Promise.all([member(), member()]);
    const t = await a.createDuel();
    await a.room(t.code);
    await b.joinDuel(t.code);
    const rb = await b.room(t.code);
    const ra = await a.room(t.code);
    const all = [{ o: a, r: ra }, { o: b, r: rb }];
    return { code: t.code, p: all.find((x) => x.r.first)!, q: all.find((x) => !x.r.first)! };
  };

  it('düelloyu bırakan yenilir, önde olsa da', async () => {
    const { code, p, q } = await table();
    const id = Math.floor(Math.random() * 99999);
    await p.o.setName(`Kaçan ${id}`);
    await q.o.setName(`Kalan ${id}`);
    expect(await tally(p.o)).toBeUndefined();
    await p.o.live(p.r.game, 0, { n: 0, shot: duelShots(p.r.seed, 1)[0]! });
    // Sayfası yenilenen oyuncu aynı maça kaldığı yerden girer
    expect(await p.o.room(code)).toMatchObject({ game: p.r.game, first: true });
    await p.o.leaveDuel(p.r.game);
    expect(await q.o.live(q.r.game, 0, { n: 1, shot: miss })).toMatchObject({ over: true, left: 'o', kick: 1 });
    expect(await p.o.live(p.r.game, 0)).toMatchObject({ over: true, left: 'ben' });
    // Bitmiş maç bırakılınca sonuç değişmez
    await q.o.leaveDuel(q.r.game);
    expect((await q.o.finishDuel(q.r.game)).total).toBe(0);
    const { rows } = await q.o.viewDuel(code);
    expect(rows.map((x) => [x.rank, x.me, x.out])).toEqual([[1, true, false], [2, false, true]]);
    expect(rows[1]!.total).toBeGreaterThan(0);
    expect((await q.o.myDuels())[0]).toMatchObject({ rank: 1, out: false, rival: { out: true } });
    expect((await p.o.myDuels())[0]).toMatchObject({ rank: 2, out: true });
    expect([await tally(p.o), await tally(q.o)]).toEqual([[1, 0, 1], [1, 1, 0]]);
    // Hesabını silen tablodan çıkar, yendiğinin galibiyeti kalır
    const { rows: all } = await player().duelists('hafta');
    expect(all.findIndex((r) => r.name === `Kalan ${id}`)).toBeLessThan(all.findIndex((r) => r.name === `Kaçan ${id}`));
    expect(all.some((r) => r.me)).toBe(false);
    for (const x of [p, q]) await x.o.deleteAccount();
  }, 40000);

  it('bağlantısı on beş saniye kopan yenilir, kısa kopan sürdürür', async () => {
    const { p, q } = await table();
    const stay = async (s: number) => {
      let l = await q.o.live(q.r.game, 0);
      for (const end = Date.now() + s * 1000; Date.now() < end && !l.over; await wait(1)) l = await q.o.live(q.r.game, 0);
      return l;
    };
    const l = await stay(9);
    expect(l).toMatchObject({ over: false, left: null });
    expect(l.rival!.away).toBeGreaterThan(5);
    // Döndü: süre baştan işler
    expect(await p.o.live(p.r.game, 0, { n: 0, shot: miss })).toMatchObject({ kick: 1 });
    expect(await stay(9)).toMatchObject({ over: false, kick: 1 });
    expect(await stay(14)).toMatchObject({ over: true, left: 'o' });
    expect(await p.o.live(p.r.game, 0)).toMatchObject({ over: true, left: 'ben' });
    for (const x of [p, q]) await x.o.deleteAccount();
  }, 60000);

  it('eski sayfa düelloya giremez, yenilemesi istenir', async () => {
    const a = await member();
    const c = await clientOf(a);
    for (const [name, args] of [['seek', { p_fresh: true }], ['create_duel', {}], ['join_duel', { p_code: 'x' }], ['rematch', { p_code: 'x' }], ['duel_seek', { p_fresh: true }], ['duel_open', {}], ['duel_join', { p_code: 'x' }], ['duel_again', { p_code: 'x' }]] as const)
      expect((await c.rpc(name, args)).error?.message).toBe('surum');
    // Hakemin yazdığını oyuncu yazamaz
    expect((await c.rpc('record_duel', { p_game: crypto.randomUUID(), p_player: crypto.randomUUID(), p_rows: [] })).error?.code).toBe('42501');
    await a.deleteAccount();
  }, 20000);

  it('çevrim içi sayısı ve misafir puanlarının taşınması', async () => {
    const [a, b] = [player(), await member()];
    const n = (await a.hello()).online;
    expect((await a.hello()).online).toBe(n);
    // Oyunun içindeki de çevrim içidir
    expect((await a.hello(true)).online).toBe(n);
    expect((await a.players()).playing).toBeGreaterThan(0);
    expect((await b.hello()).online).toBeGreaterThan(n - 1);
    expect((await b.hello()).duels).toBeGreaterThanOrEqual(0);
    expect((await b.hello()).solo).toBeGreaterThanOrEqual(0);
    a.begin('gunluk', 0, today());
    expect(await why(a.setName('Taşınan'))).toBe('uyelik_gerek');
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
    expect(await b.myName()).toBeNull();
    await b.setName('Taşınan');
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
    const d = await member();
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

  it('şikâyet ve engel: engellenen görünmez, eşleşmez; üç üyenin bildirdiği ad kalkar', async () => {
    const [a, b, c, d] = await Promise.all([member(), member(), member(), member()]);
    const mark = Math.floor(Math.random() * 99999);
    await a.setName(`A ${mark}`);
    await b.setName(`B ${mark}`);
    const seen = async (o: Online) => (await o.find(String(mark))).map((p) => p.name);
    const [x] = await a.find(`B ${mark}`);
    await a.block(x!.tag);
    expect(await seen(a)).toEqual([]);
    expect(await seen(b)).toEqual([]);
    expect(await a.blocks()).toEqual([{ tag: x!.tag, name: `B ${mark}` }]);
    expect(await why(a.ask(x!.tag))).toBe('oyuncu_yok');
    await a.unblock(x!.tag);
    expect(await seen(a)).toEqual([`B ${mark}`]);
    for (const o of [a, c]) await o.report(x!.tag, 'ad');
    // Misafirin ve aynı üyenin yeniden bildirmesi sayılmaz
    for (const o of [player(), a]) await o.report(x!.tag, 'ad');
    expect(await b.myName()).toBe(`B ${mark}`);
    await d.report(x!.tag, 'ad');
    expect(await b.myName()).toBeNull();
    expect(await why(b.setName(`b ${mark}`))).toBe('ad_uygunsuz');
  });

  it('misafir düelloya giremez, arkadaş ekleyemez, ad veremez', async () => {
    const [a, g] = [await member(), player()];
    const id = Math.floor(Math.random() * 99999);
    await a.setName(`Üye ${id}`);
    expect(await why(g.setName(`Konuk ${id}`))).toBe('uyelik_gerek');
    const t = await a.createDuel();
    const [pa] = await g.find(`üye ${id}`);
    const tries = [g.seek(true), g.createDuel(), g.joinDuel(t.code), g.rematch(t.code), g.ask(pa!.tag), g.answer(pa!.tag, true), g.unfriend(pa!.tag)];
    expect(await Promise.all(tries.map(why))).toEqual(tries.map(() => 'uyelik_gerek'));
    // Üye misafiri bulamaz, dolayısıyla ekleyemez
    expect(await a.find(`konuk ${id}`)).toEqual([]);
    expect(await a.friends()).toEqual([]);
    expect(await g.friends()).toEqual([]);
    expect(await g.hello()).toMatchObject({ requests: 0, invite: null, member: false, name: null });
    expect(await a.hello()).toMatchObject({ member: true, name: `Üye ${id}` });
    expect(pa!.guest).toBe(false);
    // Listeyi ve düellonun kimden geldiğini görür
    expect((await g.players()).total).toBeGreaterThanOrEqual(1);
    expect(await g.viewDuel(t.code)).toMatchObject({ owner: `Üye ${id}`, mine: false });
    await g.signIn('google', 'http://localhost/');
    const next = await member();
    next.memory.setItem('9.15/tasima', g.memory.getItem('9.15/tasima')!);
    await next.move();
    // Üye olunca ad verir, eklenebilir
    await next.setName(`Konuk ${id}`);
    expect(await next.friends()).toEqual([]);
    const [pn] = await a.find(`konuk ${id}`);
    expect(await a.ask(pn!.tag)).toBe('giden');
    expect(await next.friends()).toMatchObject([{ name: `Üye ${id}`, bond: 'gelen' }]);
    await next.deleteAccount();
    await a.deleteAccount();
  }, 40000);

  it('linkle düello: ikisi birden buradayken başlar, sonuç adlarıyla kalır', async () => {
    const [ali, veli] = [await member(), await member()];
    await ali.setName('Ali');
    await veli.setName('Veli');
    const t = await ali.createDuel();
    expect(await veli.viewDuel(t.code.toUpperCase())).toMatchObject({ owner: 'Ali', mine: false, left: 3, rows: [] });
    // Linki açan, kuran gelene kadar bekler
    expect((await veli.joinDuel(t.code)).seed).toBe(t.seed);
    expect((await veli.room(t.code)).in).toBeNull();
    const ra = await ali.room(t.code);
    const rv = await veli.room(t.code);
    expect([ra.rival, rv.rival]).toEqual(['Veli', 'Ali']);
    for (let n = 0; n < KICKS; n++) {
      const [o, r] = firstKicks(n) === ra.first ? [ali, ra] : [veli, rv];
      await o.live(r.game, n, { n, shot: o === veli ? duelShots(t.seed, 5)[n >> 1]! : miss });
    }
    const his = await veli.finishDuel(rv.game);
    expect(his).toMatchObject({ duel: t.code });
    expect((await ali.finishDuel(ra.game)).total).toBe(0);
    expect((await ali.viewDuel(t.code)).rows.map((r) => [r.rank, r.name, r.me])).toEqual([[1, 'Veli', false], [2, 'Ali', true]]);
    expect((await ali.myDuels())[0]).toMatchObject({ code: t.code, total: 0, rank: 2, players: 2, rival: { name: 'Veli', total: his.total } });
    expect((await ali.viewDuel(t.code)).left).toBe(0);
    expect(await why(ali.viewDuel('yokboyle'))).toBe('duello_yok');
    expect([await tally(ali), await tally(veli), await tally(veli, 'hafta')]).toEqual([[1, 0, 1], [1, 1, 0], [1, 1, 0]]);
    // Kuran hesabını silince ötekinin sonucu kalır
    await ali.deleteAccount();
    expect(await tally(veli)).toEqual([1, 1, 0]);
    expect(await veli.viewDuel(t.code)).toMatchObject({ owner: null, rows: [{ rank: 1, name: 'Veli', me: true }] });
    await veli.deleteAccount();
  }, 60000);
});
