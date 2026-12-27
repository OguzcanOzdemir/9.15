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
  decodeAudioData = vi.fn(async (_: ArrayBuffer) => ({ duration: 2 }));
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

  describe('spikerin sesi', () => {
    const head = new TextEncoder().encode(JSON.stringify({ a: [0, 4, 2], b: [4, 4, 2] }));
    const pack = new Uint8Array(4 + head.length + 8);
    new DataView(pack.buffer).setUint32(0, head.length, true);
    pack.set(head, 4);
    const load = async (s: Sound) => {
      vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => pack.buffer }));
      await s.loadSpeech('x');
    };
    const tick = () => new Promise((r) => setTimeout(r));
    const pass = (s: number) => ((now += s * 1000), (made.at(-1)!.currentTime += s));

    it('cümleleri sırasıyla bildirir, bitince biter', async () => {
      const s = start();
      await load(s);
      expect(s.time('a')).toBe(2);
      s.speak(['a', 'b']);
      expect(s.voice()).toBe('yolda');
      await tick();
      pass(0.1);
      expect(s.voice()).toBe(0);
      pass(2);
      expect(s.voice()).toBe(1);
      pass(2);
      expect(s.voice()).toBe('bitti');
    });

    it('kısa kesilen sohbet, söylenmekte olan cümleyi tamamlar', async () => {
      const s = start();
      await load(s);
      s.speak(['a', 'b']);
      await tick();
      pass(0.5);
      s.keep(1);
      pass(1.4);
      expect(s.voice()).toBe(0);
      pass(0.2);
      expect(s.voice()).toBe('bitti');
    });

    it('motor ya da kayıt geç hazır olursa bekler ve çalar', async () => {
      const s = start();
      made[0]!.state = 'suspended';
      s.speak(['a']);
      expect(s.voice()).toBe('yolda');
      now += 800;
      made[0]!.state = 'running';
      expect(s.voice()).toBe('yolda');
      await load(s);
      s.voice();
      await tick();
      pass(0.1);
      expect(s.voice()).toBe(0);
    });

    it('beklerken motor yenilenirse söz yenisinde çalar', async () => {
      const s = start();
      await load(s);
      made[0]!.state = 'interrupted';
      s.speak(['a']);
      s.unlock();
      expect(made).toHaveLength(2);
      s.voice();
      await tick();
      pass(0.1);
      expect(s.voice()).toBe(0);
    });

    it('hiç çalamayan, yarıda kesilen ve saati duran söz biter', async () => {
      const s = start();
      await load(s);
      made[0]!.state = 'suspended';
      s.speak(['a']);
      now += 3000;
      expect(s.voice()).toBe('bitti');
      for (const spoil of [() => void (made[0]!.state = 'suspended'), () => void (now += 1500)]) {
        made[0]!.state = 'running';
        s.speak(['a']);
        await tick();
        pass(0.1);
        expect(s.voice()).toBe(0);
        spoil();
        expect(s.voice()).toBe('bitti');
      }
      // Saati duran motor, konuşuyor sanılmadan ilk dokunuşta yenilenir
      s.unlock();
      expect(made).toHaveLength(2);
    });

    it('ses kapalıyken yazı sürer, açılınca yarım yazı kalkar', () => {
      const s = start();
      s.setMuted(true);
      s.speak(['a']);
      expect(s.voice()).toBe('kapali');
      s.setMuted(false);
      expect(s.voice()).toBe('bitti');
    });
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
