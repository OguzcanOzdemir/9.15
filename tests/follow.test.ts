import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Shot } from '../src/core/judge';
import { OnlineUi } from '../src/ui/online';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const shot: Shot = [1, 1, 0, 0, 0.5, 1];

/** Sürmekte olan düello. server: gelen vuruşa yanıt; yolu 50 ms sayılır */
const match = (server: (sent?: { n: number; shot: Shot | null }) => object) => {
  vi.useFakeTimers();
  vi.stubGlobal('document', { hidden: false, getElementById: () => ({ firstElementChild: {} }) });
  const seen: (number | undefined)[] = [];
  const room = { game: 'oyun', first: true };
  const game = { mode: 'duello', phase: 'aim', total: 0, foe: { total: 0 }, sync: () => false, end: () => (game.phase = 'over') };
  const ui = Object.assign(Object.create(OnlineUi.prototype), {
    game, playing: room, kicks: [], outbox: [], posted: null, rival: 'Rakip', asked: '', wake() {},
    hud: { weak() {}, toast() {} }, versus() {}, seen() {}, offerFriend() {},
    online: {
      live: async (_: string, __: number, sent?: { n: number; shot: Shot | null }) => {
        seen.push(sent?.n);
        await new Promise((r) => setTimeout(r, 50));
        return { now: '', kick: 0, over: false, left: null, next: null, shots: [], rival: { name: 'Rakip', away: 0 }, ...server(sent) };
      },
      finishDuel: async () => ({ total: 0 }),
    },
  }) as { follow(t: object): Promise<void>; kicked(n: number, s: Shot | null): void };
  void ui.follow(room);
  return { ui, seen, leave: () => (game.phase = 'menu') };
};

describe('maçın nabzı', () => {
  it('biten maça vuruş bir daha gönderilmez, sonuç ekranı seyrek sorar', async () => {
    const { ui, seen, leave } = match((sent) => (sent ? { over: true, left: 'o' } : {}));
    await vi.advanceTimersByTimeAsync(100);
    ui.kicked(0, shot);
    await vi.advanceTimersByTimeAsync(10000);
    expect(seen.filter((n) => n === 0)).toHaveLength(1);
    expect(seen.length).toBeLessThan(10);
    leave();
  });

  it('sunucunun almadığı vuruş kaybolmaz ama aralıkla denenir', async () => {
    const { ui, seen, leave } = match(() => ({}));
    await vi.advanceTimersByTimeAsync(100);
    ui.kicked(0, shot);
    await vi.advanceTimersByTimeAsync(10000);
    expect(seen.at(-1)).toBe(0);
    expect(seen.length).toBeLessThan(10);
    leave();
  });

  it('yoldayken yapılan vuruş ve sıradaki vuruş beklemeden gider', async () => {
    const kicks: Shot[] = [];
    const { ui, seen, leave } = match((sent) => {
      if (sent?.n !== kicks.length) return { kick: kicks.length };
      kicks.push(shot);
      return { kick: kicks.length, shots: [shot] };
    });
    await vi.advanceTimersByTimeAsync(20);
    ui.kicked(0, shot);
    ui.kicked(1, shot);
    await vi.advanceTimersByTimeAsync(150);
    expect(kicks).toHaveLength(2);
    expect(seen.slice(0, 3)).toEqual([undefined, 0, 1]);
    leave();
  });
});
