import { GRAVITY, POST_R, POST_X, BAR_Y } from './constants';
import { add, clamp, cross, dot, len, mix, scale, sub, v3, type Vec3 } from './vec';

/** Gövdenin eklemleri. Kaleci sahaya bakar: L onun solu, sahnede +x. */
export const J = { hips: 0, neck: 1, head: 2, shL: 3, shR: 4, elL: 5, elR: 6, haL: 7, haR: 8, hipL: 9, hipR: 10, knL: 11, knR: 12, ftL: 13, ftR: 14 } as const;
export const JOINTS = 15;
export type Joints = Float64Array;
export const joints = (): Joints => new Float64Array(JOINTS * 3);

/** Modelin kemik ölçüleri, m: ekrandaki iskeletle aynı */
const HIP = v3(0.118, 0.004, 0.057);
const NECK = v3(0, 0.611, 0.078);
const HEAD = v3(0, 0.77, 0.1);
const SHOULDER = v3(0.225, 0.498, 0.085);
export const UPPER_ARM = 0.27;
export const FORE_ARM = 0.288;
export const THIGH = 0.462;
export const SHIN = 0.484;
/** Bilekten avuç ortasına */
const PALM = 0.09;
/** Ayakta duran ayak bileğinin yerden yüksekliği */
export const ANKLE = 0.085;

/** Kütle (kg, toplam 80) ve eklemin yere değen yarıçapı (m) */
const MASS = [14, 12, 5, 7, 7, 2.2, 2.2, 1.3, 1.3, 7, 7, 5, 5, 2.2, 2.2];
const RADIUS = [0.12, 0.11, 0.11, 0.11, 0.11, 0.05, 0.05, 0.045, 0.045, 0.12, 0.12, 0.065, 0.065, 0.075, 0.075];
const TOTAL = MASS.reduce((a, b) => a + b, 0);
/** Forma ve eldivenin çimdeki sürtünmesi */
const GRASS = 0.55;

export const at = (x: Joints, i: number): Vec3 => v3(x[i * 3]!, x[i * 3 + 1]!, x[i * 3 + 2]!);
export function put(x: Joints, i: number, p: Vec3): void {
  x[i * 3] = p.x;
  x[i * 3 + 1] = p.y;
  x[i * 3 + 2] = p.z;
}
export function massCenter(x: Joints): Vec3 {
  const c = v3();
  for (let i = 0; i < JOINTS; i++) {
    const m = MASS[i]! / TOTAL;
    c.x += x[i * 3]! * m;
    c.y += x[i * 3 + 1]! * m;
    c.z += x[i * 3 + 2]! * m;
  }
  return c;
}

const unit = (a: Vec3): Vec3 => scale(a, 1 / Math.max(1e-9, len(a)));

/** Gövdenin yönü: sol, yukarı, ön */
export interface Frame {
  l: Vec3;
  u: Vec3;
  f: Vec3;
}

/** lean: +x yanına yatış, pitch: öne eğilme, yaw: göğsün +x yanına dönüşü */
export function frame(lean: number, pitch = 0, yaw = 0): Frame {
  const u0 = v3(Math.sin(lean), Math.cos(lean), 0);
  const l0 = v3(Math.cos(lean), -Math.sin(lean), 0);
  const f1 = v3(l0.x * Math.sin(yaw), l0.y * Math.sin(yaw), Math.cos(yaw));
  const l = cross(u0, f1);
  const c = Math.cos(pitch);
  const s = Math.sin(pitch);
  return { l, u: add(scale(u0, c), f1, s), f: add(scale(f1, c), u0, -s) };
}

/** Gövdenin o anki gerçek yönü */
export function frameOf(x: Joints): Frame {
  return along(x, add(sub(at(x, J.shL), at(x, J.shR)), sub(at(x, J.hipL), at(x, J.hipR))));
}

/** Omurga doğrultusu ve verilen yan eksenden gövde yönü. Boyun kalçanın biraz önünde durduğu için o açı geri alınır. */
export function along(x: Joints, side: Vec3): Frame {
  const d = unit(sub(at(x, J.neck), at(x, J.hips)));
  const l = unit(add(side, d, -dot(side, d)));
  const n = Math.hypot(NECK.y, NECK.z);
  const u = add(scale(d, NECK.y / n), cross(l, d), -NECK.z / n);
  return { l, u, f: cross(l, u) };
}

/** Çerçeveye göre verilen noktanın dünyadaki yeri */
export const local = (o: Vec3, k: Frame, l: number, u: number, f: number): Vec3 => add(add(add(o, k.l, l), k.u, u), k.f, f);

