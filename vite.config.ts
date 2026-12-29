import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defaultClientConditions, defineConfig } from 'vite';

const pack = readFileSync(new URL('./public/assets/spiker.bin', import.meta.url));

/** app: iOS uygulamasının paketi. Tarayıcınınkinden ayrı klasöre çıkar. */
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __SURUM__: JSON.stringify(new Date().toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })), __SES__: JSON.stringify(createHash('sha1').update(pack).digest('hex').slice(0, 10)) },
  build: { target: 'es2022', chunkSizeWarningLimit: 1100, ...(mode === 'app' && { outDir: 'dist-app' }) },
  ...(mode === 'app' && { resolve: { conditions: ['app', ...defaultClientConditions] } }),
}));
