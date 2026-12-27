import { Quaternion, Vector3 } from 'three';
import { clamp, lerp, smooth } from '../physics/vec';
import { Rig } from './rig';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const X = V(1, 0, 0);
const Y = V(0, 1, 0);
const Z = V(0, 0, 1);
const q = new Quaternion();
export const SIDES = ['L', 'R'] as const;
type Side = (typeof SIDES)[number];
const sign = (s: Side): number => (s === 'L' ? 1 : -1);

/** Adım döngüsü: ayağın yere basışından başlayarak kalça, diz ve bilek açıları, derece. İnsan yürüyüşü ve koşusunun ölçülmüş eğrilerinden. */
type Curve = [phase: number, angle: number][];
const RUN: Record<'hip' | 'knee' | 'ankle', Curve> = {
  hip: [[0, 38], [0.1, 32], [0.2, 16], [0.3, -2], [0.38, -12], [0.46, -8], [0.56, 14], [0.66, 38], [0.76, 54], [0.86, 55], [0.94, 45]],
  knee: [[0, 16], [0.08, 34], [0.16, 42], [0.26, 30], [0.36, 14], [0.42, 24], [0.52, 62], [0.62, 98], [0.7, 106], [0.8, 82], [0.9, 38], [0.96, 18]],
  ankle: [[0, 6], [0.1, 18], [0.2, 25], [0.3, 6], [0.38, -24], [0.46, -20], [0.58, -2], [0.75, 4], [0.9, 8]],
};
const WALK: typeof RUN = {
  hip: [[0, 26], [0.15, 18], [0.3, 4], [0.5, -10], [0.6, -5], [0.72, 14], [0.85, 27]],
  knee: [[0, 4], [0.14, 16], [0.3, 7], [0.42, 4], [0.52, 12], [0.62, 38], [0.72, 58], [0.84, 32], [0.94, 6]],
  ankle: [[0, 0], [0.08, -5], [0.3, 6], [0.46, 10], [0.6, -16], [0.72, -3], [0.88, 2]],
};
/** Bir tam döngüde alınan yol, m: ayak yerde kaymasın diye açılara göre ölçüldü */
const STRIDE = { walk: 1.15, run: 2.7 };

/** Döngüsel eğriyi yumuşak (Catmull-Rom) okur. */
function read(c: Curve, p: number): number {
  const n = c.length;
  p -= Math.floor(p);
  let i = n - 1;
  while (i > 0 && c[i]![0] > p) i--;
  const a = c[i]!;
  const b = c[(i + 1) % n]!;
  const before = c[(i + n - 1) % n]![1];
  const after = c[(i + 2) % n]![1];
  const k = (p - a[0]) / (b[0] + (i === n - 1 ? 1 : 0) - a[0]);
  const m1 = (b[1] - before) / 2;
  const m2 = (after - a[1]) / 2;
  const k2 = k * k;
  const k3 = k2 * k;
  return a[1] * (2 * k3 - 3 * k2 + 1) + m1 * (k3 - 2 * k2 + k) + b[1] * (3 * k2 - 2 * k3) + m2 * (k3 - k2);
}

/** 0 yürüyüş, 1 koşu */
export const pace = (speed: number): number => smooth(1.2, 3.2, speed);
const strideOf = (speed: number): number => lerp(STRIDE.walk, STRIDE.run, pace(speed));

/** Yavaşken adım kısalır: 0'dan v hızına çıkarken atılan fazladan adım, birim ivmeyle */
const EXTRA = [0];
const DV = 0.05;
for (let v = DV / 2; v < 3.3; v += DV) EXTRA.push(EXTRA[EXTRA.length - 1]! + (1 / strideOf(v) - 1 / STRIDE.run) * v * DV);
const extra = (v: number): number => {
  const k = clamp(v / DV, 0, EXTRA.length - 1.001);
  return lerp(EXTRA[Math.floor(k)]!, EXTRA[Math.floor(k) + 1]!, k % 1);
};
/** d metrede atılan adım döngüsü: peak hızına up ivmesiyle çıkan, down ivmesiyle duran koşuda, hız v iken */
export const strides = (d: number, v: number, peak: number, up: number, down: number, slowing: boolean): number =>
  d / STRIDE.run + (slowing ? extra(peak) / up + (extra(peak) - extra(v)) / down : extra(v) / up);

