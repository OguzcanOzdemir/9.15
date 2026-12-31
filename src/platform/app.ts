import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Share } from '@capacitor/share';
import { HOME } from '../net/move';
import type { Platform } from './platform';

/** `dokuzonbes://…?code=` girişten, `?d=` düello linkinden gelir. Sayfa aynı soruyla yüklenir, gerisi tarayıcıdaki gibi yürür. */
async function arrive(url: string): Promise<void> {
  await Browser.close().catch(() => {});
  const { search, hash } = new URL(url);
  const query = search || hash.slice(1);
  if (query) location.search = query;
}

const base64 = (file: Blob): Promise<string> =>
  new Promise((done, fail) => {
    const r = new FileReader();
    r.onload = () => done((r.result as string).split(',')[1]!);
    r.onerror = () => fail(r.error);
    r.readAsDataURL(file);
  });

/** iOS ve Android uygulamalarının ortak işleri */
export const app: Omit<Platform, 'update' | 'logins'> = {
  // Yalnızca paylaşılan linkler için: oyunun bütün dosyaları pakettedir, site kapalıyken de çalışır
  home: HOME,
  // Info.plist ve AndroidManifest.xml içindeki şema; Supabase'in izinli dönüş adreslerinde de durur
  back: 'dokuzonbes://giris',
  caged: false,
  reopen: 'uygulamayı kapatıp yeniden aç',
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
  saves: false,
  async share(text, url, image) {
    // Telefonun paylaşım penceresi resmi dosya olarak ister; aynı ada yazılır, birikmez
    const file = image && (await base64(image).then((data) => Filesystem.writeFile({ path: image.name, data, directory: Directory.Cache })).catch(() => null));
    // Pencereyi kapatmak da hata olarak döner
    await Share.share(file ? { text: `${text}\n${url}`, files: [file.uri] } : { text, url }).catch(() => {});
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
