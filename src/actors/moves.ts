import { Quaternion, Vector3 } from 'three';
import { clamp, lerp, smooth } from '../physics/vec';
import { Rig } from './rig';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const X = V(1, 0, 0);
const Y = V(0, 1, 0);
const Z = V(0, 0, 1);
const q = new Quaternion();
const SIDES = ['L', 'R'] as const;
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
export const strideOf = (speed: number): number => lerp(STRIDE.walk, STRIDE.run, pace(speed));

/** Ayak tabanını verilen yüksekliğe oturtur. */
function plant(rig: Rig, height = 0): void {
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

/** Yürüyen ya da koşan gövde. Yer: başlangıç, yön: +z. d: alınan yol, m. */
export function gait(rig: Rig, d: number, speed: number): void {
  for (const b of rig.local) b.identity();
  rig.root.set(0, 0, 0);
  const k = pace(speed);
  const p = d / strideOf(speed);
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
    rig.limb('leg', s, V(g * 0.2, 0.09, -0.26), V(g * 0.35, -0.5, 1));
    rig.setWorld(Rig.id('foot' + s), q.setFromAxisAngle(X, 1.25).clone());
    rig.fk(Rig.id('foot' + s));
  }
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

/** Gövdeyi model uzayında yerine taşır. */
export function put(rig: Rig, x: number, z: number, yaw: number): void {
  q.setFromAxisAngle(Y, yaw);
  rig.root.applyQuaternion(q);
  rig.root.x += x;
  rig.root.z += z;
  rig.local[0]!.premultiply(q);
  rig.fk();
}

/** Durduğu yerden kalkıp D metre ötede duran koşu: s saniyede alınan yol ve hız */
export function travel(D: number, top: number, s: number): { d: number; v: number } {
  if (s <= 0 || D <= 0) return { d: 0, v: 0 };
  const A = 6.5;
  const B = 5.5;
  const v = Math.min(top, Math.sqrt((2 * D * A * B) / (A + B)));
  const ta = v / A;
  const tb = v / B;
  const cruise = (D - (v * (ta + tb)) / 2) / v;
  if (s < ta) return { d: (A * s * s) / 2, v: A * s };
  if (s < ta + cruise) return { d: (v * ta) / 2 + v * (s - ta), v };
  const e = ta + cruise + tb - s;
  return e > 0 ? { d: D - (B * e * e) / 2, v: B * e } : { d: D, v: 0 };
}

export type Party = 'kayma' | 'ucak' | 'sicrama';
export const PARTIES: Party[] = ['kayma', 'sicrama', 'ucak'];
const TOP = 6;
/** Koşunun bitip asıl hareketin başladığı an ve havada kalma süresi, s */
const ACT = { kayma: 1.05, ucak: 1.75, sicrama: 1.1 };
const AIR = 0.62;
const SLIDE = 1.15;

/** Golcünün sevinci: s saniyede koştuğu yol ve hızı */
export function partyRun(kind: Party, s: number): { d: number; v: number } {
  const act = ACT[kind];
  const free = (t: number) => (t < TOP / 7 ? { d: 3.5 * t * t, v: 7 * t } : { d: (TOP * TOP) / 14 + TOP * (t - TOP / 7), v: TOP });
  if (s <= 0) return { d: 0, v: 0 };
  if (s <= act) return free(s);
  const a = free(act);
  const stop = kind === 'kayma' ? SLIDE : kind === 'ucak' ? 0.7 : AIR + 0.2;
  const u = Math.min(s - act, stop);
  return { d: a.d + a.v * u - (a.v * u * u) / (2 * stop), v: a.v * (1 - u / stop) };
}

/** Golcünün s anındaki duruşu; yer: başlangıç, yön: +z. Dönen değer ek dönüş (rad). */
export function partyPose(rig: Rig, temp: Rig, kind: Party, s: number): number {
  const { d, v } = partyRun(kind, s);
  const u = s - ACT[kind];
  const wave = Math.sin(s * 9);
  if (kind === 'kayma' && u > 0) {
    // Dizlerinin üstüne iner, geriye yaslanıp kollarını açar, sonra yumruklarını sıkıp öne kapanır
    const roar = smooth(SLIDE - 0.1, SLIDE + 0.25, u);
    gait(rig, partyRun(kind, ACT.kayma).d, v);
    kneel(temp, smooth(0.05, 0.3, u) - 1.5 * roar);
    rig.blend(temp, smooth(0, 0.2, u));
    rig.fk();
    const w = smooth(0, 0.22, u);
    for (const h of SIDES) reach(rig, h, lerp(0.44, 0.24, roar), lerp(0.26 + 0.03 * wave, 0.02, roar), lerp(-0.02, 0.3, roar), [0.3, -1, -0.4], w);
    return 0;
  }
  if (kind === 'sicrama' && u > 0) {
    // Dönerek sıçrar, bacaklarını açıp yere basar ve kollarını iki yana savurur
    const a = clamp(u / AIR, 0, 1);
    const land = u - AIR;
    const squash = land > 0 ? smooth(0, 0.09, land) * (1 - 0.65 * smooth(0.12, 0.4, land)) : 0;
    stand(temp, smooth(0.5, 1, a), a < 1 ? 0.35 * Math.sin(Math.PI * a) : 0.62 * squash, 4.9 * AIR * AIR * a * (1 - a));
    gait(rig, d, v);
    rig.blend(temp, smooth(0, 0.14, u));
    rig.fk();
    const down = smooth(-0.1, 0.07, land);
    for (const h of SIDES) {
      const up = h === 'R' ? 0.5 : 0.1;
      reach(rig, h, lerp(0.1, 0.42, down), lerp(up, -0.32 + 0.02 * wave, down), lerp(0.14, -0.16, down), [1, -0.3, -0.5], smooth(0, 0.14, u));
    }
    return Math.PI * 2 * smooth(0.02, 0.98, a);
  }
  gait(rig, d, v);
  if (u > 0) {
    stand(temp, 0.5, 0.08 + 0.05 * wave);
    rig.blend(temp, smooth(0.3, 0.75, u));
    rig.fk();
  }
  if (kind === 'ucak') {
    // Kollar kanat olur, gövde sağa sola yatar
    const w = smooth(0.15, 0.45, s);
    const roll = Math.sin(s * 4.6) * 0.3 * w * (1 - smooth(0.2, 0.6, u));
    rig.turn('spine', Z, roll);
    for (const h of SIDES) reach(rig, h, 0.52, 0.03 + 0.25 * smooth(0.3, 0.7, u), -0.05, [0, -0.6, -1], w);
  } else {
    // Koşarken bir yumruğunu havada sallar
    reach(rig, 'R', 0.14, 0.42 + 0.07 * wave, 0.12, [1, -0.2, -0.4], smooth(0.1, 0.35, s));
  }
  return 0;
}

export type Mood = 'kollar' | 'alkis' | 'bas' | 'bel' | 'kucak';

/** Eldeki duruşun üstüne kol hareketi: sevinç, alkış, elleri başında, elleri belinde, kucaklama */
export function arms(rig: Rig, mood: Mood, clock: number, w: number): void {
  if (w <= 0) return;
  const beat = Math.sin(clock * 10);
  if (mood === 'bas' || mood === 'bel') rig.turn('neck', X, 0.3 * w);
  for (const s of SIDES) {
    if (mood === 'kollar') reach(rig, s, 0.17, 0.48 + 0.04 * beat, 0.08, [1, 0, -0.4], w);
    else if (mood === 'alkis') reach(rig, s, -0.17 + 0.09 * (1 + beat), 0.05, 0.4, [0.8, -1, 0], w);
    else if (mood === 'bas') reach(rig, s, -0.1, 0.27, 0.1, [1, 0.35, 0.1], w);
    else if (mood === 'bel') reach(rig, s, -0.02, -0.42, 0.06, [1, 0, -0.6], w);
    else reach(rig, s, 0.02, 0.1, 0.46, [1, -0.5, 0], w);
  }
}