/** Ayak tabanını verilen yüksekliğe oturtur. */
export function plant(rig: Rig, height = 0): void {
  rig.fk();
  let low = Infinity;
  for (const s of SIDES) low = Math.min(low, rig.pos[Rig.id('foot' + s)]!.y - 0.085, rig.pos[Rig.id('toe' + s)]!.y - 0.043);
  rig.root.y += height - low;
}

/** Bir bacağın yerel açıları, derece */
function leg(rig: Rig, s: Side, hip: number, knee: number, ankle: number, out = 0): void {
  const r = Math.PI / 180;
  rig.local[Rig.id('upperLeg' + s)]!.setFromAxisAngle(X, -hip * r).premultiply(q.setFromAxisAngle(Z, sign(s) * out * r));
  rig.local[Rig.id('lowerLeg' + s)]!.setFromAxisAngle(X, knee * r);
  rig.local[Rig.id('foot' + s)]!.setFromAxisAngle(X, -ankle * r);
}

/** Yürüyen ya da koşan gövde. Yer: başlangıç, yön: +z. p: adım döngüsü. */
export function gait(rig: Rig, p: number, speed: number): void {
  for (const b of rig.local) b.identity();
  rig.root.set(0, 0, 0);
  const k = pace(speed);
  const mix = (n: 'hip' | 'knee' | 'ankle', o: number) => lerp(read(WALK[n], p + o), read(RUN[n], p + o), k);
  leg(rig, 'L', mix('hip', 0), mix('knee', 0), mix('ankle', 0));
  leg(rig, 'R', mix('hip', 0.5), mix('knee', 0.5), mix('ankle', 0.5));
  // Kalça ilerleyen bacakla döner, omuzlar tersine; gövde hızla öne yatar
  const twist = Math.cos((p + 0.12) * Math.PI * 2);
  rig.local[0]!.setFromAxisAngle(Y, -0.13 * twist * (0.5 + 0.5 * k)).premultiply(q.setFromAxisAngle(X, 0.03 + 0.09 * k));
  rig.local[Rig.id('spine')]!.setFromAxisAngle(Y, 0.13 * twist).premultiply(q.setFromAxisAngle(X, 0.05 * k));
  rig.local[Rig.id('chest')]!.setFromAxisAngle(Y, 0.16 * twist * (0.4 + 0.6 * k));
  // İki ayak da havadayken gövde yükselir
  const half = (p * 2) % 1;
  const air = Math.sin(Math.PI * clamp((half - 0.74) / 0.26, 0, 1));
  plant(rig, 0.045 * air * k);
  rig.fk();
  for (const s of SIDES) {
    const swing = -Math.cos((p + (s === 'L' ? 0.1 : 0.6)) * Math.PI * 2);
    swingArm(rig, s, lerp(0.1 + swing * 0.3, 0.05 + swing * 0.75, k), lerp(0.35, 1.55, k));
  }
}

/** Kolu öne/arkaya sallar. a: üst kol açısı (+ öne), bend: dirsek bükümü, radyan */
function swingArm(rig: Rig, s: Side, a: number, bend: number): void {
  const chest = rig.world[Rig.id('upperChest')]!;
  const sh = rig.pos[Rig.id('upperArm' + s)]!;
  const out = sign(s) * 0.17;
  const up = V(out, -Math.cos(a), Math.sin(a)).normalize().multiplyScalar(0.27);
  const fore = V(-out * 0.6 * bend, -Math.cos(a + bend), Math.sin(a + bend)).normalize().multiplyScalar(0.26);
  const hand = up.clone().add(fore);
  rig.limb('arm', s, hand.clone().applyQuaternion(chest).add(sh), up.addScaledVector(hand, -0.5).applyQuaternion(chest));
}

