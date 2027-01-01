import { describe, expect, it } from 'vitest';
import { merge } from '../src/net/cloud';
import { repair, today } from '../src/core/storage';
import { joinStreak, NO_STREAK, repairStreak, streakDays, type Streak } from '../src/core/streak';
import { motto, streakCall } from '../src/ui/text';

/** Verilen günlerde oynar */
const play = (...days: string[]): Streak => days.reduce<Streak>((s, d) => joinStreak(s, { from: d, last: d }), { ...NO_STREAK });
const ago = (n: number) => today(new Date(Date.now() - n * 864e5));

describe('gün serisi', () => {
  it('her gün oynandıkça uzar, aynı gün bir kez sayılır, ay ve yıl dönümünde kopmaz', () => {
    const s = play('2026-12-30', '2026-12-31', '2026-12-31', '2027-01-01');
    expect(s).toEqual({ from: '2026-12-30', last: '2027-01-01' });
    expect(streakDays(s, '2027-01-01')).toBe(3);
    expect(streakDays(play('2028-02-28', '2028-02-29', '2028-03-01'), '2028-03-01')).toBe(3);
  });
  it('bir gün atlanınca bozulur, ertesi güne kadar bekler', () => {
    const s = play('2026-12-29', '2026-12-30');
    expect(['2026-12-30', '2026-12-31', '2027-01-01'].map((d) => streakDays(s, d))).toEqual([2, 2, 0]);
    expect(play('2026-12-29', '2026-12-30', '2027-01-01')).toEqual({ from: '2027-01-01', last: '2027-01-01' });
    expect(streakDays(NO_STREAK, '2026-12-31')).toBe(0);
  });
  it('iki telefonda oynanan günler tek seri olur', () => {
    const a = { from: '2026-12-25', last: '2026-12-30' };
    const b = { from: '2026-12-31', last: '2026-12-31' };
    for (const [x, y] of [[a, b], [b, a]] as const) expect(joinStreak(x, y)).toEqual({ from: '2026-12-25', last: '2026-12-31' });
    expect(joinStreak(a, { from: '2026-12-28', last: '2026-12-30' })).toEqual(a);
    expect(joinStreak({ from: '2026-12-28', last: '2026-12-30' }, a)).toEqual(a);
    expect(joinStreak(a, NO_STREAK)).toEqual(a);
    expect(joinStreak(NO_STREAK, a)).toEqual(a);
    expect(joinStreak({ from: '2026-12-01', last: '2026-12-09' }, a)).toEqual(a);
  });
  it('bozuk ya da gelecekten gelen kayıt sayılmaz', () => {
    for (const x of [null, 5, {}, { from: 'a', last: 'b' }, { from: '2026-12-31', last: '2026-12-30' }, { from: '2026-12-31', last: '2027-01-05' }, { from: '2026-99-99', last: '2026-99-99' }])
      expect(repairStreak(x, '2026-12-31')).toEqual(NO_STREAK);
  });
  it('eski kayıttan son oynanan gün, kayıttan ve hesaptan serinin kendisi gelir', () => {
    const old = (day: string, gunluk: number) => repair({ rules: 3, day, best: { gunluk } });
    expect(streakDays(old(today(), 900).streak, today())).toBe(1);
    expect(streakDays(old(ago(1), 900).streak, today())).toBe(1);
    expect(streakDays(old(today(), 0).streak, today())).toBe(0);
    const s = repair({ streak: { from: ago(4), last: ago(1) } });
    expect(streakDays(repair(JSON.parse(JSON.stringify(s))).streak, today())).toBe(4);
    // Eski sürümün hesaba yazdığı kayıtta seri yoktur, telefondaki kalır
    merge(s, { rules: 3 });
    expect(streakDays(s.streak, today())).toBe(4);
    merge(s, { rules: 3, day: today(), best: { gunluk: 500 } });
    expect(streakDays(s.streak, today())).toBe(5);
  });
  it('menü ve sonuç ekranı ne yapılacağını söyler', () => {
    expect([motto(0, false), motto(1, true), motto(1, false), motto(3, false), motto(3, true)]).toEqual(['Fiskeyi at, doksana as.', 'Seri başladı, yarın da oyna.', 'Bir oyunla serini 2 güne çıkar.', 'Bir oyunla serini 4 güne çıkar.', '3 gün üst üste oynadın.']);
    expect([streakCall(1), streakCall(2)]).toEqual(['Seri başladı! Yarın da oyna, 2 gün olsun.', '2 gün üst üste! Yarın da oyna, 3 gün olsun.']);
  });
});
