import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Sound } from '../src/core/audio';

const made: Fake[] = [];
/** Ses motorunun yerine geçer: durumu ve sesi elle bozulur */
class Fake {
  state = 'running';
  currentTime = 0;
  sampleRate = 8000;
  destination = {};
  level = 0.1;
  onstatechange: (() => void) | null = null;
  resume = vi.fn(async () => {});
  suspend = vi.fn(async () => void (this.state = 'suspended'));
  close = vi.fn(async () => void (this.state = 'closed'));
  constructor() {
    made.push(this);
    const param = () => ({ value: 0, setTargetAtTime() {}, setValueAtTime() {}, cancelScheduledValues() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
    const node = (): unknown => ({
      gain: param(), frequency: param(), Q: param(), connect: (n: unknown) => n, disconnect() {}, start() {}, stop() {},
      getFloatTimeDomainData: (a: Float32Array) => a.fill(this.level),
    });
    for (const n of ['Gain', 'DynamicsCompressor', 'BiquadFilter', 'Oscillator', 'BufferSource', 'Analyser']) (this as Record<string, unknown>)[`create${n}`] = node;
  }
  createBuffer = (_: number, n: number, sampleRate: number) => ({ sampleRate, getChannelData: () => new Float32Array(n) });
}

let now = 0;
beforeEach(() => {
  made.length = 0;
  now = 1000;
  vi.stubGlobal('AudioContext', Fake);
  vi.spyOn(performance, 'now').mockImplementation(() => now);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const start = () => {
  const s = new Sound(false);
  s.unlock();
  now += 5000;
  return s;
};
/** Oyun s saniye sürer */
const run = (s: Sound, seconds: number, clock = true) => {
  for (let t = 0; t < seconds; t += 0.25) {
    now += 250;
    if (clock) made.at(-1)!.currentTime += 0.25;
    s.watch();
  }
};

describe('ses motoru', () => {
  it('sağlamken dokunuşlar onu yenilemez', () => {
    const s = start();
    run(s, 5);
    s.unlock();
    expect(made).toHaveLength(1);
  });

  it('iPhone kesince ilk dokunuşta yenisi kurulur, eskisi kapanır', () => {
    const s = start();
    made[0]!.state = 'interrupted';
    made[0]!.onstatechange!();
    s.unlock();
    expect(made).toHaveLength(2);
    expect(made[0]!.close).toHaveBeenCalled();
    s.unlock();
    expect(made).toHaveLength(2);
  });

  it('kesinti kendiliğinden bitse bile bir kez yenilenir', () => {
    const s = start();
    made[0]!.state = 'interrupted';
    made[0]!.onstatechange!();
    made[0]!.state = 'running';
    s.unlock();
    expect(made).toHaveLength(2);
  });

  it('arka plandan dönünce sürer, ilk dokunuşta yenilenir', () => {
    const s = start();
    s.suspend(true);
    s.suspend(false);
    expect(made[0]!.resume).toHaveBeenCalled();
    s.unlock();
    expect(made).toHaveLength(2);
  });

  it('çalışıyor deyip saati duran, susan ya da bozulan motoru yakalar', () => {
    for (const spoil of [(): boolean => false, () => ((made.at(-1)!.level = 0), true), () => ((made.at(-1)!.level = NaN), true)]) {
      const s = start();
      const n = made.length;
      run(s, 3, spoil());
      s.unlock();
      expect(made).toHaveLength(n + 1);
    }
  });

  it('ses kapalıyken sessizlik arıza sayılmaz', () => {
    const s = start();
    s.setMuted(true);
    made[0]!.level = 0;
    run(s, 5);
    s.unlock();
    expect(made).toHaveLength(1);
  });

  it('sesi açma düğmesi motoru her zaman yeniler', () => {
    const s = start();
    s.unlock(true);
    expect(made).toHaveLength(2);
  });

  it('dokunuş ses açtırmaya yetmiyorsa eldeki motor atılmaz', () => {
    const s = start();
    vi.stubGlobal('navigator', { userActivation: { isActive: false } });
    s.suspend(true);
    s.unlock();
    expect(made).toHaveLength(1);
    expect(made[0]!.resume).toHaveBeenCalled();
  });
});
