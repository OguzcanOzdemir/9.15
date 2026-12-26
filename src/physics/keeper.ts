import { ANKLE, at, frame, frameOf, J, joints, local, massCenter, palmOf, Ragdoll, shape, type Frame, type Joints, type Pose } from './body';
import { GRAVITY } from './constants';
import { gauss, range, type Rng } from './rng';
import type { Setup } from './setup';
import { add, clamp, len, lerp, mix, scale, smooth, sub, v3, type Vec3 } from './vec';

/** Topun verilen z hizasından geçeceği nokta */
export interface Crossing {
  t: number;
  x: number;
  y: number;
  /** Falso olmasaydı geçeceği yatay konum */
  straightX: number;
}

/** Kalecinin topu karşıladığı düzlem: gövdesinin bu kadar önü */
const FRONT = 0.22;
/** Ayaktayken kollarını uzattığı düzlem */
const AHEAD = 0.62;
const HIP = 0.77;
const HOLD = 0.11;

/** Hazır duruş. sway: yana kayma, step: yerden kalkan ayak (+ sol), hop: 0..1 sıçrayış, low: çömelme, clap: 0..1 eller önde birleşik */
export function stance(home: { x: number; z: number }, o: { sway?: number; step?: number; hop?: number; low?: number; clap?: number; wide?: number } = {}): Pose {
  const { sway = 0, step = 0, hop = 0, low = 0, clap = 0, wide = 0 } = o;
  const x = home.x + sway;
  const y = HIP + hop * 0.09 - low;
  const hips = v3(x, y, home.z);
  const pitch = 0.4 + low * 1.6 - 0.12 * wide;
  const lift = hop * 0.07;
  const hand = (s: number): Vec3 => {
    const rest = v3(x + s * (0.42 + 0.26 * wide), y + 0.2 + 0.16 * wide + hop * 0.05, home.z + 0.44 - 0.14 * wide);
    return mix(rest, v3(x + s * 0.075, y + 0.36, home.z + 0.46), clap);
  };
  const gap = 0.33 + 0.04 * hop;
  return {
    hips, frame: frame(0, pitch * 0.55), chest: frame(-sway * 0.25, pitch), handL: hand(1), handR: hand(-1),
    footL: v3(x + gap, ANKLE + lift + Math.max(0, step), home.z + 0.02), footR: v3(x - gap, ANKLE + lift + Math.max(0, -step), home.z + 0.02),
  };
}

/** Vuruş anındaki küçük sıçrayış ve ardından ayakların yere oturması */
const settle = (home: { x: number; z: number }, t: number): Pose =>
  stance(home, { hop: Math.sin(Math.PI * clamp(t / 0.2, 0, 1)), low: 0.09 * smooth(0.14, 0.26, t), wide: 0.35 * smooth(0, 0.2, t) });

interface Plan {
  mode: 'watch' | 'stand' | 'leap';
  /** Ellerin topu bekleyeceği yer ve an */
  target: Vec3;
  /** Topun gerçekte geçeceği yer: ayakta kalan kaleci gözünü toptan ayırmaz, yanılgısını düzeltir */
  real: Vec3;
  arrive: number;
  /** Dalış yönü */
  side: -1 | 0 | 1;
  /** Yan adımların bittiği yer ve an */
  from: number;
  go: number;
  /** Ayakların yerden kesildiği an, o andaki kalça ve ağırlık merkezinin kazandığı hız */
  off: number;
  hips: Vec3;
  v: Vec3;
  lean0: number;
  lean: number;
  /** Tek elle uzanan kol: +1 sol, -1 sağ, 0 iki el */
  solo: -1 | 0 | 1;
}

/** Başlangıç ve bitiş hızı verilen yumuşak geçiş (Hermite) */
function ease(a: number, b: number, v: number, T: number, t: number): number {
  const u = clamp(t / T, 0, 1);
  const u2 = u * u;
  const u3 = u2 * u;
  return a * (2 * u3 - 3 * u2 + 1) + b * (3 * u2 - 2 * u3) + v * T * (u3 - u2);
}

/** Uzanmış ellerin kalçaya uzaklığı */
const REACH = 1.13;
/** Havada kalabildiği en uzun süre ve itişin sınırları, s */
const AIR = 0.42;
const PUSH_MIN = 0.13;
const PUSH_MAX = 0.27;
/** Yerde kaldığı ve doğrulmasının sürdüğü zaman, s */
const REST = 0.42;
const RISE = 0.95;

