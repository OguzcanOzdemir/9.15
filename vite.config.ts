// @ts-expect-error Projede Node tipleri yok
import { createHash } from 'node:crypto';
// @ts-expect-error
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const pack = readFileSync(new URL('./public/assets/spiker.bin', import.meta.url));

export default defineConfig({
  base: './',
  define: { __SES__: JSON.stringify(createHash('sha1').update(pack).digest('hex').slice(0, 10)) },
  build: { target: 'es2022', chunkSizeWarningLimit: 1100 },
});
