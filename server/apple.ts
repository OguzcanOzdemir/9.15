/**
 * Sunucu işlevi: hesabını silen oyuncunun Apple'daki iznini geri alır (App Store 5.1.1(v)). Uygulama silmeden hemen önce
 * Apple'dan taze bir kod alıp gönderir; Apple'ın verdiği anahtarlar hiçbir yerde saklanmaz.
 * Sırlar: APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_KEY ("Sign in with Apple" anahtarının .p8 dosyasının içeriği)
 */
import { env, refuse, reply, serve, whoIs } from './kimlik';

const APPLE = 'https://appleid.apple.com';
/** Uygulamanın kimliği (capacitor.config.json, appId) */
const APP = 'io.github.oguzcanozdemir.dokuzonbes';

const b64 = (x: Uint8Array | string): string => btoa(typeof x === 'string' ? x : String.fromCharCode(...x)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Apple'a uygulamanın kendisi olduğumuzu gösteren kısa ömürlü imza */
async function secret(team: string, id: string, pem: string): Promise<string> {
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const text = `${b64(JSON.stringify({ alg: 'ES256', kid: id }))}.${b64(JSON.stringify({ iss: team, iat: now, exp: now + 300, aud: APPLE, sub: APP }))}`;
  const sign = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(text));
  return `${text}.${b64(new Uint8Array(sign))}`;
}

const ask = (path: string, form: Record<string, string>) => fetch(`${APPLE}/auth/${path}`, { method: 'POST', body: new URLSearchParams(form) });

serve(async (r) => {
  const { code } = (await r.json().catch(() => ({}))) as { code?: unknown };
  if (typeof code !== 'string' || !code || code.length > 2000) return refuse('bozuk');
  if (!(await whoIs(r))) return refuse('giris_gerek', 401);
  const [team, id, key] = [env('APPLE_TEAM_ID'), env('APPLE_KEY_ID'), env('APPLE_KEY')];
  if (!team || !id || !key) return refuse('ayar_eksik', 503);
  const app = { client_id: APP, client_secret: await secret(team, id, key) };
  const got = await ask('token', { ...app, code, grant_type: 'authorization_code' });
  const { refresh_token: token } = (await got.json().catch(() => ({}))) as { refresh_token?: string };
  if (!got.ok || !token) return refuse('apple', 502);
  const gone = await ask('revoke', { ...app, token, token_type_hint: 'refresh_token' });
  return gone.ok ? reply(200, {}) : refuse('apple', 502);
});
