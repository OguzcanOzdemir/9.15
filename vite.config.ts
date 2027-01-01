import { createHash } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { defaultClientConditions, defineConfig, type Plugin } from 'vite';

const pack = readFileSync(new URL('./public/assets/spiker.bin', import.meta.url));

/** Uygulamaların paketi; tarayıcınınkinden ayrı klasöre çıkar. */
const APPS = ['ios', 'android'];
/** Yalnızca tarayıcı sürümünün işine yarayan dosyalar; index.html'de data-web yazan satırlar da uygulamaya girmez */
const WEB_ONLY = ['nasil-oynanir.html', 'robots.txt', 'sitemap.xml', '_headers', 'paylas.jpg', 'manifest.webmanifest'];
const trim: Plugin = {
  name: 'uygulamaya-girmeyenler',
  transformIndexHtml: { order: 'pre', handler: (html) => html.split('\n').filter((line) => !line.includes('data-web')).join('\n') },
  closeBundle: () => WEB_ONLY.forEach((f) => rmSync(new URL(`./dist-app/${f}`, import.meta.url), { force: true })),
};

export default defineConfig(({ mode }) => ({
  base: './',
  define: { __SURUM__: JSON.stringify(new Date().toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })), __SES__: JSON.stringify(createHash('sha1').update(pack).digest('hex').slice(0, 10)) },
  build: { target: 'es2022', chunkSizeWarningLimit: 1100, ...(APPS.includes(mode) && { outDir: 'dist-app' }) },
  ...(APPS.includes(mode) && { resolve: { conditions: [mode, ...defaultClientConditions] }, plugins: [trim] }),
}));
