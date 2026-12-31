import { afterEach, describe, expect, it, vi } from 'vitest';
import { PART, type Shot } from '../src/core/judge';
import { Online, type OnlineError } from '../src/net/online';

const seg = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const now = () => Math.floor(Date.now() / 1000);
const session = (id: string, anon: boolean, left: number) => ({
  access_token: `${seg({ alg: 'HS256', typ: 'JWT' })}.${seg({ sub: id, exp: now() + left, is_anonymous: anon })}.x`, token_type: 'bearer', expires_in: 3600, expires_at: now() + left, refresh_token: `r-${id}`,
  user: { id, is_anonymous: anon, app_metadata: { provider: anon ? undefined : 'google' }, user_metadata: {}, aud: 'authenticated', created_at: '' },
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Telefon: saklı oturumu ve sahte sunucusu. net: bağlantı var; dead: sunucu oturumu tanımıyor; late: sunucu eski anahtarı reddediyor; refuse: oyunu saymama nedeni; old: sunucu işlevi parça tanımıyor */
const phone = async (left: number) => {
  await import('@supabase/supabase-js');
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const world = { net: true, dead: false, late: false, refuse: '', old: false };
  /** Sunucuya varan oyun parçaları */
  const parts: { shots: Shot[]; at?: string; more?: boolean }[] = [];
  const seen: string[] = [];
  vi.stubGlobal('fetch', async (u: string | URL | Request, o?: RequestInit) => {
    const url = new URL(typeof u === 'string' ? u : u instanceof URL ? u.href : u.url);
    if (!world.net) throw new TypeError('Failed to fetch');
    const auth = new Headers(o?.headers).get('Authorization') ?? '';
    const who = auth.includes('.') ? (JSON.parse(atob(auth.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as { sub: string }).sub : 'yabancı';
    seen.push(`${url.pathname.split('/').pop()} ${who}`);
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });
    if (url.pathname.endsWith('/token')) {
      world.late = false;
      return world.dead ? json({ code: 'refresh_token_not_found', message: 'yok' }, 400) : json(session('uye', false, 3600));
    }
    if (url.pathname.endsWith('/signup')) return json(session('misafir', true, 3600));
    if (world.late) return json({ code: 'PGRST303', message: 'JWT expired' }, 401);
    if (url.pathname.endsWith('/start_game')) return json('oyun-1');
    if (url.pathname.endsWith('/finish')) {
      const part = JSON.parse(o!.body as string);
      parts.push(part);
      if (world.refuse) return json({ error: world.refuse }, 422);
      return part.more && !world.old ? json({ at: `ara-${parts.length}` }) : json({ total: 900, rank: 2 });
    }
    return json([]);
  });
  const map = new Map([['9.15/oturum', JSON.stringify(session('uye', false, left))]]);
  /** Sayfayı yeniden açar */
  const open = () => new Online('http://sunucu.test', 'sb_publishable_x', { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) });
  /** Zamanı yürüterek sonucu bekler */
  const run = async <T>(p: Promise<T>): Promise<T | string> => {
    let done = false;
    const q = p.catch((e: OnlineError) => e.code).finally(() => (done = true));
    for (let i = 0; i < 400 && !done; i++) await vi.advanceTimersByTimeAsync(250);
    return q;
  };
  return { online: open(), open, map, world, seen, parts, run, holder: () => (JSON.parse(map.get('9.15/oturum') ?? '{}') as { user?: { id: string } }).user?.id };
};

describe('uzun oyun', () => {
  const long = Array.from({ length: 2 * PART + 5 }, (_, i): Shot => [i / 1000, 1, 0, 0, 0.5, 1]);

  it('parça parça gider, her parça öncekinin ara durumunu taşır', async () => {
    const { online, parts, map, run } = await phone(3000);
    online.begin('sonsuz', 5, '');
    expect(await run(online.finish(long))).toEqual({ total: 900, rank: 2 });
    expect(parts.map((p) => [p.shots.length, p.at, p.more])).toEqual([[PART, undefined, true], [PART, 'ara-1', true], [5, 'ara-2', false]]);
    expect(parts.flatMap((p) => p.shots)).toEqual(long);
    expect(map.has('9.15/bekleyen')).toBe(false);
  });

  it('parça tanımayan sunucu oyunun başını sayar', async () => {
    const { online, parts, world, run } = await phone(3000);
    world.old = true;
    online.begin('sonsuz', 5, '');
    expect(await run(online.finish(long))).toEqual({ total: 900, rank: 2 });
    expect(parts).toHaveLength(1);
  });

  it('tam parçalık oyun tek istekte biter', async () => {
    const { online, parts, run } = await phone(3000);
    online.begin('sonsuz', 5, '');
    await run(online.finish(long.slice(0, PART)));
    expect(parts.map((p) => p.more)).toEqual([false]);
  });
});

describe('oturum', () => {
  it('bağlantı kopukken anahtarı yenilenemeyen üye yabancı ya da misafir sayılmaz', async () => {
    const { online, world, seen, run, holder } = await phone(-10);
    world.net = false;
    // Liste herkesin yanında "Ekle" ile gelmektense hiç gelmez
    expect(await run(online.players())).toBe('baglanti');
    expect(await run(online.friends())).toBe('baglanti');
    expect(await run(online.account())).toBe('google');
    world.net = true;
    await vi.advanceTimersByTimeAsync(10000);
    expect(await run(online.players())).toEqual([]);
    expect(await run(online.account())).toBe('google');
    expect(holder()).toBe('uye');
    expect(seen).toContain('players uye');
    expect(seen.some((x) => x.startsWith('signup') || x === 'players yabancı')).toBe(false);
  });

  it('telefonun saati geriyse anahtar yenilenir, üyelik düşmez', async () => {
    const { online, world, seen, run, holder } = await phone(3000);
    world.late = true;
    expect(await run(online.friends())).toEqual([]);
    expect(holder()).toBe('uye');
    expect(seen.filter((x) => !x.startsWith('token'))).toEqual(['my_friends uye', 'my_friends uye']);
  });

  it('sunucunun artık tanımadığı oturumda oyun misafir olarak sürer', async () => {
    const { online, world, run, holder } = await phone(-10);
    world.dead = true;
    expect(await run(online.stopSeek())).toEqual([]);
    expect(holder()).toBe('misafir');
    expect(await run(online.account())).toBeNull();
  });
});

describe('biten oyunun puanı', () => {
  const shots: Shot[] = [[1, 2, 0, 0, 1, 1]];
  const kept = (map: Map<string, string>) => (JSON.parse(map.get('9.15/bekleyen') ?? '[]') as { game: string }[]).map((o) => o.game);

  it('oyun biterken internet yoksa saklanır, sayfa yeniden açılsa da bağlanınca bir kez gönderilir', async () => {
    const { online, open, map, world, seen, run } = await phone(3000);
    online.begin('sonsuz', 5, '');
    await vi.advanceTimersByTimeAsync(30000);
    world.net = false;
    expect(await run(online.finish(shots))).toBe('saklandi');
    expect(kept(map)).toEqual(['oyun-1']);
    const next = open();
    expect(await run(next.settle())).toBeNull();
    expect(kept(map)).toEqual(['oyun-1']);
    world.net = true;
    // Başarısız denemenin ardından bir dakika beklenir
    expect(await run(next.settle())).toBeNull();
    await vi.advanceTimersByTimeAsync(60000);
    expect(await run(next.settle())).toEqual({ total: 900, rank: 2 });
    expect(await run(next.settle())).toBeNull();
    expect(kept(map)).toEqual([]);
    expect(seen.filter((x) => x.startsWith('finish'))).toEqual(['finish uye']);
  });

  it('oyun internetsiz başlasa da bağlantı bitmeden gelirse sayılır', async () => {
    const { online, map, world, seen, run } = await phone(3000);
    world.net = false;
    online.begin('sonsuz', 5, '');
    await vi.advanceTimersByTimeAsync(25000);
    world.net = true;
    await vi.advanceTimersByTimeAsync(6000);
    expect(await run(online.finish(shots))).toEqual({ total: 900, rank: 2 });
    expect(seen.filter((x) => x.startsWith('start_game'))).toHaveLength(1);
    expect(kept(map)).toEqual([]);
  });

  it('sunucu kimliği o an soramadıysa puan silinmez, sonra gönderilir', async () => {
    const { online, world, run } = await phone(3600);
    online.begin('sonsuz', 7, '');
    world.refuse = 'giris_gerek';
    expect(await run(online.finish([[0, 6, 0, 0, 0.6, 1]]))).toBe('saklandi');
    world.refuse = '';
    await vi.advanceTimersByTimeAsync(60000);
    expect(await run(online.settle())).toMatchObject({ total: 900 });
    expect(await run(online.settle())).toBeNull();
  });

  it('sunucunun saymadığı oyun saklanmaz, bırakılan oyun yeniden denenmez', async () => {
    const { online, map, world, seen, run } = await phone(3000);
    world.refuse = 'cok_hizli';
    online.begin('sonsuz', 5, '');
    expect(await run(online.finish(shots))).toBe('cok_hizli');
    expect(kept(map)).toEqual([]);
    world.net = false;
    online.begin('sonsuz', 6, '');
    online.drop();
    await vi.advanceTimersByTimeAsync(60000);
    world.net = true;
    await vi.advanceTimersByTimeAsync(60000);
    expect(seen.filter((x) => x.startsWith('start_game'))).toHaveLength(1);
  });
});
