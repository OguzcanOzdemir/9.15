/**
 * İmzasız iOS arşivini imzalayıp App Store Connect'e yükler (.github/workflows/appstore.yml).
 *   node tools/ios_yukle.mjs <App.xcarchive> <yapı numarası>
 * Xcode'un kendi imzası kullanılmaz: takım adında ASCII dışı harf olunca imza kendi koşulunu sağlamaz ve Apple
 * geri çevirir (90035, developer.apple.com/forums/thread/843700). Sertifika ve profil her yükleme için yeniden
 * alınır, hiçbir anahtar saklanmaz. Sertifikası iptal edilen yapıyı Apple geçersiz sayabildiği için
 * (developer.apple.com/support/certificates) son yüklemeninki yerinde kalır, yalnızca öncekiler geri verilir:
 * uygulama incelemedeyken yeni yükleme yapılmaz.
 */
import { execFileSync } from 'node:child_process';
import { randomUUID, sign } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = 'com.gol915.frikik';
const API = process.env.ASC_API ?? 'https://api.appstoreconnect.apple.com';
/** Apple'ın yapıyı işlemesi için beklenen en uzun süre, dakika */
const WAIT = 25;
/** Bu aracın aldığı profiller adlarından tanınır */
const NAME = '9.15 Frikik ';

const [archive, build] = process.argv.slice(2);
const { APPLE_TEAM_ID: team, ASC_KEY_ID: keyId, ASC_ISSUER_ID: issuer, ASC_KEY: key } = process.env;
const dir = mkdtempSync(join(tmpdir(), 'imza-'));
const file = (name) => join(dir, name);
const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

function token() {
  const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const body = `${part({ alg: 'ES256', kid: keyId, typ: 'JWT' })}.${part({ iss: issuer, iat: now, exp: now + 600, aud: 'appstoreconnect-v1' })}`;
  return `${body}.${sign('sha256', Buffer.from(body), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}

async function api(method, path, data) {
  const send = () => fetch(`${API}/v1/${path}`, {
    method,
    headers: { authorization: `Bearer ${token()}`, 'content-type': 'application/json' },
    body: data && JSON.stringify({ data }),
  });
  // Dakikalar süren yüklemede Apple açık bağlantıyı kapatır, ilk istek boşa düşer. Kayıt açan POST yinelenmez
  const again = async (left) => send().catch(async (e) => {
    if (method === 'POST' || !left) throw e;
    await new Promise((done) => setTimeout(done, 3000));
    return again(left - 1);
  });
  const res = await again(4);
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text}`);
  return text ? JSON.parse(text).data : null;
}

/** Sertifikayı yalnızca codesign'ın kullanabildiği geçici bir anahtarlığa koyar, parmak izini döndürür */
function keychain(certificate) {
  const chain = file('imza.keychain-db');
  const secret = randomUUID();
  const ssl = '/usr/bin/openssl';
  writeFileSync(file('sertifika.cer'), certificate);
  run(ssl, 'x509', '-inform', 'DER', '-in', file('sertifika.cer'), '-out', file('sertifika.pem'));
  run(ssl, 'pkcs12', '-export', '-inkey', file('anahtar.pem'), '-in', file('sertifika.pem'), '-out', file('imza.p12'), '-passout', `pass:${secret}`);
  run('curl', '-sSfo', file('ara.cer'), 'https://www.apple.com/certificateauthority/AppleWWDRCAG3.cer');
  run('security', 'create-keychain', '-p', secret, chain);
  run('security', 'set-keychain-settings', '-lut', '3600', chain);
  run('security', 'unlock-keychain', '-p', secret, chain);
  run('security', 'import', file('ara.cer'), '-k', chain);
  run('security', 'import', file('imza.p12'), '-k', chain, '-P', secret, '-T', '/usr/bin/codesign');
  run('security', 'set-key-partition-list', '-S', 'apple-tool:,apple:', '-s', '-k', secret, chain);
  run('security', 'list-keychains', '-d', 'user', '-s', chain, 'login.keychain-db');
  return run(ssl, 'x509', '-in', file('sertifika.pem'), '-noout', '-fingerprint', '-sha1').split('=')[1].trim().replaceAll(':', '');
}

