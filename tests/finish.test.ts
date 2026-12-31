import { beforeAll, expect, it, vi } from 'vitest';
import { ENGINE, judge, PART, type Shot } from '../src/core/judge';
import { count, fresh, setupFor } from '../src/core/rules';
import { makeRng } from '../src/physics/rng';
import { simulate } from '../src/physics/simulate';

const SEED = 77;
const GAME = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';
let serve: (r: Request) => Promise<Response>;
let shots: Shot[];
/** Atışların tamamı bir kerede sayılsa çıkacak puan */
let total: number;
let saved: { p_game: string; p_total: number; p_shots: number }[] = [];
let elapsed = 1e6;

/** Hep gol atan oyuncu; sonra üç kez kaçırır */
function long(n: number): void {
  const r = makeRng(5);
  const s = fresh();
  shots = [];
  while (shots.length < n + 3) {
    const setup = setupFor('sonsuz', SEED, s.index);
    for (let i = 0; ; i++) {
      const miss = shots.length >= n;
      const k = miss ? { x: 0, y: 6, sag: 0, skew: 0, power: 0.6 } : { x: setup.target.x + (r() - 0.5) * (1 + i / 9), y: Math.max(0.11, setup.target.y + (r() - 0.5) * 1.2), sag: (r() - 0.5) * 3, skew: 0, power: 0.5 + r() / 2 };
      const f = simulate(setup, k, 1, true);
      if (f.outcome !== 'goal' && !miss) continue;
      shots.push([k.x, k.y, k.sag, k.skew, k.power, 1]);
      count('sonsuz', s, f);
      s.index++;
      break;
    }
  }
  total = s.total;
}

const ask = async (body: object) => {
  const r = await serve(new Request('http://x', { method: 'POST', headers: { Authorization: 'Bearer x' }, body: JSON.stringify({ engine: ENGINE, game: GAME, ...body }) }));
  return { status: r.status, data: await r.json() };
};

beforeAll(async () => {
  long(PART * 2 + 40);
  vi.stubGlobal('Deno', { env: { get: (k: string) => (k === 'SUPABASE_URL' ? 'http://s' : 'gizli') }, serve: (f: typeof serve) => (serve = f) });
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/user')) return Response.json({ id: 'ben' });
    const args = JSON.parse(init.body as string);
    if (url.endsWith('/game_to_judge')) return Response.json({ mode: 'sonsuz', seed: SEED, day: null, finished: false, total: null, elapsed });
    saved.push(args);
    return Response.json({ total: args.p_total, best: args.p_total, rank: 1 });
  });
  await import('../server/finish');
}, 60000);

it('uzun oyunun bütün atışları parça parça sayılır', async () => {
  saved = [];
  let at: string | undefined;
  for (let i = 0; i < 2; i++) {
    const { status, data } = await ask({ shots: shots.slice(i * PART, (i + 1) * PART), at, more: true });
    expect(status).toBe(200);
    expect(Object.keys(data)).toEqual(['at']);
    at = data.at;
  }
  expect(saved).toEqual([]);
  expect((await ask({ shots: shots.slice(2 * PART), at, more: false })).data.total).toBe(total);
  expect(saved).toMatchObject([{ p_game: GAME, p_total: total, p_shots: shots.length }]);
}, 30000);

it('ara durum değiştirilemez, başka oyunda kullanılamaz', async () => {
  const { at } = (await ask({ shots: shots.slice(0, 20), more: true })).data;
  const next = { shots: shots.slice(20, 30) };
  for (const bad of [at.replace(/"total":\d+/, '"total":9999999'), at.slice(1), 'x', '', null, 5, {}]) expect(await ask({ ...next, at: bad })).toMatchObject({ status: 422, data: { error: 'gecersiz' } });
  expect((await ask({ ...next, at, game: OTHER })).status).toBe(422);
  expect((await ask({ ...next, at })).status).toBe(200);
});

it('eski sayfanın tek parça gönderdiği oyun önceki gibi sayılır', async () => {
  const head = shots.slice(0, PART);
  expect((await ask({ shots: head })).data.total).toBe(judge('sonsuz', SEED, null, head)!.total);
  expect((await ask({ shots: shots.slice(0, PART + 1) })).status).toBe(422);
});

it('parçaların süresi toplanır', async () => {
  const { at } = (await ask({ shots: shots.slice(0, PART), more: true })).data;
  elapsed = judge('sonsuz', SEED, null, shots.slice(0, PART))!.time;
  expect(await ask({ shots: shots.slice(PART, 2 * PART), at })).toMatchObject({ status: 422, data: { error: 'cok_hizli' } });
  elapsed = 1e6;
});
