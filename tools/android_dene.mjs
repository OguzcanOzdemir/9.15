/**
 * Açık duran Android benzetiminde uygulamayı dener (.github/workflows/android.yml).
 *   node tools/android_dene.mjs <cihaz adı>
 * Mağaza sürümünün açıldığına, sonra içine bakılabilen deneme sürümünde geri tuşuna ve linkle dönüşe bakar.
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const APP = 'io.github.oguzcanozdemir.dokuzonbes';
const device = process.argv[2];
const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 1 << 28 });
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
const pid = () => adb('shell', `pidof ${APP} || true`).trim();
const front = () => adb('shell', 'dumpsys activity activities | grep -m1 -i ResumedActivity').includes(APP);
const back = () => adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
const launch = () => adb('shell', 'am', 'start', '-W', '-n', `${APP}/.MainActivity`);
const shot = (name) => writeFileSync(`ekran-${device}-${name}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }));

function install(kind) {
  adb('shell', `pm uninstall ${APP} || true`);
  adb('install', `android/app/build/outputs/apk/${kind}/app-${kind}.apk`);
  adb('logcat', '-c');
  launch();
}

/** Sayfada kod çalıştırır. Bağlantı her seferinde yeniden kurulur: sayfa yenilenince eskisi düşer. */
async function run(code) {
  adb('forward', 'tcp:9333', `localabstract:webview_devtools_remote_${pid()}`);
  const pages = await (await fetch('http://127.0.0.1:9333/json')).json();
  const socket = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
  await new Promise((done, fail) => Object.assign(socket, { onopen: done, onerror: fail }));
  try {
    const answer = new Promise((done, fail) => Object.assign(socket, { onmessage: (e) => done(JSON.parse(e.data)), onclose: fail }));
    socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: code, returnByValue: true, awaitPromise: true } }));
    return (await answer).result.result.value;
  } finally {
    socket.close();
  }
}

async function until(what, test, seconds = 30) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(1))
    if (await Promise.resolve().then(test).catch(() => false)) return console.log(`tamam  ${what}`);
  shot('hata');
  throw new Error(`olmadı: ${what}`);
}

const phase = "document.body.dataset.phase";
const open = "document.querySelector('dialog[open]')?.id ?? ''";
const click = (id) => run(`document.getElementById('${id}').click()`);

try {
  install('release');
  await sleep(45);
  shot('magaza');
  if (!pid() || !front()) throw new Error('mağaza sürümü açık kalmadı');
  console.log('tamam  mağaza sürümü açılıyor');

  install('debug');
  await until('menü geliyor', async () => (await run(phase)) === 'menu', 120);
  console.log('WebView', await run('navigator.userAgent'), '| üst boşluk', await run("getComputedStyle(document.documentElement).getPropertyValue('--t')"));
  shot('menu');

  await click('more');
  await until('pencere açılıyor', async () => (await run(open)) === 'moreBox');
  back();
  await until('geri tuşu pencereyi kapatıyor', async () => (await run(open)) === '');

  await click('play');
  await until('oyun başlıyor', async () => (await run(phase)) !== 'menu');
  await sleep(5);
  shot('oyun');
  back();
  await until('geri tuşu oyunu duraklatıyor', async () => (await run(open)) === 'pauseBox');
  await click('quit');
  await until('menüye dönülüyor', async () => (await run(phase)) === 'menu');

  await run("document.querySelector('a[href*=gizlilik]').click()");
  await until('gizlilik sayfası açılıyor', async () => (await run('location.pathname')).includes('gizlilik'));
  await sleep(1);
  back();
  await until('geri tuşu oyuna döndürüyor', async () => (await run(phase)) === 'menu', 120);

  back();
  await until('menüde geri tuşu uygulamayı arkaya alıyor', () => !front());
  if (!pid()) throw new Error('uygulama kapandı');
  launch();
  await until('kaldığı yerden açılıyor', async () => front() && (await run(phase)) === 'menu');

  adb('shell', "am start -W -a android.intent.action.VIEW -d 'dokuzonbes://duello?d=deneme'");
  await until('linkle dönüş oyuna ulaşıyor', async () => (await run("performance.getEntriesByType('navigation')[0].name")).endsWith('?d=deneme'), 60);

  const log = adb('logcat', '-d');
  if (log.includes('FATAL EXCEPTION')) throw new Error('uygulama çöktü, kayda bak');
} finally {
  writeFileSync(`kayit-${device}.txt`, adb('logcat', '-d'));
}
