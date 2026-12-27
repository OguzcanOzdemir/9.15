import { describe, expect, it } from 'vitest';
import { Cloud, type CloudServer, type State, type Synced } from '../src/net/cloud';
import { freshProgress, repair, type Saved } from '../src/core/storage';

/** supabase/migrations/20261230090000_progress.sql ile aynı davranan sunucu */
class Fake {
  rows = new Map<string, { rev: number; state: State | null; earned: Map<string, { xp: number; games: number }> }>();
  /** Sıradaki istek: 'yok' ulaşmaz, 'yanit' ulaşır ama yanıtı kaybolur */
  fault: 'yok' | 'yanit' | null = null;
  /** İstek yoldayken çalışır */
  during: (() => void) | null = null;

  write(owner: string, device: string, xp: number, games: number, rev: number, state: State): Synced {
    const r = this.rows.get(owner) ?? { rev: 0, state: null, earned: new Map() };
    this.rows.set(owner, r);
    const e = r.earned.get(device) ?? { xp: 0, games: 0 };
    const mine = { xp: Math.max(e.xp, xp), games: Math.max(e.games, games) };
    r.earned.set(device, mine);
    const saved = r.rev === rev;
    if (saved && JSON.stringify(r.state) !== JSON.stringify(state)) [r.state, r.rev] = [structuredClone(state), r.rev + 1];
    const sum = (k: 'xp' | 'games') => [...r.earned.values()].reduce((a, x) => a + x[k], 0);
    return { saved, rev: r.rev, state: structuredClone(r.state), xp: sum('xp'), games: sum('games'), mine };
  }
}

class Phone implements CloudServer {
  enabled = true;
  saved: Saved;
  changes = 0;
  cloud: Cloud;
  constructor(private readonly server: Fake, public user: string | null, from: object = {}) {
    this.saved = repair(from);
    this.cloud = new Cloud(this, this.saved, () => {}, () => this.changes++);
  }
  userId = async () => this.user;
  syncProgress = async (...a: Parameters<CloudServer['syncProgress']>): Promise<Synced> => {
    const { fault, during } = this.server;
    this.server.fault = this.server.during = null;
    if (fault === 'yok') throw new Error('baglanti');
    const r = this.server.write(...a);
    during?.();
    if (fault) throw new Error('baglanti');
    return r;
  };
  sync = () => this.cloud.sync();
  /** Sayfa yenilenir: kayıt yazılıp yeniden okunur */
  reload(): Phone {
    return new Phone(this.server, this.user, JSON.parse(JSON.stringify(this.saved)));
  }
}

