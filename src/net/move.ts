/**
 * Oyunun eski adresinden yenisine taşınma. Telefondaki kayıt adrese bağlıdır, yeni adres onu göremez; bu yüzden
 * eski adres kaydı linkin # bölümünde yeni adrese verir. Bu bölüm sunuculara gitmez, okunur okunmaz da silinir.
 */
export const HOME = 'https://915gol.com/';
const OLD = 'oguzcanozdemir.github.io';

const PREFIX = '9.15/';
const TAG = '#tasi=';
/** Kaydın bu telefonda yeni adrese geçtiği */
const MOVED = '9.15/tasindi';
/** Hesabı taşıyan anahtarlar; oyunun kendi adresinden gelmediği bilinmiyorsa alınmaz */
const ACCOUNT = /^9\.15\/(oturum|tasima|bekleyen)/;
/** Yeni adres bu kadar sürede yanıt vermezse oyun eskisinde açılır, ms */
const TIMEOUT = 4000;

type Store = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem'>;

/** Oyunun bütün kaydı, linke konabilecek biçimde */
export function pack(store: Store): string {
  const all: Record<string, string> = {};
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i)!;
    if (k.startsWith(PREFIX) && k !== MOVED) all[k] = store.getItem(k)!;
  }
  const bytes = new TextEncoder().encode(JSON.stringify(all));
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

const progress = (raw: string | null | undefined): { xp: number; owner: string } => {
  const o = JSON.parse(raw ?? 'null') as { xp?: unknown; link?: { owner?: unknown } } | null;
  return { xp: Number(o?.xp) || 0, owner: typeof o?.link?.owner === 'string' ? o.link.owner : '' };
};

/**
 * Gelen kaydı yazar; yazdıysa true. Bir telefonda bir kez olur. Burada üye girişi yapılmışsa ya da daha çok
 * ilerlenmişse eldeki kalır. trusted: kayıt eski adresten geldi. Değilse yalnızca ilerleme alınır: başkasının
 * hazırladığı bir link oyuncuyu yabancı bir hesaba sokamaz.
 */
export function unpack(store: Store, text: string, trusted: boolean): boolean {
  try {
    if (store.getItem(MOVED)) return false;
    const bytes = Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
    const all = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
    const [here, there] = [store.getItem('9.15/v2'), all['9.15/v2']].map((x) => progress(typeof x === 'string' ? x : null));
    if (here!.owner || here!.xp > there!.xp) return false;
    for (const [k, v] of Object.entries(all)) if (k.startsWith(PREFIX) && typeof v === 'string' && (trusted || !ACCOUNT.test(k))) store.setItem(k, v);
    store.setItem(MOVED, '1');
    return true;
  } catch {
    return false;
  }
}

/** Oyun kaydını okumadan önce çağrılır. Eski adreste yeni adrese geçer ve dönmez; yeni adres yanıt vermiyorsa oyun burada açılır. */
export async function move(): Promise<void> {
  if (location.hostname === OLD) return leave();
  if (!location.hash.startsWith(TAG)) return;
  const text = location.hash.slice(TAG.length);
  history.replaceState(null, '', location.pathname + location.search);
  try {
    unpack(localStorage, text, document.referrer.startsWith(`https://${OLD}/`));
  } catch {
    /* depolama kapalıysa taşınacak yer de yoktur */
  }
}

async function leave(): Promise<void> {
  // Yarım kalan giriş başladığı adreste biter, oyuncu sonraki açılışta taşınır
  if (/[?&#](code|error)=/.test(location.href)) return;
  let text: string;
  try {
    // Hesabın anahtarı bir kez geçtiyse burada artık kullanılmaz: iki adres birden kullanırsa sunucu oturumu kapatır
    if (!localStorage.getItem(MOVED)) {
      const r = await fetch(`${HOME}manifest.webmanifest`, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT) });
      if (!r.ok) return;
      localStorage.setItem(MOVED, '1');
    }
    text = TAG + pack(localStorage);
  } catch {
    // Bağlantı yok, yeni adres kapalı ya da depolama kapalı
    return;
  }
  location.replace(HOME + location.search + text);
  await new Promise(() => {});
}
