import { afterEach, describe, expect, it, vi } from 'vitest';
import { due } from '../src/core/nudge';
import { repair } from '../src/core/storage';
import { Online, type OnlineError, type Person } from '../src/net/online';
import { Bonds } from '../src/ui/friends';

const person = (tag: string, bond: Person['bond']): Person => ({ tag, name: tag, on: true, me: false, bond, guest: false, best: null });

describe('arkadaş listesi', () => {
  it('geç gelen eski liste az önce yapılanı geri almaz', () => {
    const b = new Bonds();
    b.set('ali', 'arkadas', 100);
    // İşlemden önce sorulmuş liste "aralarında bir şey yok" der
    expect(b.fix([person('ali', null), person('veli', 'giden')], 90).map((p) => p.bond)).toEqual(['arkadas', 'giden']);
    // Sonra sorulan listede sunucunun dediği geçer: Ali bu arada arkadaşlıktan çıkmış
    expect(b.of('ali', null, 101)).toBeNull();
  });
});

describe('üye ol hatırlatması', () => {
  it('ikinci oyunda başlar, sonra oyun ve dakika sayar, istemeyene seyrekleşir', () => {
    const min = 60000;
    expect(due({ games: 1, at: 0, no: 0 }, 1)).toBe(false);
    expect(due({ games: 2, at: 0, no: 0 }, 1)).toBe(true);
    expect(due({ games: 30, at: 1, no: 1 }, 5 * min)).toBe(false);
    expect(due({ games: 4, at: 1, no: 1 }, 50 * min)).toBe(false);
    expect(due({ games: 5, at: 1, no: 1 }, 9 * min)).toBe(true);
    expect(due({ games: 14, at: 1, no: 3 }, 500 * min)).toBe(false);
    expect(due({ games: 15, at: 1, no: 3 }, 20 * min)).toBe(false);
    expect(due({ games: 15, at: 1, no: 3 }, 41 * min)).toBe(true);
    // Telefonun saati geri alınmış
    expect(due({ games: 5, at: 500 * min, no: 0 }, min)).toBe(true);
  });

  it('kayıtta durur, bozuk kayıt baştan başlar', () => {
    expect(repair({ nudge: { games: 3, at: 5000, no: 1 } }).nudge).toEqual({ games: 3, at: 5000, no: 1 });
    expect(repair({ nudge: { games: 'x', at: -1 } }).nudge).toEqual({ games: 0, at: 0, no: 0 });
    expect(repair({}).nudge).toEqual({ games: 0, at: 0, no: 0 });
  });
});

describe('oturum', () => {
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

  /** Telefon: saklı oturumu ve sahte sunucusu. net: bağlantı var; dead: sunucu oturumu tanımıyor; late: sunucu eski anahtarı reddediyor */
  const phone = async (left: number) => {
    await import('@supabase/supabase-js');
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const world = { net: true, dead: false, late: false };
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
      return json([]);
    });
    const map = new Map([['9.15/oturum', JSON.stringify(session('uye', false, left))]]);
    const online = new Online('http://sunucu.test', 'sb_publishable_x', { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) });
    /** Zamanı yürüterek sonucu bekler */
    const run = async <T>(p: Promise<T>): Promise<T | string> => {
      let done = false;
      const q = p.catch((e: OnlineError) => e.code).finally(() => (done = true));
      for (let i = 0; i < 400 && !done; i++) await vi.advanceTimersByTimeAsync(250);
      return q;
    };
    return { online, world, seen, run, holder: () => (JSON.parse(map.get('9.15/oturum') ?? '{}') as { user?: { id: string } }).user?.id };
  };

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
