import { describe, expect, it } from 'vitest';
import type { ShotResult } from '../src/core/game';
import { fastest, placeOf } from '../src/ui/text';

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
