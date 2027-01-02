import { platform } from '#platform';
import type { Mode, ShotResult } from '../core/game';
import { kmh, nearMiss, type BonusId } from '../core/scoring';
import type { Setup } from '../physics/setup';
import type { Outcome } from '../physics/simulate';

const nf = new Intl.NumberFormat('tr-TR');
const nf1 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
export const int = (x: number): string => nf.format(x);
export const dec = (x: number): string => nf1.format(x);

const CALLS: Record<Exclude<Outcome, 'goal'>, string> = {
  saved: 'Kurtardı',
  wall: 'Baraj',
  post: 'Direk!',
  over: 'Üstten aut',
  wide: 'Yandan aut',
  short: 'Kısa kaldı',
};

/** Az farkla kaçan topa özel söz */
export function missCall(o: Exclude<Outcome, 'goal'>, c: { x: number; y: number } | null): string {
  return c && nearMiss(o, c) ? 'Kıl payı!' : CALLS[o];
}

/** Kaçan atışın ardından bir sonrakini iyileştiren kısa öğüt */
export function advice(o: Exclude<Outcome, 'goal'>, power: number, low: boolean): string {
  if (o === 'saved') return power < 0.45 ? 'Daha hızlı fiske at, kaleci yetişemesin' : 'Köşeyi hedefle';
  if (o === 'wall') return low ? 'Baraj sıçrarken altından geçir' : 'Başların üstünden çiz ya da kavis ver';
  if (o === 'short') return 'Kaleye doğru savur';
  return '';
}

export const BONUS: Record<BonusId, string> = {
  hedef: 'Hedef', doksan: 'Doksan', kose: 'Köşe', alt: 'Baraj altı', direk: 'Direkten içeri', parmak: 'Parmak ucundan', sert: 'Sert vuruş', falso: 'Falso', uzak: 'Uzak', aci: 'Dar açı',
};

const ICON = {
  wind: '<path d="M3 9h11a3 3 0 1 0-3-3M3 14h15a3 3 0 1 1-3 3"/>',
  moving: '<path d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4"/>',
  gold: '<circle cx="12" cy="12" r="8"/><path d="M12 8v8"/>',
  boss: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/>',
  mega: '<path d="M5 20V9M10 20V9M15 20V9M20 20V9"/>',
};

/** Atışın sürprizini anlatan rozet */
export function twistBadge(s: Setup): { icon: string; text: string; color: string } | null {
  switch (s.twist) {
    case 'wind': return { icon: ICON.wind, text: `Rüzgâr ${s.wind > 0 ? 'sağa' : 'sola'} esiyor, ${dec(Math.abs(s.wind))} m/s`, color: '#29d3ff' };
    case 'moving': return { icon: ICON.moving, text: 'Gezen hedef, 500 puan', color: '#29d3ff' };
    case 'gold': return { icon: ICON.gold, text: 'Altın top, puan iki kat', color: '#ffd166' };
    case 'boss': return { icon: ICON.boss, text: 'Usta kaleci', color: '#ff5a2a' };
    case 'mega': return { icon: ICON.mega, text: 'Altı kişilik baraj', color: '#ff5a2a' };
    default: return null;
  }
}

