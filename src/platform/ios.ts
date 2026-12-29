import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { registerPlugin } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Share } from '@capacitor/share';
import type { AppleId } from '../net/online';
import type { Platform } from './platform';

/** ios/App/App/AppleGiris.swift */
const AppleGiris = registerPlugin<{ ask(): Promise<AppleId> }>('AppleGiris');

/** Yalnızca paylaşılan linkler için: oyunun bütün dosyaları pakettedir, site kapalıyken de çalışır */
const HOME = 'https://oguzcanozdemir.github.io/9.15/';

/** `dokuzonbes://…?code=` girişten, `?d=` düello linkinden gelir. Sayfa aynı soruyla yüklenir, gerisi tarayıcıdaki gibi yürür. */
async function arrive(url: string): Promise<void> {
  await Browser.close().catch(() => {});
  const { search, hash } = new URL(url);
  const query = search || hash.slice(1);
  if (query) location.search = query;
}

export const platform: Platform = {
  home: HOME,
  // ios/App/App/Info.plist içindeki şema; Supabase'in izinli dönüş adreslerinde de durur
  back: 'dokuzonbes://giris',
  caged: false,
  reopen: 'uygulamayı kapatıp yeniden aç',
  update: 'App Store\'dan güncelle',
  // App Store 4.8: Google ile giriş ancak yanında Apple da varsa gösterilir
  logins: (open) => (open.includes('apple') ? (['apple', 'google'] as const).filter((p) => open.includes(p)) : []),
  apple: () =>
    AppleGiris.ask().catch((e: { code?: string }) => {
      if (e.code === 'vazgecti') return null;
      throw e;
    }),
  start() {
    void App.addListener('appUrlOpen', (e) => void arrive(e.url));
    // Yeni sekme yoktur, paketteki sayfa oyunun yerinde açılır
    document.addEventListener('click', (e) => {
      const a = (e.target as Element).closest<HTMLAnchorElement>('a[target=_blank]');
      if (!a) return;
      e.preventDefault();
      location.assign(a.href);
    });
  },
  buzz(pattern) {
    if (Array.isArray(pattern)) void Haptics.notification({ type: NotificationType.Success });
    else if (pattern) void Haptics.impact({ style: pattern < 22 ? ImpactStyle.Light : pattern < 34 ? ImpactStyle.Medium : ImpactStyle.Heavy });
  },
  async share(text, url) {
    // Pencereyi kapatmak da hata olarak döner
    await Share.share({ text, url }).catch(() => {});
    return 'acildi';
  },
  visit(url) {
    return new Promise((done, fail) => {
      const closed = Browser.addListener('browserFinished', () => {
        void closed.then((l) => l.remove());
        done();
      });
      Browser.open({ url }).catch(fail);
    });
  },
};