/**
 * Kaleci: kararı aklı verir, hareketi gövdesi yapar. Ayakları yerdeyken adım atar ve itilir;
 * yerden kesildiği an yolunu yalnızca bacaklarının verdiği hız ve yer çekimi belirler.
 * Topa, çime ve direğe çarpmaları gerçek kütlelerle çözülür.
 */
export class Keeper {
  readonly body = new Ragdoll();
  readonly react: number;
  /** Topu tuttuğu an */
  caught = Infinity;
  /** Atışın sonucu: +1 kurtardı, -1 gol yedi */
  mood = 0;
  /** Gövdesinin yere değdiği an */
  landed = Infinity;
  private plan: Plan | null = null;
  private touched = Infinity;
  private snap: Joints | null = null;
  private readonly home: { x: number; z: number };
  private readonly skill: number;
  private readonly goal = joints();
  /** Bir hareketten ötekine geçerken aradaki fark; hızla erir, gövde sıçramaz */
  private readonly gap = joints();
  private phase = 0;
  private since = 0;

  constructor(setup: Setup, r: Rng) {
    this.home = setup.keeper;
    this.skill = setup.skill;
    // Vuruşu topun değil, bacağın gelişinden okur
    this.react = range(r, 0, 0.12) + 0.18 * (1 - setup.skill);
    shape(settle(this.home, 0), this.body.x);
  }

  /** Bileklerin topa direnci: usta kaleci serttir, tek elle uzanan zayıf kalır. */
  get firm(): number {
    return this.plan?.mode === 'stand' ? 1 : clamp((this.plan?.solo ? 0.2 : 0.5) + 0.35 * this.skill, 0, 1);
  }

  get diving(): boolean {
    return this.plan?.mode === 'leap';
  }

  /** Tepki anında topun gideceği yeri okuyup ne yapacağına karar verir. Falsoya biraz kanar. */
  decide(t: number, read: (z: number) => Crossing | null, r: Rng): void {
    const { home, skill } = this;
    const errX = gauss(r) * lerp(0.28, 0.23, skill);
    const errY = gauss(r) * lerp(0.18, 0.13, skill);
    const fooled = range(r, 0, 0.32);
    const react = Math.max(t, this.react);
    const idle: Plan = { mode: 'watch', target: v3(), real: v3(), arrive: Infinity, side: 0, from: home.x, go: react, off: Infinity, hips: v3(home.x, HIP, home.z), v: v3(), lean0: 0, lean: 0, solo: 0 };
    this.plan = idle;
    const c = read(home.z + FRONT);
    if (!c) return;
    // Yavaş topta yanılgısını düzeltmeye vakti kalır
    const x = lerp(c.x, c.straightX, fooled * clamp(1.55 - (c.t - react), 0.25, 1)) + errX;
    const y = clamp(c.y + errY, 0.13, 2.7);
    // Açıkça dışarı giden topa atlamaz
    if (Math.abs(x) > 4.6 || c.y > 3.2) return;
    const T = Math.max(0.16, c.t - react);
    const arrive = react + T;
    const target = v3(x, y, home.z + FRONT);
    const far = x - home.x;
    // Vakti varsa önce yan adımla topun arkasına geçer
    const spare = Math.max(0, T - PUSH_MAX - AIR * 0.75);
    const walk = Math.sign(far) * Math.min(Math.max(0, Math.abs(far) - 0.25), 2.3 * Math.max(0, T - 0.2));
    if (Math.abs(far - walk) < 0.5 && y < 2.02 && (y > 0.5 || Math.abs(far - walk) < 0.3)) {
      // Top çapraz gelir: geçişini gövdesinin değil, uzanan ellerinin hizasında okur
      const e = read(home.z + AHEAD) ?? c;
      this.plan = { ...idle, mode: 'stand', target: v3(x + e.x - c.x, clamp(y + e.y - c.y, 0.13, 2.1), home.z + AHEAD - 0.06), real: v3(e.x, clamp(e.y, 0.13, 2.1), home.z + AHEAD - 0.06), arrive: Math.max(react + 0.1, e.t), side: 0, from: home.x + walk * 1.02, go: react + Math.max(0.12, Math.min(T - 0.06, Math.abs(walk) / 2.3 + 0.1)) };
      return;
    }
    const side = Math.abs(far) < 0.3 ? 0 : far < 0 ? -1 : 1;
    const from = home.x + side * Math.min(Math.max(0, Math.abs(far) - 1.3), 2.1 * Math.max(0, spare - 0.03), 0.9);
    const go = react + spare;
    const left = arrive - go;
    const push = clamp(left * 0.48, PUSH_MIN, PUSH_MAX);
    const air = Math.max(0.05, left - push);
    const off = go + push;
    const need = Math.abs(x - from);
    // Gövdenin varış eğimi: topa giden doğru; kısa sürede o kadar dönemez
    const lean = side * Math.min(Math.atan2(need, Math.max(0.12, y - 0.55)), 1.5, 0.35 + 4.6 * air + 0.5 * push);
    const lean0 = side * Math.min(0.5, Math.abs(lean) * 0.5);
    const hips0 = v3(from + side * Math.min(0.62, need * 0.36, push * lerp(2.1, 2.9, skill)), lerp(0.62, 0.86, clamp((y - 0.4) / 1.3, 0, 1)), home.z + 0.04);
    const reach = REACH + 0.09 * smooth(1.9, 2.5, need);
    const end = v3(x - Math.sin(lean) * reach, Math.max(0.27, y - Math.cos(lean) * reach), home.z + 0.06);
    if (side === 0) end.x = lerp(from, x, 0.8);
    const solo = need > 2.15 ? ((y > 1.25 ? -side : side) as -1 | 1) : 0;
    const plan: Plan = { mode: 'leap', target, real: target, arrive, side, from, go, off, hips: hips0, v: v3(), lean0, lean, solo };
    this.plan = plan;
    // Ağırlık merkezi havada parabol çizer; gereken hız bacakların verebileceğinden fazlaysa kısa kalır
    const a = massCenter(shape(this.push(plan, 1)));
    const b = massCenter(shape(this.flight(plan, end, 1)));
    const power = lerp(3.6, 6.4, skill);
    const vx = (b.x - a.x) / air;
    const speed = Math.min(Math.abs(vx), power, 1.1 + push * lerp(15, 25, skill));
    plan.v = v3(Math.sign(vx) * speed, clamp((b.y - a.y) / air + (GRAVITY * air) / 2, -1.6, 2.7), (b.z - a.z) / air);
  }

