import { App } from '@capacitor/app';
import { app } from './app';
import type { Platform } from './platform';

/** Geri tuşu bir adım geri götürür: pencereyi kapatır, soyunma odasından çıkar, maçı duraklatır; menüdeyse uygulamayı arkaya alır. */
function back(): void {
  const box = document.activeElement?.closest<HTMLDialogElement>('dialog[open]') ?? [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1);
  const shown = (id: string) => document.getElementById(id)?.hidden === false;
  if (box) box.close();
  else if (shown('over')) document.getElementById('home')!.click();
  else if (shown('locker') || !['menu', undefined].includes(document.body.dataset.phase)) dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
  else void App.minimizeApp();
}

export const platform: Platform = {
  ...app,
  update: 'Google Play\'den güncelle',
  // Apple ile giriş iPhone uygulamasındadır
  logins: (open) => open.filter((p) => p === 'google'),
  start() {
    app.start();
    void App.addListener('backButton', back);
  },
};
