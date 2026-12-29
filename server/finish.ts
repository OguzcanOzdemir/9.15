/**
 * Sunucu işlevi: biten oyunun atışlarını yeniden hesaplar ve puanı yazar. Tarayıcının söylediği puana bakılmaz.
 * `npm run sunucu` bunu oyunun fiziğiyle birlikte supabase/functions/finish/index.js dosyasına paketler.
 */
import { ENGINE, judge, kickOf } from '../src/core/judge';
import type { Mode } from '../src/core/rules';

declare const Deno: { env: { get(name: string): string | undefined }; serve(f: (r: Request) => Promise<Response>): void };

const URL_ = Deno.env.get('SUPABASE_URL')!;
/** Sunucunun gizli anahtarı; yeni projelerde SECRET_KEYS içinde gelir */
const KEY: string = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default;
const SELF: Record<string, string> = { apikey: KEY, ...(KEY.startsWith('eyJ') && { Authorization: `Bearer ${KEY}` }) };
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST' };
/** Başlama isteğinin sunucuya geç varması bu kadar hoş görülür, s */
const LATE = 6;
const MAX_BODY = 60_000;

const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const refuse = (error: string, status = 400) => reply(status, { error });

async function rpc(name: string, args: object): Promise<{ ok: boolean; data: any }> {
  const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: 'POST', headers: { ...SELF, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  return { ok: r.ok, data: await r.json().catch(() => null) };
}

/** Oturumun sahibi; anahtarı kimlik sunucusu doğrular */
async function whoIs(r: Request): Promise<string | null> {
  const token = r.headers.get('Authorization');
  if (!token) return null;
  const u = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: KEY, Authorization: token } });
  return u.ok ? ((await u.json()).id ?? null) : null;
}

Deno.serve(async (r) => {
  if (r.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (r.method !== 'POST') return refuse('yontem', 405);
  try {
    const text = await r.text();
    if (text.length > MAX_BODY) return refuse('cok_uzun', 413);
    let body: any;
    try {
      body = JSON.parse(text);
    } catch {
      return refuse('bozuk');
    }
    if (body?.engine !== ENGINE) return refuse('surum', 409);
    if (typeof body.game !== 'string' || !/^[0-9a-f-]{36}$/.test(body.game)) return refuse('bozuk');
    const player = await whoIs(r);
    if (!player) return refuse('giris_gerek', 401);
    const { ok, data: g } = await rpc('game_to_judge', { p_game: body.game, p_player: player });
    if (!ok) return refuse('sunucu', 502);
    if (!g) return refuse('oyun_yok', 404);
    // Sıralı düelloda vuruşlar sunucudadır; biten maçın iki puanı birlikte yazılır
    if (g.sides) {
      if (!g.over) return refuse('surmekte', 409);
      const rows = g.sides.map((s: { player: string; shots: unknown[] }) => ({ player: s.player, ...judge('duello', g.seed, null, s.shots.map(kickOf), s.shots.length) }));
      const w = await rpc('record_duel', { p_game: body.game, p_player: player, p_rows: rows });
      return w.ok ? reply(200, w.data) : refuse('sunucu', 502);
    }
    // Bitmiş oyunun puanı değişmez; record_game kayıtlı sonucu geri verir
    let v = { total: g.total ?? 0, goals: 0, time: 0 };
    if (!g.finished) {
      const j = judge(g.mode as Mode, g.seed, g.day, body.shots);
      if (!j) return refuse('gecersiz', 422);
      if (g.elapsed < j.time - LATE) return refuse('cok_hizli', 422);
      v = j;
    }
    const w = await rpc('record_game', { p_game: body.game, p_player: player, p_total: v.total, p_goals: v.goals, p_shots: Array.isArray(body.shots) ? body.shots.length : 0 });
    return w.ok ? reply(200, w.data) : refuse('sunucu', 502);
  } catch (e) {
    console.error(e);
    return refuse('sunucu', 500);
  }
});