/** Eli, göğse göre verilen yere götürür (omuz hizasından ölçülür: dışa, yukarı, öne). */
export function reach(rig: Rig, s: Side, out: number, up: number, front: number, pole: [number, number, number], w = 1): void {
  if (w <= 0) return;
  const chest = rig.world[Rig.id('upperChest')]!;
  const sh = rig.pos[Rig.id('upperArm' + s)]!;
  const g = sign(s);
  rig.limb('arm', s, V(g * out, up, front).applyQuaternion(chest).add(sh), V(g * pole[0], pole[1], pole[2]).applyQuaternion(chest), w);
}

/** Dizlerinin üstünde kayar; gövde geriye yaslı. */
export function kneel(rig: Rig, back: number): void {
  for (const b of rig.local) b.identity();
  rig.root.set(0, 0.5, 0);
  rig.local[0]!.setFromAxisAngle(X, -0.25 * back);
  rig.local[Rig.id('spine')]!.setFromAxisAngle(X, -0.15 * back);
  rig.local[Rig.id('chest')]!.setFromAxisAngle(X, -0.2 * back);
  rig.fk();
  for (const s of SIDES) {
    const g = sign(s);
    rig.leg(s, V(g * 0.17, 0.13, -0.26), V(g * 0.2, -0.5, 1), 2.55, 0);
  }
}

/** Dizlerinin üstüne iner (k: 0 ayakta, 1 dizler yerde). up: kalkan dizler, back: ayakların geriye uzaklığı */
export function knees(rig: Rig, k: number, up: [number, number] = [0, 0], back = -0.26 * k): void {
  rig.fk();
  SIDES.forEach((s, i) => {
    const g = sign(s);
    rig.leg(s, V(g * 0.17, lerp(rig.sole, 0.13, k) + 0.07 * Math.sin(Math.PI * k) + up[i]!, back), V(g * 0.2, 0.1 - 0.6 * k, 1), 2.55 * k, 0);
  });
}

/** Ayakta duruş. wide: bacak açıklığı, low: çömelme, 0..1 */
export function stand(rig: Rig, wide: number, low: number, lift = 0): void {
  for (const b of rig.local) b.identity();
  rig.root.set(0, 0, 0);
  for (const s of SIDES) leg(rig, s, 8 + 42 * low, 12 + 78 * low, 4 + 34 * low, 4 + 14 * wide);
  rig.local[Rig.id('spine')]!.setFromAxisAngle(X, 0.25 * low);
  plant(rig, lift);
  rig.fk();
}

/** Ayakta duranın tabanlarını yere bastırır. */
export function settle(rig: Rig): void {
  rig.fk();
  const at = SIDES.map((s) => rig.pos[Rig.id('foot' + s)]!.clone());
  const low = Math.min(at[0]!.y, at[1]!.y);
  const hips = V(0, 0, 1).applyQuaternion(rig.world[0]!);
  const face = Math.atan2(hips.x, hips.z);
  rig.root.y += rig.sole - low;
  const yaw = SIDES.map((s) => {
    const f = V(0, 0, 1).applyQuaternion(rig.world[Rig.id('foot' + s)]!);
    const a = Math.atan2(f.x, f.z) - face;
    return face + clamp(Math.atan2(Math.sin(a), Math.cos(a)), -0.5, 0.5);
  });
  rig.fk();
  SIDES.forEach((s, i) => rig.leg(s, at[i]!.setY(rig.sole + (at[i]!.y - low) * 0.5), V(Math.sin(yaw[i]!), 0.05, Math.cos(yaw[i]!)), 0, 0));
}

/** Karışımda ayak çimin altına indiyse gövdeyi kaldırır. */
export function lift(rig: Rig): void {
  let low = 0.03;
  for (const p of rig.pos) low = Math.min(low, p.y);
  if (low === 0.03) return;
  rig.root.y += 0.03 - low;
  rig.fk();
}

/** Gövdeyi model uzayında yerine taşır. */
export function put(rig: Rig, x: number, z: number, yaw: number): void {
  q.setFromAxisAngle(Y, yaw);
  rig.root.applyQuaternion(q);
  rig.root.x += x;
  rig.root.z += z;
  rig.local[0]!.premultiply(q);
  rig.fk();
}