/** Bir duruş: kalça, gövde yönü, bilekler ve ayaklar. Dirsek ve diz ters kinematikle bulunur. */
export interface Pose {
  hips: Vec3;
  frame: Frame;
  /** Belden yukarısının yönü; verilmezse gövdeyle aynı */
  chest?: Frame;
  handL: Vec3;
  handR: Vec3;
  footL: Vec3;
  footR: Vec3;
  /** Dirseklerin bakacağı yön ve ona ne kadar döndükleri 0..1; dizlerin bakacağı yön */
  elbow?: Vec3;
  bent?: number;
  knee?: Vec3;
}

function bend(x: Joints, a: Vec3, target: Vec3, l1: number, l2: number, pole: Vec3, mid: number, tip: number): void {
  let d = sub(target, a);
  const n = clamp(len(d), Math.abs(l1 - l2) + 0.12, (l1 + l2) * 0.997);
  d = unit(d);
  const k = (l1 * l1 - l2 * l2 + n * n) / (2 * n);
  const h = Math.sqrt(Math.max(0, l1 * l1 - k * k));
  let p = add(pole, d, -dot(pole, d));
  p = len(p) < 1e-4 ? v3(0, 0, 1) : unit(p);
  put(x, mid, add(add(a, d, k), p, h));
  put(x, tip, add(a, d, n));
}

/** Duruşu eklem yerlerine çevirir. */
export function shape(p: Pose, out: Joints = joints()): Joints {
  const { hips, frame: b } = p;
  const c = p.chest ?? b;
  put(out, J.hips, hips);
  put(out, J.neck, local(hips, c, 0, NECK.y, NECK.z));
  put(out, J.head, local(hips, c, 0, HEAD.y, HEAD.z));
  for (const s of [1, -1]) {
    const left = s > 0;
    const sh = local(hips, c, s * SHOULDER.x, SHOULDER.y, SHOULDER.z);
    const hp = local(hips, b, s * HIP.x, HIP.y, HIP.z);
    put(out, left ? J.shL : J.shR, sh);
    put(out, left ? J.hipL : J.hipR, hp);
    // Dirsek dışa ve aşağı, diz öne ve biraz dışa bakar
    const loose = add(add(scale(c.l, s * 0.9), c.u, -0.7), c.f, -0.25);
    const e = p.elbow ? mix(loose, p.elbow, p.bent ?? 1) : loose;
    const k = add(p.knee ?? b.f, b.l, s * 0.25);
    bend(out, sh, left ? p.handL : p.handR, UPPER_ARM, FORE_ARM, e, left ? J.elL : J.elR, left ? J.haL : J.haR);
    bend(out, hp, left ? p.footL : p.footR, THIGH, SHIN, k, left ? J.knL : J.knR, left ? J.ftL : J.ftR);
  }
  return out;
}

/** i, j, boy, sertlik */
type Link = [number, number, number, number];
const REST = shape({ hips: v3(), frame: frame(0), handL: v3(0.4, 0, 0), handR: v3(-0.4, 0, 0), footL: v3(0.118, -0.94, 0.057), footR: v3(-0.118, -0.94, 0.057) });
const link = (i: number, j: number, k = 1): Link => [i, j, len(sub(at(REST, i), at(REST, j))), k];
/** Kemikler; gövdenin çaprazları omurga esnesin diye yumuşaktır */
const BONES: Link[] = [
  link(J.hips, J.neck), link(J.hips, J.hipL), link(J.hips, J.hipR), link(J.hipL, J.hipR), link(J.neck, J.shL), link(J.neck, J.shR), link(J.shL, J.shR), link(J.neck, J.head),
  link(J.hips, J.shL, 0.4), link(J.hips, J.shR, 0.4), link(J.neck, J.hipL, 0.4), link(J.neck, J.hipR, 0.4), link(J.head, J.shL, 0.3), link(J.head, J.shR, 0.3),
  [J.shL, J.elL, UPPER_ARM, 1], [J.shR, J.elR, UPPER_ARM, 1], [J.elL, J.haL, FORE_ARM, 1], [J.elR, J.haR, FORE_ARM, 1],
  [J.hipL, J.knL, THIGH, 1], [J.hipR, J.knR, THIGH, 1], [J.knL, J.ftL, SHIN, 1], [J.knR, J.ftR, SHIN, 1],
];
/** Eklemlerin birbirine bundan fazla yaklaşamadığı yerler: diz ve dirsek katlanma sınırı, bacaklar ve gövde */
const APART: [number, number, number][] = [
  [J.shL, J.haL, 0.2], [J.shR, J.haR, 0.2], [J.hipL, J.ftL, 0.34], [J.hipR, J.ftR, 0.34], [J.ftL, J.ftR, 0.15], [J.knL, J.knR, 0.15], [J.haL, J.haR, 0.13],
  [J.neck, J.knL, 0.36], [J.neck, J.knR, 0.36], [J.head, J.haL, 0.16], [J.head, J.haR, 0.16],
];

