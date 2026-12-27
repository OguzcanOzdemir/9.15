import type { Beat } from '../actors/party';
import type { EventType } from '../physics/simulate';

/** Spikerin paketinde bir söz: başlangıç, uzunluk (bayt) ve süre (s) */
type Clip = [number, number, number];

/** Spikerin ses düzeyi */
const BOOTH = 1.1;
/** Sesi bu kadar geciken sözden vazgeçilir, ms */
const LATE = 2500;
/** Bu kadar yoklamada sessiz bulunan motor bozuktur */
const DEAD = 3;

/** Söylenen cümlenin sırası ya da: ses yolda, söz bitti, ses kapalı */
export type Voice = number | 'yolda' | 'bitti' | 'kapali';

interface Line {
  texts: readonly string[];
  muted: boolean;
  /** Sözün istendiği ve çalmaya başladığı an, ms */
  asked: number;
  since: number;
  /** Çözülüyor */
  busy: boolean;
  /** Cümlelerin başlangıcı ve sonuncunun bitişi, ses saatiyle; çalmadıysa null */
  marks: number[] | null;
  end: number;
}

/** Oyunun sesleri çalışma anında üretilir; yalnızca spikerin sözleri kayıttan gelir. */
export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise: AudioBuffer | null = null;
  private crowd!: GainNode;
  private roar!: GainNode;
  /** Spiker konuşurken tribünü kısar */
  private duck!: GainNode;
  /** Ağır çekimde bütün sesi boğan süzgeç */
  private muffle!: BiquadFilterNode;
  /** Spikerin sesi ağır çekimde boğulmaz, tribünün üstünde kalır */
  private booth!: GainNode;
  private pack: { clips: Record<string, Clip>; data: ArrayBuffer; from: number } | null = null;
  private speech: AudioBufferSourceNode[] = [];
  /** Çözülürken kesilen söz çalmasın diye her konuşma numaralanır */
  private turn = 0;
  private line: Line | null = null;
  private beat = 0;
  private step = 0;
  /** Ses motorunun çıkışını dinler: tribün hiç susmadığı için sessizlik arızadır */
  private ear!: AnalyserNode;
  private heard = new Float32Array(256);
  /** Motor bozuldu ya da bozulmuş olabilir; ilk dokunuşta yenisi kurulur */
  private worn = false;
  private born = 0;
  private checked = 0;
  private lastTime = 0;
  private quiet = 0;
  constructor(public muted: boolean) {}

  /**
   * Her dokunuşta çağrılır. Tarayıcılar sesi ancak dokunuştan sonra açar.
   * iPhone arama, Siri, kilit ya da arka plandan sonra motoru kesik bırakabilir; bazen de çalışıyor der ama ses vermez.
   * Bu yüzden öyle bir şey olduysa eskisi uyandırılmakla kalmaz, yenisi kurulur.
   */
  unlock(fresh = false): void {
    const c = this.ctx;
    if (c) {
      const age = performance.now() - this.born;
      const stuck = c.state !== 'running' && age > 1000;
      // Parmak ekrana değerken iPhone sesi açtırmaz, kalkarken açtırır
      const may = typeof navigator === 'undefined' || navigator.userActivation?.isActive !== false;
      if (may && age > 1000 && (fresh || stuck || (this.worn && (this.quiet >= DEAD || !this.line?.marks)))) this.drop();
      else {
        if (c.state !== 'running') c.resume().catch(() => {});
        return;
      }
    }
    this.build();
  }

  /** Bozulan motoru bırakır */
  private drop(): void {
    const old = this.ctx!;
    const { line } = this;
    this.hush();
    // Daha başlamamış söz yeni motorda çalar
    if (line && !line.marks) this.line = { ...line, busy: false };
    old.onstatechange = null;
    this.master.disconnect();
    this.booth.disconnect();
    this.ctx = null;
    old.close().catch(() => {});
  }

  /** Her karede çağrılır: motor durmuş ya da susmuşsa yenilenmek üzere işaretler. */
  watch(): void {
    const c = this.ctx;
    const now = performance.now();
    if (!c || now - this.checked < 500) return;
    this.checked = now;
    if (c.state !== 'running' || now - this.born < 3000) {
      this.quiet = 0;
      this.lastTime = c.currentTime;
      return;
    }
    this.ear.getFloatTimeDomainData(this.heard);
    const silent = !this.muted && !this.heard.some((x) => Math.abs(x) > 1e-7);
    this.quiet = silent || c.currentTime === this.lastTime ? this.quiet + 1 : 0;
    this.lastTime = c.currentTime;
    if (this.quiet >= DEAD) this.worn = true;
  }

  private build(): void {
    try {
      this.ctx = new AudioContext();
    } catch {
      return;
    }
    const c = this.ctx;
    const again = this.born > 0;
    this.born = performance.now();
    this.worn = false;
    this.quiet = this.beat = 0;
    c.onstatechange = () => {
      if ((c.state as string) === 'interrupted') this.worn = true;
    };
    if (c.state !== 'running') c.resume().catch(() => {});
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = c.createDynamicsCompressor();
    this.muffle = c.createBiquadFilter();
    this.muffle.type = 'lowpass';
    this.muffle.frequency.value = 20000;
    this.muffle.Q.value = 0.8;
    this.master.connect(this.muffle).connect(comp).connect(c.destination);
    this.ear = c.createAnalyser();
    this.ear.fftSize = 256;
    comp.connect(this.ear);
    this.booth = c.createGain();
    this.booth.gain.value = this.muted ? 0 : BOOTH;
    this.booth.connect(comp);
    if (this.noise?.sampleRate !== c.sampleRate) {
      this.noise = c.createBuffer(1, c.sampleRate * 4, c.sampleRate);
      const d = this.noise.getChannelData(0);
      let low = 0;
      for (let i = 0; i < d.length; i++) {
        const w = Math.random() * 2 - 1;
        low = low * 0.97 + w * 0.03;
        d[i] = w * 0.35 + low * 3;
      }
    }
    this.crowd = c.createGain();
    this.crowd.gain.value = 0;
    this.crowd.gain.linearRampToValueAtTime(0.16, c.currentTime + (again ? 0.4 : 2));
    this.duck = c.createGain();
    this.duck.connect(this.master);
    this.crowd.connect(this.duck);
    this.roar = c.createGain();
    this.roar.gain.value = 0.0001;
    this.roar.connect(this.duck);
    // Uğultu: birbirinden bağımsız dalgalanan üç bant
    for (const [f, q, g, rate] of [[320, 0.7, 0.9, 0.13], [640, 0.9, 0.6, 0.21], [1250, 1.1, 0.22, 0.34]] as const) {
      const lfo = c.createOscillator();
      lfo.frequency.value = rate;
      const depth = c.createGain();
      depth.gain.value = g * 0.35;
      const band = this.band(f, q, g, this.crowd, true);
      lfo.connect(depth).connect(band.gain);
      lfo.start();
    }
    for (const [f, q, g] of [[520, 0.8, 1], [980, 1, 0.9], [1700, 1.3, 0.45]] as const) this.band(f, q, g, this.roar, true);
  }

  private band(freq: number, q: number, gain: number, out: AudioNode, loop: boolean): GainNode {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    s.loop = loop;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.value = gain;
    s.connect(f).connect(g).connect(out);
    s.start(0, Math.random() * 3);
    if (!loop) s.stop(c.currentTime + 1.5);
    return g;
  }

  setMuted(m: boolean): void {
    this.muted = m;
    // Sesi kapalıyken başlayan söz ses açılınca yazı olarak sürmez
    if (!m && this.line?.muted) this.hush();
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
    this.booth.gain.setTargetAtTime(m ? 0 : BOOTH, this.ctx.currentTime, 0.05);
  }

  /** Oyun arka plana gidince susar, dönünce sürer; dönüşte ses gelmezse ilk dokunuş motoru yeniler. */
  suspend(hidden: boolean): void {
    if (!this.ctx) return;
    if (hidden) this.worn = true;
    (hidden ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }

  /** Spikerin kayıtlarını indirir; bağlantı koparsa yeniden dener. */
  async loadSpeech(url: string): Promise<void> {
    for (const wait of [1, 4, 15, 40, 0]) {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`${url}: ${res.status}`);
        const data = await res.arrayBuffer();
        const n = new DataView(data).getUint32(0, true);
        this.pack = { clips: JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, n))) as Record<string, Clip>, data, from: 4 + n };
        return;
      } catch (e) {
        if (!wait) throw e;
        await new Promise((r) => setTimeout(r, wait * 1000));
      }
    }
  }

  /** Sözün süresi, s; kayıtlar inmediyse kestirim */
  time(text: string): number {
    return this.pack?.clips[text]?.[2] ?? 1 + text.length * 0.05;
  }

  /** Süren sohbeti ilk n sözüyle bitirir: söylenmekte olan cümle tamamlanır, ardındakiler hiç başlamaz. */
  keep(n: number): void {
    const { line, ctx: c } = this;
    if (!line?.marks || !c || n >= line.marks.length) return;
    line.end = line.marks[n]!;
    line.marks.length = n;
    for (const s of this.speech.splice(n)) {
      s.disconnect();
      s.stop();
    }
    this.duck.gain.cancelScheduledValues(c.currentTime);
    this.duck.gain.setTargetAtTime(0.35, c.currentTime, 0.06);
    this.duck.gain.setTargetAtTime(1, line.end, 0.25);
  }

  /** Sözleri art arda söyler, öncekini keser. */
  speak(texts: readonly string[]): void {
    this.hush();
    this.line = { texts, muted: this.muted, asked: performance.now(), busy: false, marks: null, end: 0, since: 0 };
    this.begin(this.line);
  }

  /** Motor ve kayıtlar hazırsa sözü çözüp çalar; değilse voice her karede yeniden dener. */
  private begin(line: Line): void {
    const { ctx: c, pack, turn } = this;
    if (line.muted || line.busy || c?.state !== 'running' || !pack) return;
    // Kaydı olmayan söz oyunu durdurmaz, atlanır
    if (!line.texts.every((t) => pack.clips[t])) return;
    line.busy = true;
    const decode = (t: string) => {
      const x = pack.clips[t]!;
      return c.decodeAudioData(pack.data.slice(pack.from + x[0], pack.from + x[0] + x[1]));
    };
    void Promise.all(line.texts.map(decode)).then((bufs) => {
      if (turn !== this.turn) return;
      let at = c.currentTime + 0.01;
      line.since = performance.now();
      line.marks = bufs.map((b) => {
        const s = c.createBufferSource();
        s.buffer = b;
        s.connect(this.booth);
        s.start(at);
        this.speech.push(s);
        at += b.duration;
        return at - b.duration;
      });
      line.end = at;
      this.duck.gain.setTargetAtTime(0.35, c.currentTime, 0.06);
      this.duck.gain.setTargetAtTime(1, at, 0.25);
    }).catch(() => {
      if (turn === this.turn) line.busy = false;
    });
  }

  /** Altyazının uyacağı ses. Çalamayan söz bitmiş sayılır: yazısı sessiz sessiz geçmesin. Her karede çağrılır. */
  voice(): Voice {
    const { line, ctx: c } = this;
    if (!line) return 'bitti';
    if (line.muted) return 'kapali';
    const now = performance.now();
    if (!line.marks) {
      if (now - line.asked < LATE) {
        this.begin(line);
        return 'yolda';
      }
      this.hush();
      return 'bitti';
    }
    const t = c!.currentTime;
    // Çalışıyor deyip saati duran motor
    const frozen = (now - line.since) / 1000 - (t - line.marks[0]!) > 1;
    if (frozen && t < line.end) this.worn = true;
    if (c!.state !== 'running' || frozen || this.quiet >= DEAD || t >= line.end) {
      if (t < line.end) this.hush();
      else this.line = null;
      return 'bitti';
    }
    const i = line.marks.filter((m) => m <= t).length - 1;
    return i < 0 ? 'yolda' : i;
  }

  hush(): void {
    this.turn++;
    this.line = null;
    if (!this.ctx) return;
    for (const s of this.speech) {
      s.disconnect();
      s.stop();
    }
    this.speech = [];
    this.duck.gain.cancelScheduledValues(this.ctx.currentTime);
    this.duck.gain.setTargetAtTime(1, this.ctx.currentTime, 0.1);
  }

  /** Ağır çekim: dünya boğuklaşır, derin bir uğultu iner; bitince geri açılır. */
  slow(on: boolean): void {
    if (!this.ctx) return;
    this.muffle.frequency.setTargetAtTime(on ? 480 : 20000, this.ctx.currentTime, on ? 0.04 : 0.09);
    if (this.ctx.state !== 'running') return;
    if (on) this.tone('sine', 150, 38, 0.5, this.env(0.5, 0.01, 0.55));
    else this.tone('sine', 60, 210, 0.16, this.env(0.16, 0.01, 0.2));
  }

  /** Tribün davulu: seri uzadıkça hızlanır ve dolar. Her karede çağrılır. */
  drums(streak: number, playing: boolean): void {
    const c = this.ctx;
    if (!c || c.state !== 'running' || !playing || streak < 1) {
      this.beat = 0;
      return;
    }
    const gap = 60 / Math.min(148, 96 + streak * 9) / 2;
    if (!this.beat || this.beat < c.currentTime - 0.2) this.beat = c.currentTime;
    if (c.currentTime < this.beat) return;
    this.beat += gap;
    const s = this.step++ % 8;
    const g = Math.min(1, 0.45 + streak * 0.12);
    if ([1, 0, 0, 1, 1, 0, 0, 0][s]) this.tone('sine', 118, 52, 0.12, this.env(0.24 * g, 0.004, 0.2));
    if (streak > 1 && (s === 2 || s === 6)) this.burst('bandpass', 1700, 0.13 * g, 0.002, 0.07);
    if (streak >= 3 && s % 2) this.burst('highpass', 6000, 0.035 * g, 0.001, 0.03);
  }

  /** Yöre oyunlarının sesleri: davulun tokmağı ve çubuğu, kaşık, alkış, sondaki topuk */
  drum(kind: Beat): void {
    if (this.ctx?.state !== 'running') return;
    if (kind === 'dum' || kind === 'vur') {
      const k = kind === 'vur' ? 1.35 : 1;
      this.tone('sine', 112, 54, 0.13, this.env(0.9 * k, 0.003, 0.26));
      this.burst('lowpass', 420, 0.6 * k, 0.002, 0.06);
      if (kind === 'vur') this.burst('bandpass', 1500, 1.4, 0.002, 0.1);
    } else if (kind === 'tek') {
      this.burst('bandpass', 2100, 1.6, 0.001, 0.05);
      this.tone('triangle', 260, 190, 0.05, this.env(0.5, 0.002, 0.08));
    } else if (kind === 'kasik') {
      const f = 1750 + Math.random() * 250;
      this.tone('triangle', f, f * 0.93, 0.03, this.env(0.6, 0.001, 0.045));
      this.burst('bandpass', 3300, 0.9, 0.001, 0.02);
    } else if (kind === 'uzay') {
      // Dalgalanan iki ince ses
      this.tone('sine', 620, 980, 0.4, this.env(0.16, 0.08, 0.34));
      this.tone('sine', 990, 640, 0.4, this.env(0.09, 0.08, 0.34));
    } else if (kind === 'ates') {
      this.burst('lowpass', 700, 0.9, 0.05, 0.36);
      this.burst('bandpass', 2400, 0.16, 0.05, 0.3);
    } else if (kind === 'bip') this.tone('square', 990, 990, 0.09, this.env(0.09, 0.003, 0.1));
    else if (kind === 'cizirti') {
      this.burst('highpass', 3200, 0.45, 0.001, 0.07);
      this.tone('sawtooth', 1500, 180, 0.09, this.env(0.14, 0.001, 0.1));
    } else if (kind === 'motor') {
      this.tone('sawtooth', 58, 66, 0.38, this.env(0.2, 0.05, 0.36));
      this.burst('lowpass', 260, 0.4, 0.05, 0.3);
    } else if (kind === 'tugla') {
      this.burst('bandpass', 900, 1.1, 0.001, 0.05);
      this.tone('triangle', 330, 150, 0.05, this.env(0.3, 0.001, 0.07));
    } else if (kind === 'cink') {
      for (const f of [2350, 3720]) this.tone('sine', f, f * 0.995, 0.25, this.env(0.13, 0.001, 0.28));
    } else if (kind === 'horul') {
      this.tone('sawtooth', 62, 96, 0.42, this.env(0.24, 0.12, 0.34));
      this.burst('bandpass', 380, 0.5, 0.15, 0.34);
    } else if (kind === 'gidak') {
      this.tone('sawtooth', 640, 980, 0.07, this.env(0.16, 0.004, 0.09));
      this.burst('bandpass', 1500, 0.5, 0.004, 0.06);
    } else if (kind === 'klik') {
      this.burst('highpass', 2600, 0.7, 0.001, 0.03);
      this.tone('square', 1900, 700, 0.03, this.env(0.12, 0.001, 0.04));
    } else if (kind === 'duduk') {
      this.tone('square', 2380, 2300, 0.2, this.env(0.07, 0.01, 0.2));
      this.tone('square', 2520, 2440, 0.2, this.env(0.06, 0.01, 0.2));
    } else if (kind === 'korna') {
      for (const f of [392, 494]) this.tone('sawtooth', f, f * 0.99, 0.17, this.env(0.12, 0.01, 0.17));
    } else if (kind === 'firca') this.burst('bandpass', 3000, 0.4, 0.06, 0.16);
    else if (kind === 'cirt') {
      for (const f of [4300, 4550]) this.tone('sine', f, f, 0.12, this.env(0.05, 0.01, 0.13));
    } else for (const f of [1150, 1700]) this.burst('bandpass', f, 2, 0.002, 0.07);
  }

  /** Ayağın havayı yaran savruluşu; power 0..1 */
  swing(power: number): void {
    if (this.ctx?.state === 'running') this.burst('bandpass', 500 + 700 * power, 0.1 + 0.16 * power, 0.05, 0.06);
  }

  /** Süre biterken her saniyede bir tık */
  tick(last: boolean): void {
    if (this.ctx?.state === 'running') this.tone('square', last ? 1320 : 880, last ? 1320 : 880, 0.05, this.env(0.07, 0.002, 0.07));
  }

  /** Bonus sesi; her bonus bir öncekinden, uzayan seride her gol öncekinden tiz */
  chime(i: number, streak = 0): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const f = 523 * 2 ** ([0, 4, 7, 12, 16, 19, 24][Math.min(6, i)]! / 12) * 2 ** (Math.min(10, streak) / 12);
    this.tone('triangle', f, f, 0.2, this.env(0.12, 0.004, 0.26));
    this.tone('sine', f * 2, f * 2, 0.12, this.env(0.05, 0.004, 0.16));
  }

  /** Görev ya da seviye */
  fanfare(): void {
    [0, 2, 4, 6].forEach((n, i) => setTimeout(() => this.chime(n), i * 85));
  }

  private env(peak: number, attack: number, decay: number): GainNode {
    const c = this.ctx!;
    const g = c.createGain();
    const t = c.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(this.master);
    return g;
  }

  private tone(type: OscillatorType, from: number, to: number, time: number, out: AudioNode): void {
    const c = this.ctx!;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, c.currentTime);
    o.frequency.exponentialRampToValueAtTime(to, c.currentTime + time);
    o.connect(out);
    o.start();
    o.stop(c.currentTime + time + 0.1);
  }

  private burst(type: BiquadFilterType, freq: number, peak: number, attack: number, decay: number): void {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    s.connect(f).connect(this.env(peak, attack, decay));
    s.start(0, Math.random() * 2);
    s.stop(c.currentTime + attack + decay + 0.1);
  }

  hit(type: EventType, speed: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const k = type === 'kick' ? Math.min(1, 0.45 + Math.max(0, speed - 24) / 25) : Math.min(1, speed / 26);
    switch (type) {
      case 'kick':
        // Dolgun gövde, derinin şaklaması, ardından topun ıslığı
        this.tone('sine', 150 + 70 * k * k, 42, 0.14, this.env(0.55 + 0.45 * k, 0.002, 0.2));
        this.tone('triangle', 330, 90, 0.05, this.env(0.3 * k, 0.001, 0.06));
        this.burst('lowpass', 520, 0.55 * k, 0.001, 0.07);
        this.burst('highpass', 2600, 0.3 * k * k, 0.001, 0.022);
        this.burst('bandpass', 700 + 1300 * k, 0.26 * k * k, 0.07, 0.42);
        break;
      case 'post':
        for (const [f, g] of [[398, 0.3], [1064, 0.24], [1790, 0.16], [2710, 0.1]] as const) this.tone('sine', f, f * 0.997, 0.9, this.env(g * (0.4 + k), 0.002, 0.85));
        this.burst('highpass', 2500, 0.25 * k, 0.001, 0.04);
        this.gasp();
        break;
      case 'net':
        this.burst('highpass', 2600, 0.16 + 0.3 * k, 0.012, 0.34);
        this.burst('bandpass', 700, 0.15 * k, 0.01, 0.2);
        break;
      case 'wall':
      case 'keeper':
        this.tone('triangle', 120, 55, 0.08, this.env(0.3 + 0.4 * k, 0.003, 0.11));
        this.burst('lowpass', 900, 0.35 * k + 0.1, 0.002, 0.08);
        break;
      case 'catch':
        // Eldivenin topu kapması
        this.burst('lowpass', 1300, 0.45, 0.003, 0.09);
        this.tone('triangle', 170, 80, 0.06, this.env(0.35, 0.002, 0.08));
        break;
      case 'land':
        // Gövdenin çime vurması ve kayması
        this.tone('sine', 78, 38, 0.1, this.env(0.42, 0.004, 0.15));
        this.burst('lowpass', 420, 0.3, 0.004, 0.12);
        this.burst('bandpass', 1500, 0.07, 0.03, 0.3);
        break;
      case 'ground':
        this.tone('sine', 95, 50, 0.06, this.env(0.12 * k + 0.03, 0.003, 0.08));
        break;
      case 'goal':
        this.cheer();
        break;
    }
  }

  cheer(): void {
    const c = this.ctx!;
    const g = this.roar.gain;
    const t = c.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(0.85, t, 0.12);
    g.setTargetAtTime(0.4, t + 1.6, 0.7);
    g.setTargetAtTime(0.0001, t + 3.2, 0.9);
    this.voices(1.6, 230, 262, 0.05, [700, 1150]);
  }

  /** Kaçan gol: "ooo" */
  gasp(): void {
    if (!this.ctx) return;
    this.voices(1.1, 205, 148, 0.06, [430, 820]);
    const t = this.ctx.currentTime;
    this.roar.gain.cancelScheduledValues(t);
    this.roar.gain.setTargetAtTime(0.22, t, 0.1);
    this.roar.gain.setTargetAtTime(0.0001, t + 0.6, 0.4);
  }

  private voices(time: number, from: number, to: number, peak: number, formants: number[]): void {
    const c = this.ctx!;
    const out = this.env(peak, 0.16, time);
    for (const f of formants) {
      const b = c.createBiquadFilter();
      b.type = 'bandpass';
      b.frequency.value = f;
      b.Q.value = 3;
      b.connect(out);
      for (let i = 0; i < 9; i++) {
        const d = 0.72 + Math.random() * 0.75;
        this.tone('sawtooth', from * d, to * d, time, b);
      }
    }
  }

  whistle(): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const c = this.ctx;
    const g = this.env(0.07, 0.01, 0.42);
    const o = c.createOscillator();
    o.type = 'square';
    o.frequency.value = 2850;
    const trill = c.createOscillator();
    trill.frequency.value = 38;
    const d = c.createGain();
    d.gain.value = 190;
    trill.connect(d).connect(o.frequency);
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 2850;
    f.Q.value = 4;
    o.connect(f).connect(g);
    for (const n of [o, trill]) {
      n.start();
      n.stop(c.currentTime + 0.5);
    }
  }
}