  /** Yan adım: ayaklar sırayla kalkar */
  private shuffle(p: Plan, t: number): Pose {
    const T = Math.max(0.05, p.go - this.react);
    const k = clamp((t - this.react) / T, 0, 1);
    const d = p.from - this.home.x;
    const steps = Math.max(1, Math.round(Math.abs(d) / 0.45));
    const x = this.home.x + d * smooth(0, 1, k);
    const s = stance({ x, z: this.home.z }, { low: 0.09, wide: 0.35 });
    if (Math.abs(d) < 0.05) return s;
    // Önce gidilen yandaki ayak açılır, öteki peşinden gelir
    const foot = (lead: boolean): Vec3 => {
      const u = clamp(k * steps - Math.min(steps - 1, Math.floor(k * steps)), 0, 1);
      const base = Math.min(steps - 1, Math.floor(k * steps));
      const w = lead ? smooth(0, 0.55, u) : smooth(0.45, 1, u);
      const g = (lead ? Math.sign(d) : -Math.sign(d)) * 0.34;
      return v3(this.home.x + g + (d * (base + w)) / steps, ANKLE + 0.08 * Math.sin(Math.PI * w), this.home.z + 0.02);
    };
    const leftLeads = d > 0;
    s.footL = foot(leftLeads);
    s.footR = foot(!leftLeads);
    s.chest = frame(Math.sign(d) * 0.1, 0.42);
    return s;
  }

  /** Kolların topa atılışı 0..1: itişin başında başlar, uçuşun ortasında biter */
  private thrown(p: Plan, t: number): number {
    return smooth(lerp(p.go, p.off, 0.1), Math.max(lerp(p.off, p.arrive, 0.55), p.go + 0.3), t);
  }

