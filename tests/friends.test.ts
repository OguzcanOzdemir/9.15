import { describe, expect, it } from 'vitest';
import { due } from '../src/core/nudge';
import { repair } from '../src/core/storage';
import type { Person } from '../src/net/online';
import { Bonds } from '../src/ui/friends';
import { perks } from '../src/ui/text';

const person = (tag: string, bond: Person['bond']): Person => ({ tag, name: tag, on: true, me: false, bond, play: false, guest: false, best: null });

describe('arkadaş listesi', () => {
  it('geç gelen eski liste az önce yapılanı geri almaz', () => {
    const b = new Bonds();
    b.set('ali', 'arkadas', 100);
    // İşlemden önce sorulmuş liste "aralarında bir şey yok" der
    expect(b.fix([person('ali', null), person('veli', 'giden')], 90).map((p) => p.bond)).toEqual(['arkadas', 'giden']);
    // Sonra sorulan listede sunucunun dediği geçer: Ali bu arada arkadaşlıktan çıkmış
    expect(b.of('ali', null, 101)).toBeNull();
  });
});

describe('üye ol hatırlatması', () => {
  it('ikinci oyunda başlar, sonra oyun ve dakika sayar, istemeyene seyrekleşir', () => {
    const min = 60000;
    expect(due({ games: 1, at: 0, no: 0 }, false, 1)).toBe(false);
    expect(due({ games: 2, at: 0, no: 0 }, false, 1)).toBe(true);
    expect(due({ games: 30, at: 1, no: 1 }, false, 5 * min)).toBe(false);
    expect(due({ games: 4, at: 1, no: 1 }, false, 50 * min)).toBe(false);
    expect(due({ games: 5, at: 1, no: 1 }, false, 9 * min)).toBe(true);
    expect(due({ games: 14, at: 1, no: 3 }, false, 500 * min)).toBe(false);
    expect(due({ games: 15, at: 1, no: 3 }, false, 20 * min)).toBe(false);
    expect(due({ games: 15, at: 1, no: 3 }, false, 41 * min)).toBe(true);
    // Rekor kırana daha erken, istemeyene yine seyrek
    expect(due({ games: 3, at: 1, no: 2 }, true, 5 * min)).toBe(true);
    expect(due({ games: 2, at: 1, no: 0 }, true, 50 * min)).toBe(false);
    expect(due({ games: 9, at: 1, no: 0 }, true, 3 * min)).toBe(false);
    expect(due({ games: 14, at: 1, no: 3 }, true, 500 * min)).toBe(false);
    // Telefonun saati geri alınmış
    expect(due({ games: 5, at: 500 * min, no: 0 }, false, min)).toBe(true);
  });

  it('oyuncunun elindekini söyler', () => {
    expect(perks(1, 1)[1]).toBe('Seviyeni ve rekorlarını kaybetmezsin');
    expect(perks(6, 4)[1]).toBe('6. seviyeni, 4 günlük serini ve rekorlarını kaybetmezsin');
  });

  it('kayıtta durur, bozuk kayıt baştan başlar', () => {
    expect(repair({ nudge: { games: 3, at: 5000, no: 1 } }).nudge).toEqual({ games: 3, at: 5000, no: 1 });
    expect(repair({ nudge: { games: 'x', at: -1 } }).nudge).toEqual({ games: 0, at: 0, no: 0 });
    expect(repair({}).nudge).toEqual({ games: 0, at: 0, no: 0 });
  });
});
