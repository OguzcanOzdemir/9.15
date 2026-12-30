import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pack, unpack } from '../src/net/move';

class Store {
  readonly map: Map<string, string>;
  constructor(o: Record<string, string> = {}) {
    this.map = new Map(Object.entries(o));
  }
  get length() {
    return this.map.size;
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, v);
  }
}

const save = (xp: number, owner = '') => JSON.stringify({ xp, name: 'Şükrü ⚽', link: { owner } });
const old = () => new Store({ '9.15/v2': save(900), '9.15/oturum': '{"refresh_token":"abc"}', '9.15/duyulan2': '["a","b"]', '9.15/bekleyen': '[]', baska: 'x' });

describe('yeni adrese taşınma', () => {
  it('misafirin ilerlemesi ve hesabı olduğu gibi geçer, başka sitelerin kaydı geçmez', () => {
    const [from, to] = [old(), new Store()];
    const text = pack(from);
    expect(text).toMatch(/^[\w-]+$/);
    expect(unpack(to, text, true)).toBe(true);
    for (const k of ['9.15/v2', '9.15/oturum', '9.15/duyulan2', '9.15/bekleyen']) expect(to.getItem(k)).toBe(from.getItem(k));
    expect(to.getItem('baska')).toBeNull();
  });

  it('kayıt bir kez taşınır: sonraki gelişler yeni adresteki oyunu geri almaz', () => {
    const to = new Store();
    const text = pack(old());
    unpack(to, text, true);
    to.setItem('9.15/v2', save(5));
    expect(unpack(to, text, true)).toBe(false);
    expect(to.getItem('9.15/v2')).toBe(save(5));
  });

  it('yeni adreste üye girişi ya da daha çok ilerleme varsa eldeki kalır', () => {
    for (const here of [save(1000), save(10, 'uye')]) {
      const to = new Store({ '9.15/v2': here });
      expect(unpack(to, pack(old()), true)).toBe(false);
      expect(to.getItem('9.15/v2')).toBe(here);
    }
    const to = new Store({ '9.15/v2': save(10) });
    expect(unpack(to, pack(old()), true)).toBe(true);
    expect(to.getItem('9.15/v2')).toBe(save(900));
  });

  it('nereden geldiği bilinmeyen link hesap değiştiremez, yalnızca ilerleme getirir', () => {
    const to = new Store();
    expect(unpack(to, pack(old()), false)).toBe(true);
    expect(to.getItem('9.15/v2')).toBe(save(900));
    expect(to.getItem('9.15/oturum')).toBeNull();
    expect(to.getItem('9.15/bekleyen')).toBeNull();
  });

  it('bozuk link kaydı bozmaz', () => {
    for (const bad of ['', '%%%', btoa('[1'), btoa('null')]) {
      const to = new Store({ '9.15/v2': save(10) });
      expect(unpack(to, bad, true)).toBe(false);
      expect(to.getItem('9.15/v2')).toBe(save(10));
    }
  });
});

describe('eski adresteki yönlendirme sayfası (yonlendirme/9.15/index.html)', () => {
  /** Sayfadaki kodu verilen adres ve kayıtla çalıştırır, gittiği linki döner */
  const go = (search: string, saved: Record<string, string>): URL => {
    const code = readFileSync(new URL('../yonlendirme/9.15/index.html', import.meta.url), 'utf8').match(/<script>(.*)<\/script>/s)![1]!;
    const store = Object.defineProperty({ ...saved }, 'getItem', { value: (k: string) => saved[k] ?? null });
    let to = '';
    new Function('location', 'localStorage', 'document', code)({ search, replace: (x: string) => (to = x) }, store, { querySelector: () => ({}) });
    return new URL(to);
  };

  it('kaydı oyunun okuduğu biçimde taşır', () => {
    const from = old();
    const url = go('?d=abc', Object.fromEntries(from.map));
    expect(url.origin + url.search).toBe('https://915gol.com?d=abc');
    expect(url.hash).toBe(`#tasi=${pack(from)}`);
  });

  it('yarım kalmış girişten kalanları götürmez', () => {
    expect(go('?code=x&error=y', {}).search).toBe('');
  });
});