  /** Eller omzun içinden kestirmeden değil, gövdenin önünden dolaşarak topa gider; önce aşağıdan hız alır. */
  private throwHand(p: Plan, hips: Vec3, c: Frame, h: number, t: number): Vec3 {
    const lean = p.lean;
    const o = p.solo && h !== p.solo ? v3(-p.side * 0.32, -0.12, 0.05) : p.solo ? v3() : v3(h * HOLD * Math.cos(lean), -h * HOLD * Math.sin(lean), 0);
    const sh = local(hips, c, h * 0.225, 0.498, 0.085);
    const to = sub(add(p.target, o), sh);
    const u = this.thrown(p, t);
    const n = clamp(len(to), 0.3, 0.556);
    const a = local(v3(), c, h * 0.26, -0.3 - 0.12 * Math.sin(Math.PI * Math.min(1, u * 3)), 0.3);
    const m = local(v3(), c, h * 0.1, 0.1, 0.5);
    const d = add(add(scale(a, (1 - u) ** 2), m, 2 * u * (1 - u)), to, (u * u * 0.5) / Math.max(0.01, len(to)));
    return add(sh, d, lerp(len(a), n, u) / Math.max(0.01, len(d)));
  }

  /** İtiş, k 0..1: dış ayak açılıp basar, kalça üstünden geçer, bacak gövdeyi topa fırlatır */
  private push(p: Plan, k: number): Pose {
    const T = Math.max(0.05, p.off - p.go);
    const s = p.side;
    const t = k * T;
    const hips = v3(ease(p.from, p.hips.x, p.v.x, T, t), ease(HIP - 0.09, p.hips.y, p.v.y, T, t) - 0.05 * Math.sin(Math.PI * k), lerp(this.home.z, p.hips.z, k));
    const lean = p.lean0 * smooth(0, 1, k);
    const chest = frame(lean * 1.25, 0.42 - 0.25 * k, s * 0.12 * k);
    const hand = (h: number): Vec3 => this.throwHand(p, hips, chest, h, p.go + t);
    const foot = (h: number): Vec3 => {
      const f = v3(p.from + h * 0.34, ANKLE, this.home.z + 0.02);
      if (s === 0) return v3(f.x, ANKLE + 0.05 * smooth(0.85, 1, k), f.z);
      if (h === s) {
        const o = smooth(0, 0.45, k);
        return v3(f.x + s * 0.16 * o, ANKLE + 0.07 * Math.sin(Math.PI * o), f.z + 0.05 * o);
      }
      // İç ayak yerden sürüklenerek ayrılır
      const o = smooth(0.5, 1, k);
      return v3(f.x + s * 0.3 * o, ANKLE + 0.14 * o, f.z - 0.06 * o);
    };
    return { hips, frame: frame(lean, 0.2, 0), chest, handL: hand(1), handR: hand(-1), footL: foot(1), footR: foot(-1), elbow: add(chest.u, chest.f, -0.6), bent: this.thrown(p, p.go + t) };
  }

  /** Havadaki duruş, k 0 kalkış 1 varış: gövde yay gibi açılır, itiş bacağı uzar, öteki diz karna çekilir */
  private flight(p: Plan, hips: Vec3, k: number): Pose {
    const s = p.side;
    const lean = lerp(p.lean0, p.lean, smooth(0, 1, k));
    const f = frame(lean, 0.05, s * 0.18);
    const chest = frame(lean + s * 0.12 * smooth(0.2, 1, k), 0.04, s * 0.3 * k);
    const hand = (h: number): Vec3 => this.throwHand(p, hips, chest, h, lerp(p.off, p.arrive, k));
    const foot = (h: number): Vec3 => {
      if (s === 0) return local(hips, f, h * 0.2, -0.86, -0.12);
      return h === s ? local(hips, f, h * 0.16, lerp(-0.86, -0.6, smooth(0.1, 0.8, k)), 0.16) : local(hips, f, h * (0.2 + 0.14 * k), -0.9, -0.12 * k);
    };
    return { hips, frame: f, chest, handL: hand(1), handR: hand(-1), footL: foot(1), footR: foot(-1), elbow: add(chest.u, chest.f, -0.6), bent: this.thrown(p, lerp(p.off, p.arrive, k)) };
  }

  /** Topu göğsüne bastırır. */
  private hug(p: Pose): Pose {
    const c = p.chest ?? p.frame;
    return { ...p, handL: local(p.hips, c, 0.12, 0.34, 0.36), handR: local(p.hips, c, -0.12, 0.34, 0.36), elbow: undefined };
  }