/** Sunucunun verdiği nedenin oyuncuya söylenişi */
export function trouble(code: string): string {
  switch (code) {
    case 'ad_gecersiz': return 'Ad 2-16 harf olsun; harf, rakam, boşluk, nokta ve tire kullanabilirsin.';
    case 'ad_uygunsuz': return 'Bu ad tabloya yakışmaz, başka bir ad dene.';
    case 'duello_yok': return 'Bu düello bulunamadı. Linkin tamamını kopyaladığından emin ol.';
    case 'duello_dolu': return 'Bu düello bitti ya da doldu. Sen yenisini başlat.';
    case 'ad_gerek': return 'Önce kendine bir takma ad yaz.';
    case 'uyelik_gerek': return 'Ad, düello ve arkadaşlık yalnızca üyelere açık.';
    case 'oyuncu_yok': return 'Bu oyuncuya artık ulaşılamıyor.';
    case 'cok_istek': return 'Bekleyen çok isteğin var. Önce yanıtlanmalarını bekle.';
    case 'hesap_kapali': return 'Kurallara uymadığı için bu hesabın adı, düellosu ve arkadaşlığı kapatıldı.';
    case 'cagri_ret': return 'Arkadaşın şimdi oynayamıyor.';
    case 'cok_hizli': return 'Çok fazla deneme oldu. Biraz sonra yeniden dene.';
    case 'tarayici': return 'Google bu uygulamanın içinden girişe izin vermiyor. Sayfayı Chrome ya da Safari\'de açıp yeniden dene.';
    case 'giris_olmadi': return 'Giriş tamamlanmadı. İstersen yeniden dene, misafir olarak da oynayabilirsin.';
    case 'surum': return `Oyunun yeni sürümü çıktı. ${platform.update}.`;
    default: return 'Sunucuya ulaşılamadı. Bağlantını kontrol edip yeniden dene.';
  }
}

/** Menüdeki söz: süren gün serisini hatırlatır. played: bugünün maçı oynandı */
export const motto = (days: number, played: boolean): string =>
  !days ? 'Fiskeyi at, doksana as.' : !played ? `Bir oyunla serini ${days + 1} güne çıkar.` : days > 1 ? `${days} gün üst üste oynadın.` : 'Seri başladı, yarın da oyna.';

/** Tek kişi sayılmaz: o da çoğu zaman oyuncunun kendisidir */
const crowd = (playing: number): string => (playing > 1 ? `${int(playing)} kişi oynuyor` : '');

/** Menüdeki Oyna düğmesinin yanı. playing: şu an üç can oynayanlar */
export const playNews = (playing: number): string => (playing > 1 ? `Üç can, ${crowd(playing)}` : 'Tek başına, üç can');

/** Menüdeki Düello düğmesinin yanı. unread: görülmemiş sonuç, playing: şu an düello oynayanlar */
export const duelNews = (member: boolean, unread: number, playing: number): string => {
  if (unread) return unread === 1 ? 'Yeni sonuç var' : `${unread} yeni sonuç var`;
  const now = crowd(playing);
  return member ? now || 'Canlı, bire bir' : `Üye ol, ${now || 'bire bir oyna'}`;
};

/** Günün ilk oyunu bitince gün serisi; gece yarısından sonra biten oyunda da sürer */
export const streakCall = (days: number): string => `${days > 1 ? `${days} gün üst üste!` : 'Seri başladı!'} Yarın da oyna, ${days + 1} gün olsun.`;

/** Üyeliğin oyuncuya ne kazandırdığı; elindekini adıyla söyler */
export const perks = (level: number, days: number): string[] => [
  'Adın tabloda görünür',
  `${level > 1 ? `${level}. seviyeni` : 'Seviyeni'}${days > 1 ? `, ${days} günlük serini` : ''} ve rekorlarını kaybetmezsin`,
  'Düello yapar, arkadaş eklersin',
  'Ücretsiz, şifre gerekmez',
];

export const MODES: Record<Mode, string> = { duello: 'Düello', sonsuz: 'Sonsuz', sure: 'Süreye karşı', gunluk: 'Günün maçı' };

/** "Bu hafta 3. sıradasın"; sıra bilinmiyorsa boş */
export const placeOf = (mode: Mode, rank: number | undefined, end: 'sıradasın' | 'sıradayım'): string => (rank ? `${mode === 'gunluk' ? 'Bugünün maçında' : 'Bu hafta'} ${int(rank)}. ${end}` : '');

/** En sert golün hızı, km/s; gol yoksa 0 */
export const fastest = (results: readonly ShotResult[]): number => Math.max(0, ...results.filter((r) => r.flight.outcome === 'goal').map((r) => kmh(r.flight)));
