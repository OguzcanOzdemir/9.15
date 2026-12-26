import { describe, expect, it } from 'vitest';
import type { ShotResult } from '../src/core/game';
import { BALLS, fillMissions, levelOf, MISSIONS, trackMissions, type MissionState } from '../src/core/progress';
import { NO_SCORE } from '../src/core/scoring';
import { repair, today } from '../src/core/storage';

const goal = { flight: { outcome: 'goal', setup: { twist: 'none' } }, score: { ...NO_SCORE, bonuses: [{ id: 'doksan', points: 200 }] } } as unknown as ShotResult;

describe('ilerleme', () => {
  it('seviye deneyimle artar', () => {
    expect(levelOf(0)).toEqual({ level: 1, into: 0, need: 250 });
    expect(levelOf(250).level).toBe(2);
    expect(levelOf(249).into).toBe(249);
    for (let x = 0, last = 1; x < 60000; x += 137) {
      expect(levelOf(x).level).toBeGreaterThanOrEqual(last);
      last = levelOf(x).level;
    }
  });
  it('görevler ilerler, bir kez biter ve yerine farklısı gelir', () => {
    const list: MissionState[] = [{ id: 'doksan2', done: 0 }, { id: 'seri3', done: 0 }];
    expect(trackMissions(list, goal, 1, 100)).toEqual([]);
    expect(trackMissions(list, goal, 2, 200).map((m) => m.id)).toEqual(['doksan2']);
    expect(trackMissions(list, goal, 1, 300)).toEqual([]);
    expect(list[1]!.done).toBe(2);
    const left = list.filter((m) => m.id !== 'doksan2');
    fillMissions(left, 0);
    expect(new Set(left.map((m) => m.id)).size).toBe(3);
  });
});

describe('kayıt', () => {
  it('boş ya da bozuk kayıttan oynanabilir bir durum çıkar', () => {
    for (const raw of [null, 5, {}, { best: 700, xp: -4, ball: 'yok', missions: [{ id: 'x' }, null], nextMission: 'a' }]) {
      const s = repair(raw);
      expect(s.best).toEqual({ sonsuz: 0, sure: 0, gunluk: 0, duello: 0 });
      expect(s.missions).toHaveLength(3);
      expect(s.ball).toBe(BALLS[0]!.id);
    }
  });
  it('açılmamış top seçili kalamaz, günlük rekor yalnızca o gün geçerlidir', () => {
    expect(repair({ xp: 0, ball: 'altin' }).ball).toBe('klasik');
    expect(repair({ xp: 99999, ball: 'altin' }).ball).toBe('altin');
    expect(repair({ day: '2001-01-01', rules: 3, best: { gunluk: 900, sure: 50, on: 70 } }).best).toEqual({ sonsuz: 0, sure: 50, gunluk: 0, duello: 0 });
    expect(repair({ day: today(), rules: 3, best: { gunluk: 900 } }).best.gunluk).toBe(900);
    // Eski puanlamanın rekoru taşınmaz, seviye ve top kalır
    const old = repair({ xp: 99999, ball: 'altin', best: { sonsuz: 9000 } });
    expect([old.best.sonsuz, old.xp, old.ball]).toEqual([0, 99999, 'altin']);
    expect(repair(JSON.parse(JSON.stringify(repair({ rules: 3, best: { sonsuz: 80 } })))).best.sonsuz).toBe(80);
  });
  it('biten görev yeniden yüklenince yenisiyle değişir', () => {
    const m = MISSIONS[0]!;
    expect(repair({ missions: [{ id: m.id, done: m.goal }], nextMission: 5 }).missions.some((x) => x.id === m.id)).toBe(false);
  });
});