/** Durduğu yerden kalkıp D metre ötede duran koşu: s saniyede alınan yol, hız ve adım */
export function travel(D: number, top: number, s: number): { d: number; v: number; p: number } {
  if (s <= 0 || D <= 0) return { d: 0, v: 0, p: 0 };
  const A = 6.5;
  const B = 5.5;
  const v = Math.min(top, Math.sqrt((2 * D * A * B) / (A + B)));
  const ta = v / A;
  const tb = v / B;
  const cruise = (D - (v * (ta + tb)) / 2) / v;
  const at = (d: number, now: number, slowing = false) => ({ d, v: now, p: strides(d, now, v, A, B, slowing) });
  if (s < ta) return at((A * s * s) / 2, A * s);
  if (s < ta + cruise) return at((v * ta) / 2 + v * (s - ta), v);
  const e = ta + cruise + tb - s;
  return e > 0 ? at(D - (B * e * e) / 2, B * e, true) : at(D, 0, true);
}

export type Mood = 'kollar' | 'alkis' | 'bas' | 'bel' | 'kanat';

/** Eldeki duruşun üstüne kol hareketi: sevinç, alkış, elleri başında, elleri belinde, uçak */
export function arms(rig: Rig, mood: Mood, clock: number, w: number): void {
  if (w <= 0) return;
  const beat = Math.sin(clock * 10);
  if (mood === 'bas' || mood === 'bel') rig.turn('neck', X, 0.3 * w);
  for (const s of SIDES) {
    if (mood === 'kollar') reach(rig, s, 0.17, 0.48 + 0.04 * beat, 0.08, [1, 0, -0.4], w);
    else if (mood === 'alkis') reach(rig, s, -0.15 + 0.08 * (1 + beat), 0.02, 0.31, [1, -0.9, 0], w);
    else if (mood === 'bas') reach(rig, s, -0.1, 0.27, 0.1, [1, 0.35, 0.1], w);
    else if (mood === 'bel') reach(rig, s, -0.02, -0.42, 0.06, [1, 0, -0.6], w);
    else reach(rig, s, 0.5, 0.06 * sign(s) * Math.sin(clock * 5), -0.04, [0, -0.6, -1], w);
  }
}

/** Kemiği üst kemiğine göre döndürür; ileri kinematik hesaplanmaz */
export const turn = (rig: Rig, bone: string, axis: Vector3, a: number): Quaternion => rig.local[Rig.id(bone)]!.premultiply(q.setFromAxisAngle(axis, a));

/** Gövdenin duruşu serbestçe verildikten sonra ayakları yerdeki yerlerine bağlar. up: her ayağın yerden yüksekliği */
export function feet(rig: Rig, wide: number, front: [number, number] = [0, 0], up: [number, number] = [0, 0]): void {
  rig.fk();
  SIDES.forEach((s, i) => {
    const g = s === 'L' ? 1 : -1;
    // Kalkan ayağın ucu hafifçe yere bakar
    rig.leg(s, V(g * wide, rig.sole + up[i]!, front[i]!), V(g * 0.25, 0.1, 1), up[i]! * 1.5);
  });
}

/** Ayak ucunu yerinden oynatmadan topuğu kaldırır; at: düz basan bileğin yeri, heel: topuğun açısı, rad */
export function tiptoe(rig: Rig, s: 'L' | 'R', at: Vector3, pole: Vector3, heel: number, up = 0): void {
  const toe = rig.offset[Rig.id('toe' + s)]!;
  at.y += up + toe.y - (toe.y * Math.cos(heel) - toe.z * Math.sin(heel));
  at.z += toe.z * (1 - Math.cos(heel)) - toe.y * Math.sin(heel);
  rig.leg(s, at, pole, heel + 2 * up);
}

export function reset(rig: Rig, x: number, y: number, z: number): void {
  for (const b of rig.local) b.identity();
  rig.root.set(x, y, z);
}

/** a ile b arasında yükselip inen tek tepe */
export const bump = (a: number, b: number, d: number): number => Math.sin(Math.PI * clamp((d - a) / (b - a), 0, 1));