describe('hesaptaki seviye', () => {
  it('misafirken kazanılan hesaba geçer, yeni telefona her şey gelir', async () => {
    const s = new Fake();
    const a = new Phone(s, null, { xp: 5000, rules: 3, best: { sonsuz: 700 }, ball: 'volt', look: { kit: 'karpuz', hair: 'kel', number: 61 }, seenLevel: 6, games: 9 });
    expect(await a.sync()).toBe(false);
    expect(s.rows.size).toBe(0);
    a.user = 'ali';
    expect(await a.sync()).toBe(true);
    expect(a.changes).toBe(0);
    const b = new Phone(s, 'ali');
    expect(await b.sync()).toBe(true);
    expect(b.changes).toBe(1);
    expect(b.saved).toMatchObject({ xp: 5000, games: 9, seenLevel: 6, ball: 'volt', look: { kit: 'karpuz', hair: 'kel', number: 61 } });
    expect(b.saved.best.sonsuz).toBe(700);
  });

  it('iki telefonda kazanılan toplanır, tekrar eşitlemek artırmaz', async () => {
    const s = new Fake();
    let [a, b] = [new Phone(s, 'ali', { xp: 1000 }), new Phone(s, 'ali', { xp: 300 })];
    await a.sync();
    await b.sync();
    a.saved.xp += 50;
    b.saved.xp += 7;
    for (let i = 0; i < 3; i++) {
      await a.sync();
      await b.sync();
      [a, b] = [a.reload(), b.reload()];
    }
    await a.sync();
    expect([a.saved.xp, b.saved.xp]).toEqual([1357, 1357]);
  });

  it('kopan bağlantı ne kaybettirir ne iki kez saydırır', async () => {
    const s = new Fake();
    let a = new Phone(s, 'ali', { xp: 400 });
    for (const f of ['yanit', 'yok', 'yanit'] as const) {
      s.fault = f;
      expect(await a.sync()).toBe(false);
      a = a.reload();
      a.saved.xp += 10;
    }
    expect(await a.sync()).toBe(true);
    expect(a.saved.xp).toBe(430);
    expect(s.rows.get('ali')!.earned.size).toBe(1);
  });

  it('istek yoldayken kazanılan ve seçilen kaybolmaz', async () => {
    const s = new Fake();
    const a = new Phone(s, 'ali', { xp: 5000 });
    await a.sync();
    a.saved.look.kit = 'karpuz';
    a.saved.chosen = true;
    s.during = () => {
      a.saved.xp += 25;
      a.saved.look.kit = 'albeyaz';
    };
    await a.sync();
    expect(a.saved).toMatchObject({ xp: 5025, chosen: true, look: { kit: 'albeyaz' } });
    await a.sync();
    expect(a.saved.chosen).toBe(false);
    expect(s.rows.get('ali')!.state!.look.kit).toBe('albeyaz');
  });

  it('kıyafetin son seçileni, rekorun yükseği, görevin ilerisi kalır', async () => {
    const s = new Fake();
    const a = new Phone(s, 'ali', { xp: 5000, rules: 3, best: { sonsuz: 500, sure: 90 } });
    const b = new Phone(s, 'ali', { rules: 3, best: { sonsuz: 200, sure: 300 } });
    await a.sync();
    await b.sync();
    b.saved.look.number = 7;
    b.saved.chosen = true;
    b.saved.missions[0]!.done = 4;
    a.saved.missions[0]!.done = 2;
    await b.sync();
    await a.sync();
    expect(a.saved.look.number).toBe(7);
    expect(a.saved.best).toMatchObject({ sonsuz: 500, sure: 300 });
    expect(a.saved.missions[0]!.done).toBe(4);
  });

  it('bir hesabın seviyesi ötekine geçmez', async () => {
    const s = new Fake();
    const p = new Phone(s, 'ali', { xp: 9000, look: { number: 9 } });
    await p.sync();
    // Eşitlenemeden çıkılmış: telefondaki hâlâ Ali'nin
    p.user = 'veli';
    s.fault = 'yok';
    expect(await p.sync()).toBe(false);
    expect(p.saved.xp).toBe(9000);
    await p.sync();
    expect(p.saved).toMatchObject({ xp: 0, look: { number: 10 }, link: { owner: 'veli' } });
    p.user = 'ali';
    await p.sync();
    expect(p.saved).toMatchObject({ xp: 9000, look: { number: 9 } });
  });

  it('eşitlenip çıkılınca misafir sıfırdan başlar, girince ikisi toplanır', async () => {
    const s = new Fake();
    const p = new Phone(s, 'ali', { xp: 2000, muted: true });
    await p.sync();
    Object.assign(p.saved, freshProgress());
    expect(p.saved).toMatchObject({ xp: 0, muted: true, link: { owner: '' } });
    p.saved.xp += 40;
    await p.sync();
    expect(p.saved.xp).toBe(2040);
  });

  it('bozuk kayıt telefondakini bozmaz', async () => {
    const s = new Fake();
    s.rows.set('ali', { rev: 3, state: { look: 5, best: 'x', missions: [null], ball: 'yok' } as unknown as State, earned: new Map() });
    const p = new Phone(s, 'ali', { xp: 100 });
    expect(await p.sync()).toBe(true);
    expect(p.saved).toMatchObject({ xp: 100, ball: 'klasik', look: { kit: 'klasik', number: 10 } });
    expect(p.saved.missions).toHaveLength(3);
  });
});
