/** Sunucu işlevlerinin ortak işleri: yanıt ve oturumun sahibi */
declare const Deno: { env: { get(name: string): string | undefined }; serve(f: (r: Request) => Promise<Response>): void };

export const env = (name: string): string | undefined => Deno.env.get(name);
export const URL_ = env('SUPABASE_URL')!;
/** Sunucunun gizli anahtarı; yeni projelerde SECRET_KEYS içinde gelir */
export const KEY: string = env('SUPABASE_SERVICE_ROLE_KEY') || JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}').default;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST' };

export const reply = (status: number, body: object): Response => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
export const refuse = (error: string, status = 400): Response => reply(status, { error });

/** Oturumun sahibi; anahtarı kimlik sunucusu doğrular */
export async function whoIs(r: Request): Promise<string | null> {
  const token = r.headers.get('Authorization');
  if (!token) return null;
  const u = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: KEY, Authorization: token } });
  return u.ok ? ((await u.json()).id ?? null) : null;
}

/** POST isteklerini dinler; f'nin beklenmedik hatası 'sunucu' diye döner */
export function serve(f: (r: Request) => Promise<Response>): void {
  Deno.serve(async (r) => {
    if (r.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (r.method !== 'POST') return refuse('yontem', 405);
    try {
      return await f(r);
    } catch (e) {
      console.error(e);
      return refuse('sunucu', 500);
    }
  });
}