  /** Yerde: gövde o anki yönünde kalır, kollar başı korur, dizler toplanır. */
  private sprawl(): Pose {
    const { x } = this.body;
    const hips = at(x, J.hips);
    const f = frameOf(x);
    const pose: Pose = {
      hips, frame: f, handL: local(hips, f, 0.2, 0.86, 0.34), handR: local(hips, f, -0.2, 0.86, 0.34),
      footL: local(hips, f, 0.16, -0.74, -0.16), footR: local(hips, f, -0.16, -0.62, -0.02),
    };
    return this.caught < Infinity ? this.hug(pose) : pose;
  }

  /** Doğrulma, k 0..1: önce dizlerinin üstüne, sonra ayağa. Gol yediyse dizlerinin üstünde kalır. */
  private rise(k: number): Joints {
    this.snap ??= this.body.x.slice();
    const from = this.snap;
    const h = at(from, J.hips);
    const s = Math.sign(h.x - at(from, J.head).x) || 1;
    const x = clamp(h.x, -4.6, 4.6);
    const z = Math.max(0.25, h.z);
    const sad = this.mood < 0;
    const knee = frame(-s * (sad ? 0.05 : 0.22), sad ? 0.62 : 0.5);
    const kh = v3(x, sad ? 0.5 : 0.56, z);
    const kneel: Pose = {
      hips: kh, frame: frame(0, 0.12), chest: knee,
      handL: sad ? v3(x + 0.2, 0.52, z + 0.32) : s < 0 ? v3(x + 0.5, 0.1, z + 0.36) : v3(x + 0.26, 0.56, z + 0.36),
      handR: sad ? v3(x - 0.2, 0.52, z + 0.32) : s > 0 ? v3(x - 0.5, 0.1, z + 0.36) : v3(x - 0.26, 0.56, z + 0.36),
      footL: v3(x + 0.18, 0.1, z - 0.36), footR: sad || s > 0 ? v3(x - 0.18, 0.1, z - 0.36) : v3(x - 0.24, ANKLE, z + 0.3), knee: v3(0, -0.35, 1),
    };
    if (!sad && s > 0) kneel.footL = v3(x + 0.24, ANKLE, z + 0.3);
    const a = shape(this.caught < Infinity ? this.hug(kneel) : kneel);
    const stand = stance({ x, z }, { low: -0.1 });
    // Kurtarıştan sonra yumruklarını sıkar
    if (this.mood > 0) {
      stand.handL = v3(x + 0.34, 1.52, z + 0.3);
      stand.handR = v3(x - 0.34, 1.52, z + 0.3);
    }
    const b = shape(this.caught < Infinity ? this.hug(stand) : stand);
    const u = smooth(0, 0.5, k);
    const w = sad ? 0 : smooth(0.45, 1, k);
    for (let i = 0; i < a.length; i++) this.goal[i] = lerp(lerp(from[i]!, a[i]!, u), b[i]!, w);
    return this.goal;
  }

  private standing(p: Plan, t: number): Pose {
    const { react } = this;
    const pose = this.shuffle(p, t);
    const target = mix(p.target, p.real, lerp(0.45, 0.8, this.skill) * smooth(react, p.arrive - 0.08, t));
    const y = target.y;
    // Yere gelen topa diz çöker, yüksektekine dikilir
    const k = smooth(react + 0.04, Math.max(react + 0.2, p.arrive - 0.04), t);
    const hips = v3(pose.hips.x, lerp(pose.hips.y, y < 0.75 ? lerp(0.5, 0.74, clamp((y - 0.15) / 0.6, 0, 1)) : lerp(0.76, 0.93, clamp((y - 0.8) / 0.8, 0, 1)), k), pose.hips.z);
    const pitch = lerp(0.42, y < 0.75 ? 0.85 : lerp(0.32, 0.02, clamp((y - 0.8) / 0.9, 0, 1)), k);
    const after = smooth(0.25, 0.7, t - Math.min(p.arrive, this.touched) - 0.1);
    const reach = k * (1 - after);
    const hand = (h: number): Vec3 => mix(h > 0 ? pose.handL : pose.handR, add(target, v3(h * HOLD, 0, -0.06)), reach);
    const lean = clamp((target.x - hips.x) * 0.5, -0.4, 0.4) * reach;
    const chest = frame(lean, pitch);
    // Uzanırken dirsekler aşağıda, gövdenin önünde kalır
    const out: Pose = { ...pose, hips, frame: frame(0, pitch * 0.5), chest, handL: hand(1), handR: hand(-1), elbow: scale(chest.u, -1), bent: reach };
    if (this.caught < Infinity) {
      // Topu göğsüne alıp doğrulur
      const up = smooth(0.35, 0.95, t - this.caught);
      const c = lerp(pitch, 0.12, up);
      return this.hug({ ...out, hips: v3(hips.x, lerp(hips.y, 0.9, up), hips.z), frame: frame(0, c * 0.5), chest: frame(0, c) });
    }
    if (this.mood < 0 && after > 0) {
      // Gol yedi: omuzları düşer, elleri beline gider
      out.hips.y = lerp(hips.y, 0.93, after);
      out.chest = frame(0, 0.3);
      out.handL = mix(out.handL, v3(hips.x + 0.24, 0.98, hips.z + 0.16), after);
      out.handR = mix(out.handR, v3(hips.x - 0.24, 0.98, hips.z + 0.16), after);
    } else if (this.mood > 0 && after > 0) {
      out.handL = mix(out.handL, v3(hips.x + 0.36, 1.5, hips.z + 0.32), after);
      out.handR = mix(out.handR, v3(hips.x - 0.36, 1.5, hips.z + 0.32), after);
    }
    return out;
  }