/** Kasların o anki çabası */
export interface Drive {
  goal: Joints;
  /** Kas gücü 0..1 */
  tone: number;
  /** Ayaklar yere basıyor: gövde dünyaya göre tutulur. Havadayken kaslar ağırlık merkezini oynatamaz. */
  planted: boolean;
}

/** Ağırlığı olan eklemler, boyu değişmeyen kemikler ve gücü sınırlı kaslar */
export class Ragdoll {
  readonly x = joints();
  readonly v = joints();
  private readonly p = joints();
  private readonly a = joints();
  /** Bu adımda gövdenin (kalça, omuz, boyun) yere çarpma hızı */
  impact = 0;

  /** Hareketi doğrudan izletir: ayak yerdeyken ve itişte */
  track(goal: Joints, dt: number): void {
    // Kol düzleşip kırılırken dirsek bir anda yer değiştiremez: omuz-bilek ekseni çevresinde hızı sınırlı döner
    for (const [sh, el, ha] of [[J.shL, J.elL, J.haL], [J.shR, J.elR, J.haR]] as const) {
      const a = at(goal, sh);
      const d = unit(sub(at(goal, ha), a));
      const want = sub(at(goal, el), a);
      const k = dot(want, d);
      const h = add(want, d, -k);
      const old = sub(at(this.x, el), at(this.x, sh));
      const was = add(old, d, -dot(old, d));
      if (len(h) < 1e-4 || len(was) < 1e-4) continue;
      const n = unit(mix(unit(was), unit(h), Math.min(1, 12 * dt)));
      const m = unit(add(n, d, -dot(n, d)));
      put(goal, el, add(add(a, d, k), m, len(h)));
    }
    for (let i = 0; i < goal.length; i++) {
      this.v[i] = (goal[i]! - this.x[i]!) / dt;
      this.x[i] = goal[i]!;
    }
  }

  /** Ağırlık merkezine verilen hızı kazandırır. */
  launch(v: Vec3): void {
    const c = massCenter(this.v);
    for (let i = 0; i < JOINTS; i++) {
      this.v[i * 3]! += v.x - c.x;
      this.v[i * 3 + 1]! += v.y - c.y;
      this.v[i * 3 + 2]! += v.z - c.z;
    }
  }

  /** i ile j arasındaki kemiğe s oranında itme verir, N·s */
  push(i: number, j: number, s: number, impulse: Vec3): void {
    for (const [k, w] of [[i, 1 - s], [j, s]] as const) {
      if (w <= 0) continue;
      const m = Math.min(1, 9 / Math.max(1e-9, (len(impulse) * w) / MASS[k]!)) * (w / MASS[k]!);
      this.v[k * 3]! += impulse.x * m;
      this.v[k * 3 + 1]! += impulse.y * m;
      this.v[k * 3 + 2]! += impulse.z * m;
    }
  }

  step(dt: number, d: Drive): void {
    const { x, v, p, a } = this;
    const kp = 1100 * d.tone;
    const kd = 52 * Math.sqrt(d.tone);
    const limit = 40 + 260 * d.tone;
    // Havada hedef duruş ağırlık merkezine göre okunur; net kuvvet doğmaz, uçuşu yalnızca yer çekimi yönetir
    const shift = d.planted ? v3() : sub(massCenter(x), massCenter(d.goal));
    const drift = d.planted ? v3() : massCenter(v);
    const s = [shift.x, shift.y, shift.z];
    const w = [drift.x, drift.y, drift.z];
    const sum = [0, 0, 0];
    for (let i = 0; i < JOINTS; i++) {
      let n = 0;
      for (let k = 0; k < 3; k++) {
        const o = i * 3 + k;
        a[o] = kp * (d.goal[o]! + s[k]! - x[o]!) - kd * (v[o]! - w[k]!);
        n += a[o]! ** 2;
      }
      n = Math.sqrt(n);
      const c = n > limit ? limit / n : 1;
      for (let k = 0; k < 3; k++) sum[k]! += ((a[i * 3 + k]! *= c) * MASS[i]!) / TOTAL;
    }
    for (let o = 0; o < x.length; o++) {
      if (!d.planted) a[o]! -= sum[o % 3]!;
      if (o % 3 === 1 && !d.planted) a[o]! -= GRAVITY;
      v[o]! += a[o]! * dt;
      p[o] = x[o]! + v[o]! * dt;
    }
    for (let n = 0; n < 5; n++) {
      for (const [i, j, l, k] of BONES) this.pull(i, j, l, k, false);
      for (const [i, j, l] of APART) this.pull(i, j, l, 0.6, true);
      this.ground();
    }
    this.impact = 0;
    for (const i of [J.hips, J.neck, J.shL, J.shR, J.hipL, J.hipR]) if (p[i * 3 + 1]! <= RADIUS[i]! + 1e-6) this.impact = Math.max(this.impact, -v[i * 3 + 1]!);
    for (let o = 0; o < x.length; o++) {
      v[o] = (p[o]! - x[o]!) / dt;
      x[o] = p[o]!;
    }
  }

