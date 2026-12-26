import { describe, expect, it } from 'vitest';
import { clash, RIVALS, rivalsFor } from '../src/actors/teams';
import { backName, BOOTS, HAIRS, KITS, newBetween, repairLook, SKINS, unlocksAt } from '../src/core/locker';
import { BALLS } from '../src/core/progress';
import { repair } from '../src/core/storage';

describe('soyunma odası', () => {
  it('sırttaki ad Türkçe büyük harfle yazılır', () => {
    expect(backName('ışıl çağrı')).toBe('IŞIL ÇAĞRI');
    expect(backName(' İpek  gümüş ')).toBe('İPEK GÜMÜŞ');
    expect(backName('ismail öğüt')).toBe('İSMAİL ÖĞÜT');
  });

  it('ilk on sekiz seviyenin her birinde yeni bir şey açılır', () => {
    for (let l = 2; l <= 18; l++) expect(unlocksAt(l).length, `seviye ${l}`).toBeGreaterThan(0);
    for (const list of [KITS, BOOTS, BALLS]) {
      expect(list[0]!.level).toBe(1);
      expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
      expect(list.map((x) => x.level)).toEqual(list.map((x) => x.level).sort((a, b) => a - b));
    }
    expect(newBetween(1, 2)).toBe(unlocksAt(2).length);
  });

  it('açılmamış forma giyilemez, bozuk kayıt onarılır', () => {
    expect(repairLook({ kit: 'galaksi', boots: 'galaksi' }, 3)).toMatchObject({ kit: 'klasik', boots: 'klasik' });
    expect(repairLook({ kit: 'karpuz', number: 99, hair: 'kel', skin: 'koyu' }, 4)).toMatchObject({ kit: 'karpuz', number: 99, hair: 'kel', skin: 'koyu' });
    for (const number of [0, 100, 7.5, '7', null]) expect(repairLook({ number }, 1).number).toBe(10);
    const empty = repair({});
    expect(empty.seenLevel).toBe(1);
    expect(SKINS.some((x) => x.id === empty.look.skin) && HAIRS.some((x) => x.id === empty.look.hair)).toBe(true);
  });

  it('rakip hiçbir formayla karışmaz ve sıkıcı olacak kadar azalmaz', () => {
    for (const k of KITS) {
      const foes = rivalsFor(k.outfit);
      expect(foes.length, k.id).toBeGreaterThanOrEqual(3);
      for (const i of foes) expect(clash(k.outfit, RIVALS[i]!.team)).toBe(false);
    }
  });
});
