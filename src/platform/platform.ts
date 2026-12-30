import type { AppleId, Provider } from '../net/online';

/**
 * Oyunun çalıştığı yere göre değişen işler. `#platform` tarayıcıda web.ts, uygulamalarda ios.ts ya da android.ts olur;
 * hangisi olacağını derleme seçer (package.json, imports), öteki pakete hiç girmez.
 */
export interface Platform {
  /** Oyunun herkese açık adresi; paylaşılan linkler buna eklenir */
  readonly home: string;
  /** Giriş sayfasının döneceği adres */
  readonly back: string;
  /** Google burada girişe izin vermez */
  readonly caged: boolean;
  /** Takılan oyunu yeniden başlatmanın ve yeni sürüme geçmenin söylenişi */
  readonly reopen: string;
  readonly update: string;
  /** Oyuncuya gösterilecek giriş yolları, sırasıyla. open: Supabase'te açık olanlar */
  logins(open: Provider[]): Provider[];
  /** Apple'ın kendi giriş penceresini açar; oyuncu vazgeçerse null. Tarayıcıda yoktur. */
  apple?(): Promise<AppleId | null>;
  /** Oyun açılırken bir kez çağrılır */
  start(): void;
  /** Kısa titreşim, ms; dizi sevinç titreşimidir */
  buzz(pattern: number | number[]): void;
  /** Paylaşım penceresini açar, yoksa panoya kopyalar */
  share(text: string, url: string): Promise<'acildi' | 'kopyalandi' | 'olmadi'>;
  /** Giriş sayfasını açar. Giriş olursa oyun baştan yüklenir; söz yalnızca oyuncu vazgeçip dönerse tutulur. */
  visit(url: string): Promise<void>;
}
