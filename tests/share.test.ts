import { describe, expect, it } from 'vitest';
import type { ShotResult } from '../src/core/game';
import { duelNews, fastest, placeOf, playNews } from '../src/ui/text';

const shot = (outcome: string, launchSpeed: number) => ({ flight: { outcome, launchSpeed } }) as unknown as ShotResult;

describe('skor paylaşımı', () => {
  it('sıra bilinmiyorsa boş kalır', () => {
    expect(placeOf('sonsuz', 1204, 'sıradayım')).toBe('Bu hafta 1.204. sıradayım');
    expect(placeOf('gunluk', 3, 'sıradasın')).toBe('Bugünün maçında 3. sıradasın');
    expect(placeOf('sure', undefined, 'sıradayım')).toBe('');
  });
  it('en sert gol yalnızca gollerden seçilir', () => {
    expect(fastest([shot('goal', 30), shot('wall', 40), shot('goal', 25)])).toBe(108);
    expect(fastest([shot('wide', 40)])).toBe(0);
  });
});

describe('menüdeki Oyna düğmesi', () => {
  it('şu an üç can oynayanları söyler', () => {
    expect(playNews(1204)).toBe('Üç can, 1.204 kişi oynuyor');
    expect(playNews(1)).toBe('Tek başına, üç can');
    expect(playNews(0)).toBe('Tek başına, üç can');
  });
});

describe('menüdeki Düello düğmesi', () => {
  it('önce yeni sonucu, yoksa oynayanları söyler', () => {
    expect(duelNews(true, 1, 24)).toBe('Yeni sonuç var');
    expect(duelNews(true, 3, 0)).toBe('3 yeni sonuç var');
    expect(duelNews(true, 0, 1240)).toBe('1.240 kişi oynuyor');
    expect(duelNews(true, 0, 0)).toBe('Canlı, bire bir');
  });
  it('misafire üyelik gerektiğini de söyler', () => {
    expect(duelNews(false, 0, 24)).toBe('Üye ol, 24 kişi oynuyor');
    expect(duelNews(false, 0, 0)).toBe('Üye ol, bire bir oyna');
  });
});
