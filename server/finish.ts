/**
 * Sunucu işlevi: biten oyunun atışlarını yeniden hesaplar ve puanı yazar. Tarayıcının söylediği puana bakılmaz.
 * `npm run sunucu` bunu oyunun fiziğiyle birlikte supabase/functions/finish/index.js dosyasına paketler.
 */
import { ENGINE, judge, kickOf } from '../src/core/judge';
import type { Mode } from '../src/core/rules';
import { KEY, refuse, reply, serve, URL_, whoIs } from './kimlik';

const SELF: Record<string, string> = { apikey: KEY, ...(KEY.startsWith('eyJ') && { Authorization: `Bearer ${KEY}` }) };
/** Başlama isteğinin sunucuya geç varması bu kadar hoş görülür, s */
const LATE = 6;
const MAX_BODY = 60_000;

async function rpc(name: string, args: object): Promise<{ ok: boolean; data: any }> {
  const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: 'POST', headers: { ...SELF, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  return { ok: r.ok, data: await r.json().catch(() => null) };
}

serve(async (r) => {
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
});