  /** Ayakları yerdeyken izlenen hareket; phase değişince önceki duruştan yumuşakça geçer. */
  private track(phase: number, pose: Pose, t: number, dt: number): void {
    const { body, goal, gap } = this;
    shape(pose, goal);
    if (phase !== this.phase) {
      this.phase = phase;
      this.since = t;
      for (let i = 0; i < goal.length; i++) gap[i] = body.x[i]! + body.v[i]! * dt - goal[i]!;
    }
    const k = phase ? 1 - smooth(0, 0.12, t - this.since) : 0;
    if (k > 0) for (let i = 0; i < goal.length; i++) goal[i]! += gap[i]! * k;
    body.track(goal, dt);
  }

  /** Gövdeyi dt kadar ilerletir; t adımın sonundaki an. */
  step(t: number, dt: number): void {
    const { body, plan: p, goal } = this;
    if (!p || t < this.react) return this.track(0, settle(this.home, t), t, dt);
    if (p.mode === 'watch') return body.step(dt, { goal: shape(stance(this.home, { low: 0.09 * (1 - smooth(0.6, 1.1, t)), wide: 0.35 * (1 - smooth(0.6, 1.1, t)) }), goal), tone: 0.6, planted: true });
    if (p.mode === 'stand') return body.step(dt, { goal: shape(this.standing(p, t), goal), tone: 1, planted: true });
    if (t < p.go) return this.track(1, this.shuffle(p, t), t, dt);
    if (t < p.off) return this.track(2, this.push(p, (t - p.go) / (p.off - p.go)), t, dt);
    if (t - dt < p.off) body.launch(p.v);
    if (this.landed === Infinity) {
      const k = (t - p.off) / Math.max(0.05, p.arrive - p.off);
      const pose = this.flight(p, at(body.x, J.hips), Math.min(1.15, k));
      // Topu geçtikten sonra kollar inişi karşılamak için gevşer
      const tone = t < Math.min(p.arrive + 0.03, this.touched) ? 1 : 0.55;
      body.step(dt, { goal: shape(this.caught < Infinity ? this.hug(pose) : pose, goal), tone, planted: false });
      if (body.impact > 0 || (p.side === 0 && k > 0.6 && at(body.x, J.ftL).y < ANKLE + 0.01)) this.landed = t;
      return;
    }
    const down = t - this.landed;
    // Ayaküstü inen kaleci yatmaz, dengesini bulur
    if (p.side === 0) return body.step(dt, { goal: this.rise(0.45 + 0.55 * clamp(down / 0.6, 0, 1)), tone: 0.5, planted: true });
    const wait = this.mood < 0 ? REST * 1.5 : REST;
    if (down < wait) return body.step(dt, { goal: shape(this.sprawl(), goal), tone: lerp(0.4, 0.12, smooth(0, 0.3, down)), planted: false });
    body.step(dt, { goal: this.rise(clamp((down - wait) / RISE, 0, 1)), tone: 0.4 * smooth(0, 0.25, down - wait) + 0.05, planted: true });
  }

  hit(t: number): void {
    this.touched = Math.min(this.touched, t);
  }

  /** Tutulan topun yeri */
  get holding(): Vec3 {
    const c = mix(palmOf(this.body.x, 'L'), palmOf(this.body.x, 'R'), 0.5);
    return add(c, frameOf(this.body.x).f, 0.03);
  }
}
