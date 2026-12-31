import type { Platform } from './platform';

/** Google'ın giriş yaptırmadığı, uygulama içi tarayıcılar */
const CAGED = /Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|Snapchat|; wv\)/;

export const platform: Platform = {
  get home() {
    return location.origin + location.pathname;
  },
  get back() {
    return this.home;
  },
  get caged() {
    return CAGED.test(navigator.userAgent);
  },
  reopen: 'sayfayı yenile',
  update: 'Sayfayı yenile',
  // Apple ile giriş uygulamadadır; tarayıcıda da istenirse Apple'dan ayrıca Services ID alınması gerekir
  logins: (open) => open.filter((p) => p === 'google'),
  start() {},
  buzz(pattern) {
    navigator.vibrate?.(pattern);
  },
  saves: true,
  async share(text, url, image) {
    const words = { text, url };
    const whole = image ? { files: [image], text: `${text}\n${url}` } : words;
    try {
      if (navigator.share) {
        // Pencereyi kapatmak hata sayılmaz
        await navigator.share(!image || navigator.canShare?.(whole) ? whole : words).catch(() => {});
        return 'acildi';
      }
      await navigator.clipboard.writeText(`${text}\n${url}`);
      return 'kopyalandi';
    } catch {
      return 'olmadi';
    }
  },
  visit(url) {
    location.assign(url);
    return new Promise(() => {});
  },
};