  private pull(i: number, j: number, l: number, k: number, atLeast: boolean): void {
    const { p } = this;
    const a = i * 3;
    const b = j * 3;
    const dx = p[b]! - p[a]!;
    const dy = p[b + 1]! - p[a + 1]!;
    const dz = p[b + 2]! - p[a + 2]!;
    const n = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (n < 1e-6 || (atLeast && n >= l)) return;
    const wa = 1 / MASS[i]!;
    const wb = 1 / MASS[j]!;
    const c = (k * (n - l)) / (n * (wa + wb));
    p[a]! += dx * c * wa;
    p[a + 1]! += dy * c * wa;
    p[a + 2]! += dz * c * wa;
    p[b]! -= dx * c * wb;
    p[b + 1]! -= dy * c * wb;
    p[b + 2]! -= dz * c * wb;
  }

  /** Çim ve direkler */
  private ground(): void {
    const { p, x } = this;
    for (let i = 0; i < JOINTS; i++) {
      const o = i * 3;
      const r = RADIUS[i]!;
      const deep = r - p[o + 1]!;
      if (deep > 0) {
        p[o + 1] = r;
        const tx = p[o]! - x[o]!;
        const tz = p[o + 2]! - x[o + 2]!;
        const n = Math.hypot(tx, tz);
        const k = n > 0 ? Math.min(1, (GRASS * deep) / n) : 0;
        p[o]! -= tx * k;
        p[o + 2]! -= tz * k;
      }
      if (p[o + 1]! > BAR_Y) continue;
      const side = p[o]! > 0 ? 1 : -1;
      const dx = p[o]! - side * POST_X;
      const dz = p[o + 2]! + POST_R;
      const n = Math.hypot(dx, dz);
      if (n < POST_R + r && n > 1e-6) {
        p[o] = side * POST_X + (dx / n) * (POST_R + r);
        p[o + 2] = -POST_R + (dz / n) * (POST_R + r);
      }
    }
  }
}

/** Topun çarpabileceği gövde parçası: iki eklem arasındaki kapsül */
export interface Part {
  i: number;
  j: number;
  a: Vec3;
  b: Vec3;
  /** Parçanın iki ucunun hızı */
  va: Vec3;
  vb: Vec3;
  r: number;
  /** Topa direnen etkin kütle, kg */
  mass: number;
  e: number;
  mu: number;
  hand: boolean;
}

export const palmOf = (x: Joints, side: 'L' | 'R'): Vec3 => {
  const w = at(x, J[`ha${side}`]);
  return add(w, unit(sub(w, at(x, J[`el${side}`]))), PALM);
};

const LIMBS: [number, number, number, number][] = [
  [J.hips, J.neck, 0.17, 40], [J.shL, J.shR, 0.12, 30], [J.head, J.head, 0.12, 6], [J.shL, J.elL, 0.06, 5], [J.shR, J.elR, 0.06, 5], [J.elL, J.haL, 0.05, 3], [J.elR, J.haR, 0.05, 3],
  [J.hipL, J.knL, 0.09, 12], [J.hipR, J.knR, 0.09, 12], [J.knL, J.ftL, 0.065, 7], [J.knR, J.ftR, 0.065, 7],
];

/** firm: bileklerin sertliği 0..1 */
export function partsOf(b: Ragdoll, firm: number): Part[] {
  const out: Part[] = [];
  for (const s of ['L', 'R'] as const) {
    const i = J[`ha${s}`];
    const p = palmOf(b.x, s);
    out.push({ i, j: i, a: p, b: p, va: at(b.v, i), vb: at(b.v, i), r: 0.115, mass: 1.1 + 2.4 * firm, e: 0.25, mu: 0.6, hand: true });
  }
  for (const [i, j, r, mass] of LIMBS) out.push({ i, j, a: at(b.x, i), b: at(b.x, j), va: at(b.v, i), vb: at(b.v, j), r, mass, e: 0.32, mu: 0.4, hand: false });
  return out;
}