function signApp(app, identity, profile) {
  writeFileSync(join(app, 'embedded.mobileprovision'), profile);
  writeFileSync(file('profil.plist'), run('security', 'cms', '-D', '-i', join(app, 'embedded.mobileprovision')));
  const rights = file('yetkiler.plist');
  run('plutil', '-extract', 'Entitlements', 'xml1', '-o', rights, file('profil.plist'));
  // Profildeki "bütün anahtarlıklar" izni imzaya yazılmaz; uygulama ortak anahtarlık kullanmıyor
  run('plutil', '-remove', 'keychain-access-groups', rights);
  run('plutil', '-extract', 'com\\.apple\\.developer\\.applesignin', 'xml1', '-o', '-', rights);

  const frameworks = join(app, 'Frameworks');
  const inner = existsSync(frameworks) ? readdirSync(frameworks).map((name) => join(frameworks, name)) : [];
  for (const path of inner) run('codesign', '--force', '--sign', identity, path);
  run('codesign', '--force', '--sign', identity, '--entitlements', rights, app);
  for (const path of [...inner, app]) run('codesign', '--verify', '--strict', '--verbose=2', path);
}

/** Apple yapıyı işlerken sertifika geçerli kalmalı */
async function processed() {
  const [app] = await api('GET', `apps?filter[bundleId]=${APP}`);
  for (let i = 0; i < WAIT * 2; i++) {
    const [found] = await api('GET', `builds?filter[app]=${app.id}&filter[version]=${build}`);
    const state = found?.attributes.processingState;
    console.log(`Apple: ${state ?? 'henüz görünmüyor'}`);
    if (state === 'VALID') return;
    if (state && state !== 'PROCESSING') throw new Error(`Apple yapıyı kabul etmedi: ${state}`);
    await new Promise((done) => setTimeout(done, 30_000));
  }
  throw new Error(`Apple yapıyı ${WAIT} dakikada işlemedi`);
}

/** Önceki yüklemelerin profilleri ve sertifikaları */
async function older(profileId) {
  const mine = (await api('GET', 'profiles?limit=200')).filter((p) => p.attributes.name.startsWith(NAME) && p.id !== profileId);
  const held = await Promise.all(mine.map((p) => api('GET', `profiles/${p.id}/certificates`)));
  return [...mine.map((p) => `profiles/${p.id}`), ...new Set(held.flat().map((c) => `certificates/${c.id}`))];
}

/** Geri verilecekler: yükleme yarıda kalırsa yeni alınanlar, biterse öncekiler */
let issued = [];
try {
  run('/usr/bin/openssl', 'req', '-new', '-newkey', 'rsa:2048', '-nodes', '-keyout', file('anahtar.pem'), '-out', file('istek.csr'), '-subj', '/CN=9.15 Frikik');
  const csrContent = run('cat', file('istek.csr'));
  const certificate = await api('POST', 'certificates', { type: 'certificates', attributes: { certificateType: 'DISTRIBUTION', csrContent } });
  issued.unshift(`certificates/${certificate.id}`);

  const bundle = (await api('GET', `bundleIds?filter[identifier]=${APP}`)).find((b) => b.attributes.identifier === APP);
  const profile = await api('POST', 'profiles', {
    type: 'profiles',
    attributes: { name: `${NAME}${build} ${Date.now()}`, profileType: 'IOS_APP_STORE' },
    relationships: {
      bundleId: { data: { type: 'bundleIds', id: bundle.id } },
      certificates: { data: [{ type: 'certificates', id: certificate.id }] },
    },
  });
  issued.unshift(`profiles/${profile.id}`);

  const payload = file('Payload');
  mkdirSync(payload);
  run('cp', '-R', join(archive, 'Products/Applications/App.app'), payload);
  const identity = keychain(Buffer.from(certificate.attributes.certificateContent, 'base64'));
  signApp(join(payload, 'App.app'), identity, Buffer.from(profile.attributes.profileContent, 'base64'));
  execFileSync('zip', ['-qry', 'App.ipa', 'Payload'], { cwd: dir, stdio: 'inherit' });

  writeFileSync(file(`AuthKey_${keyId}.p8`), key, { mode: 0o600 });
  execFileSync('xcrun', ['altool', '--upload-app', '-f', file('App.ipa'), '-t', 'ios', '--apiKey', keyId, '--apiIssuer', issuer], {
    env: { ...process.env, API_PRIVATE_KEYS_DIR: dir },
    stdio: 'inherit',
  });
  await processed();
  issued = [];
  issued = await older(profile.id);
  console.log(`Yüklendi: ${team} takımı, yapı ${build}`);
} finally {
  for (const path of issued) await api('DELETE', path).then(() => console.log(`Geri verildi: ${path}`), (e) => console.error(e.message));
  run('rm', '-rf', dir);
}
