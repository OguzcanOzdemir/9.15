import { beforeEach, describe, expect, it, vi } from 'vitest';
import { trickle } from '../src/core/trickle';

describe('işleri karelere bölmek', () => {
  let frames: (() => void)[] = [];
  let now = 0;
  const frame = () => frames.splice(0).forEach((f) => f());
  beforeEach(() => {
    frames = [];
    now = 0;
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => frames.push(f));
    vi.stubGlobal('performance', { now: () => now });
  });

  it('ağır işler tek kareye yığılmaz, sırası bozulmaz', () => {
    const done: number[] = [];
    for (let i = 0; i < 5; i++)
      trickle(() => {
        done.push(i);
        now += 3;
      });
    expect(done).toEqual([]);
    frame();
    expect(done).toEqual([0, 1]);
    frame();
    frame();
    expect(done).toEqual([0, 1, 2, 3, 4]);
    expect(frames).toHaveLength(0);
  });

  it('biri hata verirse ötekiler yine yapılır', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const done: string[] = [];
    trickle(() => {
      throw new Error('çizilemedi');
    });
    trickle(() => done.push('sonraki'));
    frame();
    expect(done).toEqual(['sonraki']);
    expect(error).toHaveBeenCalledOnce();
    trickle(() => done.push('yeni'));
    frame();
    expect(done).toEqual(['sonraki', 'yeni']);
  });
});
