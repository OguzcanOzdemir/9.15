// server/kimlik.ts
const env = (name) => Deno.env.get(name);
const URL_ = env("SUPABASE_URL");
/** Sunucunun gizli anahtarı; yeni projelerde SECRET_KEYS içinde gelir */
const KEY = env("SUPABASE_SERVICE_ROLE_KEY") || JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}").default;
const CORS = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
	"Access-Control-Allow-Methods": "POST"
};
const reply = (status, body) => new Response(JSON.stringify(body), {
	status,
	headers: {
		...CORS,
		"Content-Type": "application/json"
	}
});
const refuse = (error, status = 400) => reply(status, { error });
/** Oturumun sahibi; anahtarı kimlik sunucusu doğrular */
async function whoIs(r) {
	const token = r.headers.get("Authorization");
	if (!token) return null;
	const u = await fetch(`${URL_}/auth/v1/user`, { headers: {
		apikey: KEY,
		Authorization: token
	} });
	return u.ok ? (await u.json()).id ?? null : null;
}
/** POST isteklerini dinler; f'nin beklenmedik hatası 'sunucu' diye döner */
function serve(f) {
	Deno.serve(async (r) => {
		if (r.method === "OPTIONS") return new Response(null, { headers: CORS });
		if (r.method !== "POST") return refuse("yontem", 405);
		try {
			return await f(r);
		} catch (e) {
			console.error(e);
			return refuse("sunucu", 500);
		}
	});
}
// server/apple.ts
/**
* Sunucu işlevi: hesabını silen oyuncunun Apple'daki iznini geri alır (App Store 5.1.1(v)). Uygulama silmeden hemen önce
* Apple'dan taze bir kod alıp gönderir; Apple'ın verdiği anahtarlar hiçbir yerde saklanmaz.
* Sırlar: APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_KEY ("Sign in with Apple" anahtarının .p8 dosyasının içeriği)
*/
const APPLE = "https://appleid.apple.com";
/** Uygulamanın kimliği (capacitor.config.json, appId) */
const APP = "io.github.oguzcanozdemir.dokuzonbes";
const b64 = (x) => btoa(typeof x === "string" ? x : String.fromCharCode(...x)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** Apple'a uygulamanın kendisi olduğumuzu gösteren kısa ömürlü imza */
async function secret(team, id, pem) {
	const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0));
	const key = await crypto.subtle.importKey("pkcs8", der, {
		name: "ECDSA",
		namedCurve: "P-256"
	}, false, ["sign"]);
	const now = Math.floor(Date.now() / 1e3);
	const text = `${b64(JSON.stringify({
		alg: "ES256",
		kid: id
	}))}.${b64(JSON.stringify({
		iss: team,
		iat: now,
		exp: now + 300,
		aud: APPLE,
		sub: APP
	}))}`;
	const sign = await crypto.subtle.sign({
		name: "ECDSA",
		hash: "SHA-256"
	}, key, new TextEncoder().encode(text));
	return `${text}.${b64(new Uint8Array(sign))}`;
}
const ask = (path, form) => fetch(`${APPLE}/auth/${path}`, {
	method: "POST",
	body: new URLSearchParams(form)
});
serve(async (r) => {
	const { code } = await r.json().catch(() => ({}));
	if (typeof code !== "string" || !code || code.length > 2e3) return refuse("bozuk");
	if (!await whoIs(r)) return refuse("giris_gerek", 401);
	const [team, id, key] = [
		env("APPLE_TEAM_ID"),
		env("APPLE_KEY_ID"),
		env("APPLE_KEY")
	];
	if (!team || !id || !key) return refuse("ayar_eksik", 503);
	const app = {
		client_id: APP,
		client_secret: await secret(team, id, key)
	};
	const got = await ask("token", {
		...app,
		code,
		grant_type: "authorization_code"
	});
	const { refresh_token: token } = await got.json().catch(() => ({}));
	if (!got.ok || !token) return refuse("apple", 502);
	return (await ask("revoke", {
		...app,
		token,
		token_type_hint: "refresh_token"
	})).ok ? reply(200, {}) : refuse("apple", 502);
});
