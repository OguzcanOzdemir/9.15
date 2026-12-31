import { describe, expect, it } from 'vitest';
import type { ShotResult } from '../src/core/game';
import { dared, dareLink, fastest, placeOf } from '../src/ui/text';

const shot = (outcome: string, launchSpeed: number) => ({ flight: { outcome, launchSpeed } }) as unknown as ShotResult;

describe('skor paylaşımı', () => {
  it('sıra bilinmiyorsa boş kalır', () => {
    expect(placeOf('sonsuz', 1204, 'sıradayım')).toBe('Bu hafta 1.204. sıradayım');
    expect(placeOf('gunluk', 3, 'sıradasın')).toBe('Bugünün maçında 3. sıradasın');
    expect(placeOf('sure', undefined, 'sıradayım')).toBe('');
  });
  it('linki açan geçeceği puanı görür, bozuk link bir şey yazdırmaz', () => {
    expect(dared(dareLink('sonsuz', 3000))).toBe('Arkadaşın 3.000 puan yaptı. Geçebilir misin?');
    expect(dared(dareLink('gunluk', 7805))).toBe('Arkadaşın günün maçında 7.805 puan yaptı. Geçebilir misin?');
    for (const s of ['', '?d=abc', '?skor=', '?skor=-5', '?skor=1.5', '?skor=<b>', '?skor=1e99', '?skor=0']) expect(dared(s)).toBe('');
    expect(dared('?skor=50&mod=constructor')).toBe('Arkadaşın 50 puan yaptı. Geçebilir misin?');
  });
  it('en sert gol yalnızca gollerden seçilir', () => {
    expect(fastest([shot('goal', 30), shot('wall', 40), shot('goal', 25)])).toBe(108);
    expect(fastest([shot('wide', 40)])).toBe(0);
  });
});
