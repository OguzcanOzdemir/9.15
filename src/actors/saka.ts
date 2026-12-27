import { Vector3 } from 'three';
import { clamp, lerp, smooth } from '../physics/vec';
import { hooray, KEEPER, LEGENDS, type Legend, type Scene } from './efsane';
import { bump, feet, gait, knees, put, reach, reset, SIDES, turn } from './moves';
import type { Beat, PartyCam } from './party';
import { Rig } from './rig';

/** Gündelik hayattan sevinçler. Saniyeler (d) efsane.ts'teki gibi sahnenin başından sayılır, eşyaları saka-esya.ts'tedir */
export type Joke =
  | 'dayi' | 'cay' | 'ozur' | 'kargo' | 'kasiyer' | 'uyku' | 'tavuk' | 'emekle' | 'damat'
  | 'metre' | 'gozluk' | 'dedektif' | 'trafik' | 'garson' | 'temizlik' | 'ogretmen' | 'foto' | 'kapici' | 'atm'
  | 'ankara' | 'cayci' | 'konvoy' | 'pazar' | 'abi' | 'taki' | 'doner' | 'minibus' | 'okey'
  | 'kapaklan' | 'caydi' | 'forma' | 'selfie' | 'intikam' | 'yanlis' | 'kramp' | 'yalniz' | 'ayakkabi' | 'erken';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const X = V(1, 0, 0);
const Y = V(0, 1, 0);
const Z = V(0, 0, 1);
const TAU = Math.PI * 2;
type Side = 'L' | 'R';
type P3 = [number, number, number];
type Pose = Scene['pose'];

const { sin, cos, abs, max, min, PI } = Math;
/** a ile b arasında 1; kenarları yumuşak */
const on = (a: number, b: number, d: number, soft = 0.2): number => smooth(a, a + soft, d) * (1 - smooth(b - soft, b, d));
const pulse = (times: readonly number[], d: number, before = 0.16, after = 0.16): number => min(1, times.reduce((n, t) => n + bump(t - before, t + after, d), 0));

interface Body { x?: number; z?: number; low?: number; lean?: number; roll?: number; twist?: number; nod?: number; tilt?: number; look?: number; wide?: number; gap?: [number, number]; up?: [number, number]; hop?: number }
/** Ayakta gövde. low: çömelme m, lean: öne eğilme, twist: gövdenin dönmesi, nod/tilt/look: başın eğilmesi, yana yatması, dönmesi, hop: iki ayağın yerden yüksekliği */
function body(rig: Rig, o: Body = {}): void {
  const { x = 0, z = 0, low = 0, lean = 0, roll = 0, twist = 0, nod = 0, tilt = 0, look = 0, wide = 0.18, gap = [0.03, -0.03], up = [0, 0], hop = 0 } = o;
  reset(rig, x, 0.9 - low + hop, z - 0.62 * low - 0.06 * max(0, lean));
  turn(rig, 'hips', X, 0.4 * lean);
  turn(rig, 'hips', Z, 0.4 * roll);
  turn(rig, 'spine', X, 0.35 * lean);
  turn(rig, 'spine', Z, 0.6 * roll);
  turn(rig, 'chest', X, 0.25 * lean);
  turn(rig, 'chest', Y, twist);
  turn(rig, 'neck', X, nod - 0.3 * lean);
  turn(rig, 'neck', Z, tilt);
  turn(rig, 'neck', Y, look);
  feet(rig, wide, gap, [up[0] + hop, up[1] + hop]);
}
const hand = (rig: Rig, s: Side, out: number, up: number, front: number, w = 1, pole: P3 = [1, -0.6, -0.3]) => reach(rig, s, out, up, front, pole, w);
const both = (f: (s: Side, g: number, i: number) => void) => SIDES.forEach((s, i) => f(s, i ? -1 : 1, i));
const waist = (rig: Rig, s: Side, w = 1) => hand(rig, s, 0.1, -0.42, 0.06, w, [1, 0.1, -0.7]);
const hang = (rig: Rig, s: Side, w = 1) => hand(rig, s, 0.1, -0.47, 0.06, w, [0.4, -0.2, -1]);
const onHead = (rig: Rig, w = 1) => both((s) => hand(rig, s, -0.1, 0.27, 0.1, w, [1, 0.35, 0.1]));
const clap = (rig: Rig, d: number, w = 1) => both((s) => hand(rig, s, -0.15 + 0.07 * (1 + sin(d * 15)), 0.03, 0.32, w, [1, -0.8, 0]));
const face = (rig: Rig, yaw: number, x = 0, z = 0) => put(rig, x, z, yaw);
/** Yürüyen gövde: dist gidilen yol, v hızı */
function walk(rig: Rig, dist: number, v: number, lean = 0, nod = 0): void {
  gait(rig, dist / lerp(1.15, 2.7, smooth(1.2, 3.2, v)), v);
  turn(rig, 'spine', X, 0.6 * lean);
  turn(rig, 'chest', X, 0.4 * lean);
  turn(rig, 'neck', X, nod - 0.6 * lean);
  rig.fk();
}
/** Yere oturur (k: 0 ayakta, 1 oturur); back: geriye yatması, 1.45'te sırtüstüdür. Ayakları yerinden oynamaz */
function sit(rig: Rig, k: number, back = 0): void {
  reset(rig, 0, lerp(0.9, 0.16, k), -0.6 * k);
  turn(rig, 'hips', X, -back + 0.5 * bump(0, 1, k));
  turn(rig, 'spine', X, 0.25 * k * (1 - smooth(0, 0.6, back)));
  rig.fk();
  both((s, g) => {
    const at = V(g * 0.18, rig.sole + 0.03 * k, 0.17 * k);
    const pole = V(g * 0.2, lerp(0.1, 1, k), 1 - 0.8 * k);
    rig.leg(s, at, pole);
    const shin = rig.pos[Rig.id('lowerLeg' + s)]!.clone().sub(rig.pos[Rig.id('foot' + s)]!);
    // Diz öndeyse topuk kalkar, bacak uzanınca ayak ucu yukarı bakar
    rig.leg(s, at, pole, max(Math.atan2(shin.z, shin.y) - 0.6, -0.75 * k));
  });
}
/** Taburede oturur */
function chair(rig: Rig, k: number, lean = 0): void {
  reset(rig, 0, lerp(0.9, 0.52, k), -0.22 * k);
  turn(rig, 'hips', X, 0.1 * k + 0.2 * lean);
  turn(rig, 'spine', X, 0.12 * k + 0.5 * lean);
  rig.fk();
  both((s, g) => rig.leg(s, V(g * 0.17, rig.sole, 0.24 * k), V(g * 0.15, 0.4 * k + 0.1, 1)));
}
/** Yüzükoyun yatar; önce dizlerinin üstündedir. k: 0 diz üstü, 1 yerde */
function prone(rig: Rig, k: number, up = 0): void {
  reset(rig, 0, lerp(0.49, 0.17, k), lerp(-0.06, 0.55, k));
  turn(rig, 'hips', X, lerp(-0.1, 1.52, k));
  turn(rig, 'spine', X, -0.25 * up);
  turn(rig, 'chest', X, -0.25 * up);
  turn(rig, 'neck', X, -0.5 * up);
  knees(rig, 1);
  both((s) => {
    for (const [bone, a] of [['upperLeg', 0], ['lowerLeg', 0.12], ['foot', 0.8]] as const) rig.local[Rig.id(bone + s)]!.slerp(Rig.turnX(a), bone === 'foot' ? smooth(0, 0.4, k) : k);
  });
  rig.fk();
}
/** Bitişte kollar havaya */
const fin = (rig: Rig, d: number, who: number, at = 3.5): void => hooray(rig, d, who, smooth(at, at + 0.3, d));

/** Çevrede izleyip gülenler: kimi karnını tutar, kimi gösterir, kimi alkışlar */
function crowd(rig: Rig, d: number, who: number, at = 3.5): void {
  const t = d + who * 0.37;
  const ha = max(0, sin(t * 2.1)) * (1 - smooth(at, at + 0.2, d));
  body(rig, { x: 0.02 * sin(t * 3), low: 0.01 + 0.03 * ha, lean: 0.45 * ha + 0.03 * ha * sin(t * 22), nod: -0.1 * ha });
  if (who % 3 === 1) both((s) => hand(rig, s, -0.14, -0.27, 0.17, 1, [1, -0.5, -0.4]));
  else if (who % 3 === 2) {
    waist(rig, 'L');
    hand(rig, 'R', 0.02, 0.02 + 0.03 * sin(t * 6), 0.46);
  } else clap(rig, t);
  hooray(rig, d, who, smooth(at, at + 0.3, d));
}

const every = (from: number, to: number, gap: number, beat: Beat): [number, Beat][] => Array.from({ length: Math.floor((to - from) / gap + 1e-6) + 1 }, (_, i) => [from + i * gap, beat]);
const CLAPS = every(3.4, 3.8, 0.23, 'alkis');
const cam = (o: Partial<PartyCam> = {}): PartyCam => ({ a: 0.15, far: 5.7, y: 1.1, orbit: 0, wide: true, aside: 0.5, ...o });
const AROUND = [[1.25, 0.6], [-1.2, 0.6], [0.6, 1.35], [-0.55, 1.35]] as const;
/** Golcünün solunda bir konuk varken */
const ASIDE = [[-1.05, 0.55], [-0.4, 1.2], [0.6, 1.3], [1.6, 1.35]] as const;
const GUEST = { who: 'kaleci', side: 1.3, front: 0.12 } as const;
const scene = (pose: Pose, beats: [number, Beat][], o: Partial<Scene> = {}): Scene => ({
  look: 0.35, cam: cam(o.guest ? { mid: 0.55 } : {}), spots: o.guest ? ASIDE : AROUND, watch: (d) => (d < 3.5 ? 1.2 : 0), ...o, pose, beats: o.quiet ? beats : [...beats, ...CLAPS],
});

// Tespihli ağır yürüyüşler
const stroll = (d: number, from: number) => from * (1 - smooth(-0.6, 2.6, d));

// Tavuğun turu: golcünün arkasındaki halkada iki tur
const LAP = { r: 0.95, from: 0, to: 3 };
const lap = (d: number) => {
  const k = clamp((d - LAP.from) / (LAP.to - LAP.from), 0, 1);
  const a = 2 * TAU * (k < 0.15 ? (k * k) / 0.3 : k > 0.85 ? 0.85 - 0.075 + (k - 0.85) - (k - 0.85) ** 2 / 0.3 : k - 0.075) / 0.85;
  return { a, x: LAP.r * sin(a), z: LAP.r * (cos(a) - 1), yaw: a + PI / 2 };
};

// Düğün konvoyu: arabalar bir halkada art arda döner
const ROAD = { rx: 1.75, rz: 1.15, gap: 0.92 };
const road = (d: number, who: number) => {
  const a = 4.6 * smooth(-0.9, 4.2, d) + 1.9 - who * ROAD.gap;
  const at = V(ROAD.rx * cos(a), 0, -ROAD.rz + ROAD.rz * sin(a));
  const way = V(-ROAD.rx * sin(a), 0, ROAD.rz * cos(a));
  return { at, yaw: Math.atan2(way.x, way.z), dist: a * 1.45 };
};
const ROAD_SPOTS = [[1.4, 1.5], [0.4, 2.4], [-0.9, 2.3], [-1.7, 1.2]] as const;

/** Çaycının bardağı bıraktığı anlar; ATM'nin tuşları; tekrar okutulan toplar */
export const SERVE = [0.75, 1.5, 2.25];
export const PINS = [0.55, 0.85, 1.15, 1.45];
export const SCANS = [0.6, 1.35, 2.1];
export const FLASHES = [0.9, 1.75, 2.6];
export const PINNED = [0.7, 1.25, 1.8, 2.35];
export const TILES = [0.6, 1.05, 1.5, 1.95];
export const SLAM = 2.6;
/** Kargo kutusunun kapandığı, imzalandığı, teslim edildiği an */
export const PARCEL = { shut: 0.75, sign: 1.1, give: 2.1 };
export const SLIP = 1.75;
export const PUNCH = 0.65;
export const WHACK = 1.2;
export const KICKOFF = 1.5;
export const POPOFF = 2.85;
/** Kalenin yakın direği, kale önü sahnelerinde golcünün duracağı yere göre */
export const POST = { x: -1.42, z: -1.1 };
const NEAR_POST = { x: -3.66 - POST.x, z: -POST.z };

export const JOKES: Record<Joke, Scene> = {
  // Belini tutarak ağır ağır gelir, tespihini çeker, sonunda "oh" diye doğrulur
  dayi: scene((rig, d, who) => {
    if (who) return crowd(rig, d, who);
    const z = stroll(d, -1.15);
    const ache = on(2.5, 3.5, d, 0.3);
    if (d < 2.6) walk(rig, z, 0.55, 0.85, 0.1);
    else body(rig, { lean: 0.6 - 0.95 * ache, low: 0.02, nod: -0.2 * ache });
    hand(rig, 'L', -0.04, -0.4, -0.13, 1, [1, 0, -0.6]);
    hand(rig, 'R', 0.1, -0.2 + 0.02 * sin(d * 9), 0.3);
    hand(rig, 'R', -0.04, -0.4, -0.13, ache, [1, 0, -0.6]);
    hand(rig, 'R', 0.12, 0.42 + 0.03 * sin(d * 10), 0.12, smooth(3.55, 3.85, d));
    put(rig, 0, z, 0);
  }, every(0, 2.4, 0.4, 'kasik'), { cam: cam({ a: 0.35 }) }),

  cay: scene((rig, d, who) => {
    if (who) return crowd(rig, d, who);
    const k = smooth(0, 0.35, d);
    const sip = pulse([1.35, 2.55], d, 0.4, 0.4);
    chair(rig, k, 0.05 - 0.2 * sip);
    turn(rig, 'neck', X, -0.18 * sip), rig.fk();
    hand(rig, 'L', -0.05, -0.36, 0.3, 1, [1, -0.2, -0.5]);
    hand(rig, 'R', lerp(0.02, -0.12, sip), lerp(-0.22, 0.12, sip), lerp(0.36, 0.2, sip), k);
    // Bardağı kameraya kaldırır
    hand(rig, 'R', 0.05, 0.12, 0.45, smooth(3.4, 3.7, d));
    face(rig, 0.25);
  }, [[0.1, 'tek'], [0.6, 'cink'], [1, 'cink'], [1.9, 'cink'], [3.2, 'cink']]),

  ozur: scene((rig, d, who) => {
    if (who === KEEPER) {
      const wag = on(0.3, 1.6, d);
      body(rig, { low: 0.01, twist: 0.1 * sin(d * 3), nod: 0.1, look: 0.35 * sin(d * 7) * on(1.4, 2.4, d) });
      waist(rig, 'L');
      waist(rig, 'R');
      hand(rig, 'R', -0.05 + 0.07 * sin(d * 13), 0.14, 0.4, wag);
      both((s) => hand(rig, s, 0.02, 0.05, 0.4, on(2.7, 4.6, d)));
      return face(rig, -1.95);
    }
    if (who) return crowd(rig, d, who);
    const bow = pulse([1.15, 1.75], d, 0.28, 0.28);
    const hug = on(2.7, 4.6, d);
    body(rig, { low: 0.03 * bow, lean: 0.95 * bow, tilt: 0.12 * (1 - bow) });
    // Avuçlar havada "ben yapmadım", sonra eller göğüste
    both((s) => hand(rig, s, 0.24, 0.14 + 0.02 * sin(d * 8), 0.26, 1, [1, -1, 0]));
    both((s, g) => hand(rig, s, -0.16 + 0.01 * g, -0.1, 0.18, smooth(0.8, 1, d), [1, -0.7, 0]));
    both((s) => hand(rig, s, 0.02, 0.05, 0.42, hug));
    face(rig, 1.35, 0.42 * hug, 0);
  }, [[0.1, 'tek'], [1.15, 'dum'], [1.75, 'dum'], [2.8, 'vur']], { guest: GUEST, look: 0.1 }),

  kargo: scene((rig, d, who) => {
    const given = smooth(PARCEL.give, PARCEL.give + 0.3, d);
    if (who === KEEPER) {
      const write = on(PARCEL.sign, 1.95, d);
      body(rig, { lean: 0.15 * write + 0.12 * given, nod: 0.25 * write + 0.2 * given });
      both((s) => hang(rig, s));
      hand(rig, 'L', -0.04, -0.12, 0.33, write);
      hand(rig, 'R', -0.1 + 0.04 * sin(d * 24), -0.06 + 0.015 * sin(d * 31), 0.34, write);
      both((s) => hand(rig, s, 0.02, -0.2, 0.36, given));
      return face(rig, lerp(-1.75, -0.5, smooth(2.6, 3, d)));
    }
    if (who) return crowd(rig, d, who);
    const sign = on(PARCEL.sign - 0.15, 2, d);
    body(rig, { lean: 0.12 + 0.12 * bump(PARCEL.give - 0.2, PARCEL.give + 0.4, d) });
    // Kutuyu tutar, imza levhasını uzatır, kutuyu verir, kasketine dokunur
    both((s) => hand(rig, s, 0.03, -0.18, lerp(0.34, 0.48, bump(PARCEL.give - 0.25, PARCEL.give + 0.3, d))));
    hand(rig, 'R', 0.02, -0.02, 0.48, sign);
    both((s) => waist(rig, s, given));
    hand(rig, 'R', -0.02, 0.28, 0.14, smooth(2.6, 2.8, d), [1, 0.2, 0]);
    face(rig, lerp(1.25, 0.15, smooth(2.5, 2.8, d)));
  }, [[0.35, 'dum'], [PARCEL.shut, 'tek'], ...every(1.2, 1.8, 0.15, 'kasik'), [PARCEL.give + 0.1, 'vur']], { guest: { ...GUEST, side: 1.15 }, look: 0.1 }),

  kasiyer: scene((rig, d, who) => {
    if (who) return crowd(rig, d, who);
    const k = SCANS.reduce((n, t) => n + smooth(t - 0.32, t + 0.22, d), 0);
    const x = 0.32 - 0.64 * (k % 1 || (k > 0 ? 1 : 0));
    body(rig, { lean: 0.22, twist: 0.5 * x, nod: 0.12, x: 0.12 * x });
    hand(rig, 'L', x > 0 ? 0.1 : -0.12, -0.24, 0.42);
    hand(rig, 'R', x > 0 ? -0.12 : 0.1, -0.24, 0.42);
    // Fişi koparıp uzatır
    hand(rig, 'R', 0.05, 0.02 + 0.3 * bump(2.7, 2.95, d), 0.46, on(2.65, 3.6, d));
    fin(rig, d, 0);
  }, [...SCANS.map((t): [number, Beat] => [t, 'bip']), [2.8, 'cink'], [2.95, 'tek']], { look: 0.15 }),

  // Yastığını koyar, uzanır, horlar; sonunda sıçrayıp uyanır
  uyku: scene((rig, d, who) => {
    if (who === 1) {
      const hush = 1 - smooth(3.4, 3.6, d);
      body(rig, { low: 0.05 * hush, lean: 0.2 * hush });
      hang(rig, 'L');
      hand(rig, 'R', -0.15, 0.1, 0.19, hush, [1, -0.8, 0]);
      return hooray(rig, d, who, 1 - hush);
    }
    if (who) return crowd(rig, d, who);
    const down = smooth(-0.1, 0.45, d);
    const lie = smooth(0.4, 0.85, d) * (1 - smooth(3.3, 3.55, d));
    const snore = sin((d - 1) * TAU / 1.1);
    sit(rig, down, 1.42 * lie);
    turn(rig, 'chest', X, -0.05 * lie * snore), rig.fk();
    both((s, g) => hand(rig, s, -0.17, -0.3 + 0.03 * snore, 0.13 + 0.02 * g, lie, [1, 0.2, 0]));
    both((s) => hand(rig, s, 0.16, 0.42, 0.06, on(0.05, 0.6, d)));
    fin(rig, d, 0, 3.4);
    face(rig, 1.15);
  }, [[0.5, 'dum'], ...every(1, 3.2, 1.1, 'horul'), [3.35, 'vur']], { spots: [[1.5, 0.75], [-1.75, 0.75], [0.5, 1.6], [-0.7, 1.7]], look: 0, cam: cam({ y: 1.35, mid: -0.3 }), watch: (d) => (d < 3.4 ? 0.4 : 0) }),

  tavuk: scene((rig, d, who) => {
    if (who) return crowd(rig, d, who);
    const { a, x, z, yaw } = lap(d);
    const run = on(-0.2, 3.15, d, 0.35);
    const lay = on(3, 3.7, d, 0.2);
    const v = 4 * run;
    if (d < 3.1) walk(rig, a * LAP.r, v, 0.25);
    else body(rig, { low: 0.3 * lay, lean: 0.5 * lay, wide: 0.2 });
    turn(rig, 'neck', X, -0.25 + 0.35 * sin(d * 19) * run), rig.fk();
    const flap = sin(d * 24);
    both((s) => hand(rig, s, 0.05, -0.16 + 0.05 * flap, 0.08, 1, [1, 0.3 + 0.9 * flap, -0.3]));
    fin(rig, d, 0, 3.75);
    const turned = smooth(-0.15, 0.2, d) * (1 - smooth(2.85, 3.15, d));
    put(rig, x, z - 0.25 * smooth(3.4, 3.7, d), Math.atan2(sin(yaw), cos(yaw)) * turned);
  }, [...every(0.2, 2.7, 0.36, 'gidak'), [3.35, 'vur'], [3.4, 'gidak']], { spots: [[1.75, 0.5], [-1.75, 0.5], [0.8, 2.6], [-0.8, 2.6]], look: 0, cam: cam({ far: 6.2, y: 1.3 }), watch: () => 1 }),

  // Emekleyerek korner bayrağına gider, tutunup ayağa kalkar
  emekle: scene((rig, d, who) => {
    if (who) return crowd(rig, d, who);
    const down = smooth(-0.2, 0.2, d) * (1 - smooth(2.3, 2.75, d));
    const x = 0.78 * smooth(0.1, 2.3, d);
    const p = sin(x * 17);
    if (down < 0.02) body(rig, { nod: -0.1 });
    else {
      reset(rig, 0.03 * p, lerp(0.9, 0.5, down), -0.25 * down);
      turn(rig, 'hips', X, 1.2 * down);
      turn(rig, 'hips', Z, 0.08 * p);
      turn(rig, 'spine', X, 0.12 * down);
      turn(rig, 'neck', X, -0.85 * down);
      knees(rig, down, [0.05 * max(0, p) * down, 0.05 * max(0, -p) * down], -0.42 - 0.13 * down);
    }
    both((s, g) => rig.limb('arm', s, V(g * 0.2, 0.07 + 0.09 * max(0, -g * p), 0.42 + 0.1 * g * p), V(g, 0.2, -0.6), down));
    hand(rig, 'L', 0.02, 0.12, 0.42, on(2.4, 4.6, d));
    hand(rig, 'R', 0.2, 0.44 + 0.05 * sin(d * 12), 0.08, smooth(3, 3.3, d));
    hand(rig, 'R', 0.12, -0.4, 0.1, 1 - down - smooth(3, 3.3, d));
    face(rig, lerp(1.2, 0.75, smooth(2.4, 2.9, d)), x, 0);
  }, [...every(0.2, 2.2, 0.36, 'tek'), [2.7, 'vur']], { cam: cam({ mid: 0.5, y: 0.95 }), watch: (d) => (d < 2.6 ? 0.4 : 1.4), look: 0.1, spots: [[2.1, 0.7], [-1.1, 0.7], [1.1, 1.4], [-0.1, 1.4]] }),

  damat: scene((rig, d, who) => {
    if (who === 1) {
      // Kolonyayı sıkan
      const spray = pulse([0.9, 1.5, 2.1], d, 0.1, 0.2);
      body(rig, { lean: 0.12 });
      waist(rig, 'L');
      hand(rig, 'R', 0.02, 0.12 + 0.03 * spray, 0.44);
      hooray(rig, d, who, smooth(3.5, 3.8, d));
      return face(rig, -1.5 * (1 - smooth(3.4, 3.7, d)));
    }
    if (who === 2) {
      // Omuz ovan
      const rub = sin(d * 13);
      body(rig, { lean: 0.08, low: 0.01 * abs(rub) });
      both((s, g) => hand(rig, s, -0.02, 0.03 + 0.03 * g * rub, 0.36, 1, [1, -0.5, 0]));
      return hooray(rig, d, who, smooth(3.5, 3.8, d));
    }
    if (who) return crowd(rig, d, who);
    const comb = sin(d * 8);
    const wink = smooth(2.7, 2.95, d);
    body(rig, { tilt: 0.14 * comb * (1 - wink) + 0.16 * wink, look: 0.25 * (1 - wink) + 0.08 * comb });
    hand(rig, 'L', 0.2, 0.0, 0.36);
    hand(rig, 'R', -0.06, 0.29 + 0.02 * comb, 0.02 - 0.07 * comb, 1, [1, 0.3, 0]);
    // Yakasını düzeltip parmağıyla kamerayı gösterir
    hand(rig, 'R', -0.02, 0.08, 0.5, wink);
    fin(rig, d, 0, 3.6);
  }, [...every(0.3, 2.4, 0.39, 'firca'), [0.9, 'ates'], [1.5, 'ates'], [2.1, 'ates'], [2.8, 'vur']], { spots: [[0.95, -0.05], [0, 0.62], [-1.15, 0.6], [1.35, 1.1]], look: 0.4, cam: cam({ far: 5.1, y: 1.3 }) }),

  // Metrenin ucunu direkte arkadaşı tutar, golcü çeke çeke ölçer
  metre: scene((rig, d, who) => {
    if (who === 1) {
      body(rig, { low: 0.12, lean: 0.4 });
      hang(rig, 'L');
      hand(rig, 'R', 0.05, -0.16, 0.38);
      hooray(rig, d, who, smooth(3.5, 3.8, d));
      return face(rig, -2.2);
    }
    if (who === KEEPER) {
      body(rig, { low: 0.02, look: 0.3 * sin(d * 5) });
      onHead(rig);
      return face(rig, -0.6);
    }
    if (who) return crowd(rig, d, who);
    const x = 1.35 * smooth(0, 1.8, d);
    const read = on(1.9, 2.9, d);
    if (d < 1.85) walk(rig, x, 1, 0.15);
    else body(rig, { low: 0.16 * read, lean: 0.55 * read });
    both((s) => hang(rig, s));
    hand(rig, 'R', -0.06, -0.16, 0.3);
    hand(rig, 'L', -0.12, -0.1, 0.32, read);
    hand(rig, 'L', 0.05, 0.12, 0.42, smooth(2.9, 3.1, d));
    fin(rig, d, 0, 3.6);
    face(rig, lerp(1.35, 0.1, smooth(1.8, 2.1, d)), x - 0.55, -0.35);
  }, [...every(0.1, 1.7, 0.16, 'kasik'), [1.85, 'tek'], [2.9, 'vur']], { at: NEAR_POST, guest: { who: 'kaleci', side: 2, front: -0.5 }, spots: [[-1.05, 0.62], [-1.75, -0.15], [-1.8, 0.75], [-2.5, 0.35]], look: 0.1, cam: cam({ a: 0.02, far: 6, mid: 0.2, y: 1.25 }) }),

  gozluk: scene((rig, d, who) => {
    const worn = smooth(1.45, 1.65, d);
    if (who === KEEPER) {
      const read = on(1.8, 3.4, d);
      body(rig, { lean: 0.35 * read * abs(sin(d * 3)), nod: 0.12 * sin(d * 8) * read });
      both((s) => hang(rig, s));
      hand(rig, 'R', 0, -0.05, 0.42, on(0.9, 1.4, d));
      both((s) => hand(rig, s, -0.09, 0.17, 0.19, on(1.3, 1.85, d), [1, -0.3, 0]));
      hand(rig, 'R', 0.02, 0.1, 0.4, smooth(3.3, 3.5, d));
      return face(rig, lerp(-1.6, -0.25, worn));
    }
    if (who) return crowd(rig, d, who);
    const point = on(1.8, 3.4, d);
    body(rig, { lean: 0.12 * on(0.5, 1.4, d), twist: 0.25 * point });
    waist(rig, 'L');
    waist(rig, 'R');
    hand(rig, 'R', 0.02, 0.02, 0.48, on(0.35, 1.4, d));
    hand(rig, 'L', 0.18, 0.12 - 0.12 * smooth(2.2, 2.9, d) + 0.02 * sin(d * 12), 0.4, point);
    fin(rig, d, 0);
    face(rig, lerp(1.3, 0.55, smooth(1.5, 1.8, d)));
  }, [[0.4, 'tek'], [1.5, 'vur'], [2, 'bip'], [2.4, 'bip'], [2.8, 'bip']], { guest: GUEST, look: 0.1 }),

  // Büyüteçle iz sürer; takım aynı adımlarla peşindedir
  dedektif: scene((rig, d, who) => {
    const e = d - 0.12 * who;
    const x = 0.55 * smooth(-0.3, 2.4, e);
    const sneak = 1 - smooth(2.7, 3, e);
    const step = sin(e * 6.5);
    body(rig, { low: 0.13 * sneak, lean: 0.62 * sneak, look: 0.45 * sin(e * 2.6) * sneak, up: [0.12 * max(0, step) * sneak, 0.12 * max(0, -step) * sneak], gap: [0.1 * sneak, -0.08 * sneak] });
    if (who) {
      hand(rig, 'R', -0.07, 0.2, 0.2, sneak, [1, 0.1, 0]);
      hand(rig, 'L', 0.12, -0.2, 0.3, sneak);
    } else {
      hand(rig, 'R', 0.02 + 0.08 * sin(e * 3), -0.14, 0.46, sneak);
      hand(rig, 'L', -0.04, -0.4, -0.13, sneak, [1, 0, -0.6]);
      // "Bulamadım": iki yana açılan eller
      both((s) => hand(rig, s, 0.3, -0.12, 0.26, smooth(2.75, 3, e), [1, -0.8, -0.3]));
    }
    fin(rig, d, who, 3.55);
    put(rig, x, 0, 0.75 * sneak);
  }, [...every(0.1, 2.5, 0.48, 'tek'), [2.8, 'vur']], { spots: [[-0.72, 0.15], [-1.35, 0.5], [-0.35, 0.95], [-1, 1.25]], look: 0, cam: cam({ mid: 0.1 }), watch: (d) => (d < 2.8 ? 0.3 : 0) }),

  // Düdüğü çalar, kaleciye santranın yolunu gösterir
  trafik: scene((rig, d, who) => {
    if (who === KEEPER) {
      const x = 2.9 * smooth(0.3, 3, d);
      walk(rig, x, d < 0.3 || d > 3 ? 0 : 1.3, 0.3, 0.35);
      both((s) => hang(rig, s));
      return face(rig, 1.45 * smooth(0.4, 0.8, d), x, 0);
    }
    if (who) return crowd(rig, d, who);
    const wave = 0.5 + 0.5 * sin(d * 7.5);
    const go = smooth(0.7, 0.95, d);
    body(rig, { twist: 0.3 * go, wide: 0.15 });
    waist(rig, 'L');
    hand(rig, 'R', 0.02, 0.06, 0.46, 1 - go);
    hand(rig, 'L', 0.46, 0.08, 0.12, go, [0.5, -1, 0]);
    hand(rig, 'R', lerp(0.3, -0.24, wave), 0.02 + 0.12 * wave, lerp(0.3, 0.34, wave), go);
    fin(rig, d, 0, 3.7);
  }, [[0, 'duduk'], [0.35, 'duduk'], [1.4, 'duduk'], [2.4, 'duduk']], { guest: { who: 'kaleci', side: -1.35, front: -0.75 }, spots: [[-1.1, 0.25], [2.3, 1.6], [0.7, 1.75], [-0.4, 1.7]], cam: cam({ far: 6, mid: 0.25 }) }),

  garson: scene((rig, d, who) => {
    if (who === KEEPER) {
      const no = on(2, 3.6, d);
      body(rig, { lean: 0.25 * on(1.4, 2.2, d), look: 0.5 * sin(d * 9) * no });
      both((s) => waist(rig, s));
      hand(rig, 'R', -0.12, 0.17, 0.17, no, [1, -0.3, 0]);
      return face(rig, -1.4);
    }
    if (who) return crowd(rig, d, who);
    const x = -0.75 * (1 - smooth(-0.4, 1, d));
    const bow = on(1.1, 1.75, d, 0.25);
    if (d < 0.95) walk(rig, x, 1.1);
    else body(rig, { lean: 0.6 * bow, nod: 0.1 * bow });
    hand(rig, 'L', -0.04, -0.38, -0.13, 1, [1, 0, -0.6]);
    hand(rig, 'R', 0.27, 0.12 - 0.1 * smooth(1.2, 1.7, d), lerp(0.24, 0.42, smooth(1.2, 1.7, d)), 1, [1, -1, 0]);
    // Kapağı kaldırıp gösterir
    hand(rig, 'L', 0.12, 0.28, 0.32, on(1.8, 3.6, d));
    face(rig, lerp(1.4, 0.7, smooth(1.8, 2.2, d)), x, 0);
  }, [[0.2, 'cink'], [0.7, 'cink'], [1.9, 'vur'], [2.05, 'cink']], { guest: { ...GUEST, side: 1.35 }, look: 0.15 }),

  temizlik: scene((rig, d, who) => {
    if (who === KEEPER) {
      // Süpürge gelince ayaklarını kaldırır
      const s = sin(d * 5.2);
      body(rig, { up: [0.22 * max(0, s), 0.22 * max(0, -s)], roll: 0.1 * s, x: 0.06 * -s, nod: 0.3 });
      both((k) => hand(rig, k, 0.4, 0.02, 0.1, 1, [0.5, -0.8, -0.4]));
      return face(rig, -0.8);
    }
    if (who) return crowd(rig, d, who);
    const work = 1 - smooth(2.7, 2.95, d);
    const sw = sin(d * 5.2);
    body(rig, { lean: 0.4 * work, twist: 0.35 * sw * work, low: 0.04 * work, x: 0.1 * sw * work, gap: [0.08, -0.08] });
    hand(rig, 'R', -0.02 - 0.08 * sw * work, -0.02, 0.32);
    hand(rig, 'L', -0.02 + 0.08 * sw * work, -0.3, 0.4);
    // Alnını siler
    hand(rig, 'L', -0.1, 0.22, 0.15, smooth(2.8, 3, d), [1, 0.1, 0]);
    face(rig, 0.45 * work);
  }, every(0.1, 2.6, 0.6, 'firca'), { at: { x: 1.1, z: 1.9 }, guest: { who: 'kaleci', side: 1.35, front: -0.35 }, spots: [[-1.2, 0.1], [-1.9, -0.5], [2.3, -0.2], [-0.4, 0.9]], look: 0.1, cam: cam({ a: 0.02, mid: 0.4 }), watch: () => 0.6 }),

  // Golün çizimini tahtada anlatır; kaleci en önde ders dinler
  ogretmen: scene((rig, d, who) => {
    if (who === KEEPER) {
      sit(rig, 1);
      turn(rig, 'neck', X, 0.1 + 0.15 * sin(d * 5)), rig.fk();
      hand(rig, 'L', -0.02, -0.22, 0.3);
      hand(rig, 'R', -0.06 + 0.05 * sin(d * 22), -0.2, 0.32);
      hand(rig, 'R', 0.05, 0.46, 0.1, on(2.3, 3.3, d));
      return face(rig, 2.75);
    }
    if (who) {
      const up = on(1.2 + 0.2 * who, 3.4, d);
      body(rig, { hop: 0.05 * up * max(0, sin(d * 11 + who)) });
      waist(rig, 'L');
      hand(rig, 'R', 0.04, 0.5, 0.08, up, [1, -0.2, -0.2]);
      hand(rig, 'R', 0.1, -0.42, 0.06, 1 - up, [1, 0.1, -0.7]);
      return fin(rig, d, who);
    }
    const t = smooth(0.2, 2.2, d);
    body(rig, { twist: 0.35, lean: 0.05 });
    waist(rig, 'R');
    hand(rig, 'L', 0.16 + 0.12 * t, 0.02 + 0.24 * sin(t * PI * 0.8), 0.34);
    fin(rig, d, 0);
    face(rig, 0.35 * (1 - smooth(3.3, 3.6, d)));
  }, [...every(0.3, 2.1, 0.22, 'kasik'), [2.4, 'vur']], { guest: { who: 'kaleci', side: 1.25, front: 1 }, spots: [[2.3, 0.1], [-0.95, 0.35], [-0.5, 1.1], [2.5, 0.9]], look: 0.2, cam: cam({ mid: 0.7, y: 1.35, far: 6 }) }),

  foto: scene((rig, d, who) => {
    if (who === KEEPER) {
      const hide = on(2.3, 3.6, d);
      body(rig, { low: 0.28, lean: 0.5, nod: 0.3 });
      onHead(rig);
      both((s) => hand(rig, s, -0.14, 0.12, 0.2, hide, [1, -0.5, 0]));
      return face(rig, -0.7);
    }
    if (who) return crowd(rig, d, who);
    const t = sin(d * 3.7);
    const work = 1 - smooth(3, 3.25, d);
    body(rig, { low: (0.1 + 0.09 * t) * work, lean: 0.2 * work, roll: 0.16 * t * work, x: 0.12 * t * work, gap: [0.1, -0.1] });
    both((s) => hand(rig, s, -0.09, 0.13, 0.25, 1, [1, -0.6, 0]));
    hand(rig, 'L', 0.05, 0.1, 0.42, 1 - work);
    face(rig, 1.2 * work + 0.1);
  }, FLASHES.map((t) => [t, 'klik']), { guest: GUEST, look: 0 }),

  // Kale direğine kapı takar, kapatıp kilitler; kaleci içeriden vurur
  kapici: scene((rig, d, who) => {
    if (who === KEEPER) {
      const knock = abs(sin(d * 9)) * smooth(1.2, 1.5, d);
      body(rig, { lean: 0.15 });
      both((s, g) => hand(rig, s, 0.02, 0.16 + 0.03 * g, 0.36 + 0.1 * knock));
      return face(rig, 0.25);
    }
    if (who) return crowd(rig, d, who);
    const shut = smooth(0.1, 0.8, d);
    const lock = on(1, 2.2, d);
    const back = 1 - smooth(2.2, 2.55, d);
    body(rig, { lean: 0.25 * lock, low: 0.03 * lock });
    waist(rig, 'L');
    hand(rig, 'R', 0.02, -0.02, 0.46, 1 - shut);
    hand(rig, 'R', -0.02, -0.17, 0.4, shut * back);
    // Anahtarı kameraya sallar
    hand(rig, 'R', 0.1 + 0.05 * sin(d * 16), 0.2, 0.36, 1 - back);
    face(rig, 2.5 * back, -0.38, -0.55);
  }, [[0.75, 'dum'], [1.25, 'klik'], [1.6, 'klik'], [1.95, 'klik'], [2.15, 'vur'], [2.7, 'cink'], [3, 'cink']], { at: NEAR_POST, guest: { who: 'kaleci', side: -0.85, front: -1.75 }, spots: [[1.05, 0], [1.75, -0.6], [-1.7, -0.5], [2.3, 0.3]], look: 0.25, cam: cam({ a: 0.02, y: 1.25, mid: -0.25 }), watch: () => 1.2 }),

  atm: scene((rig, d, who) => {
    if (who === KEEPER) {
      const beep = pulse(PINS, d, 0.03, 0.12);
      const pay = on(1.75, 3.3, d);
      body(rig, { low: 0.02 * beep, nod: 0.1 * beep, wide: 0.1, gap: [0, 0], lean: 0.05 * pay * sin(d * 30) });
      both((s) => hand(rig, s, 0.06, -0.24, 0.3, 1, [0.6, -0.2, -1]));
      return face(rig, -0.35);
    }
    if (who) return crowd(rig, d, who);
    const press = pulse(PINS, d, 0.1, 0.1);
    const rich = smooth(2.2, 2.5, d);
    body(rig, { lean: 0.2 * (1 - rich) });
    waist(rig, 'L');
    hand(rig, 'R', -0.02, 0.02 - 0.04 * press, 0.36 + 0.1 * press);
    both((s, g) => hand(rig, s, -0.08, 0.02, 0.34 + 0.08 * g * sin(d * 18), rich));
    face(rig, lerp(1.2, 0.35, rich));
  }, [...PINS.map((t): [number, Beat] => [t, 'bip']), ...every(1.8, 3.2, 0.14, 'kasik'), [1.7, 'motor']], { guest: { who: 'kaleci', side: 1, front: 0 }, look: 0.15 }),

  // Ankara havası: kaşıklar omuz üstünde, bir sağa bir sola, sonunda kendi çevresinde dönüş
  ankara: scene((rig, d, who) => {
    const e = d - [0, 0.03, 0.02, 0.05, 0.04][who]!;
    const b = e / 0.36;
    const sw = sin(b * PI);
    const dip = 0.09 * on(1.35, 2.25, e) + 0.012;
    const spin = smooth(2.45, 3.15, e);
    const end = smooth(3.2, 3.4, e);
    const live = 1 - end;
    body(rig, { x: 0.07 * sw * live, low: (dip + 0.05 * abs(cos(b * PI))) * live, roll: 0.1 * sw * live, twist: 0.3 * sw * live, up: [0.12 * max(0, -sw) * live, 0.12 * max(0, sw) * live], gap: [0.03 + 0.12 * end, -0.03], lean: 0.12 * live - 0.12 * end });
    const click = sin(b * TAU);
    both((s, g) => {
      const high = 0.5 + 0.5 * g * sw;
      hand(rig, s, 0.2 + 0.03 * click, lerp(0.06, 0.34, high), 0.24, 1, [1, -0.5, -0.2]);
      hand(rig, s, 0.4, 0.3, 0.12, end, [0.8, -0.6, -0.3]);
    });
    put(rig, 0, 0, TAU * spin * (who % 2 ? -1 : 1));
  }, [...every(0, 3.1, 0.36, 'dum'), ...every(0.09, 3.1, 0.18, 'kasik'), [3.3, 'vur']], { spots: [[-1.05, 0.5], [1.05, 0.5], [-0.55, 1.35], [0.55, 1.35]], look: 0.5, watch: () => 0, cam: cam({ far: 6 }) }),

  cayci: scene((rig, d, who) => {
    if (who > 0 && who < 4) {
      const t = SERVE[who - 1]!;
      const have = smooth(t - 0.05, t + 0.15, d);
      const sip = have * bump(t + 0.35, t + 1.15, d);
      body(rig, { nod: -0.2 * sip });
      waist(rig, 'L');
      hand(rig, 'R', 0.04, -0.12, 0.38, smooth(t - 0.4, t - 0.1, d));
      hand(rig, 'R', -0.12, 0.12, 0.2, sip);
      hand(rig, 'R', 0.08, 0.26, 0.36, smooth(3.4, 3.7, d));
      return face(rig, [0, -0.9, 0.9, -0.2][who]! * (1 - smooth(3.3, 3.6, d)));
    }
    if (who) return crowd(rig, d, who);
    // Sırayla sola, sağa ve arkadaki arkadaşına döner
    const yaw = 1.25 * on(0.25, 1.1, d, 0.3) - 1.25 * on(1, 1.9, d, 0.3) + 2.4 * on(1.75, 2.8, d, 0.35);
    const give = pulse(SERVE, d, 0.25, 0.25);
    body(rig, { lean: 0.16 * give, low: 0.02 * abs(sin(d * 7)), up: [0.06 * max(0, sin(d * 9)) * (1 - give), 0.06 * max(0, -sin(d * 9)) * (1 - give)] });
    hand(rig, 'L', -0.03, -0.38, -0.13, 1, [1, 0, -0.6]);
    hand(rig, 'R', 0.05, 0.06, 0.34 + 0.12 * give);
    face(rig, yaw);
  }, SERVE.flatMap((t): [number, Beat][] => [[t, 'cink'], [t + 0.75, 'cink']]), { spots: [[1.05, 0], [-1.05, 0], [0.55, 0.95], [-0.6, 1.4]], look: 0.15 }),

  konvoy: scene((rig, d, who) => {
    const { at, yaw, dist } = road(d, who);
    const v = 2.1 * on(-0.8, 4.1, d, 0.6);
    const steer = sin(d * 4 + who);
    walk(rig, dist, v, 0.1);
    both((s, g) => hand(rig, s, 0.02, -0.12 + 0.07 * g * steer, 0.36));
    // Kornaya basar
    hand(rig, 'R', -0.16, -0.12, 0.4, pulse([0.5 + 0.17 * who, 1.7 + 0.13 * who, 2.8 + 0.1 * who], d, 0.12, 0.3));
    const [side, back] = who ? ROAD_SPOTS[who - 1]! : [0, 0];
    put(rig, at.x - side, at.z + back, yaw);
  }, [[0.3, 'korna'], [0.55, 'korna'], [0.8, 'korna'], [1.6, 'korna'], [1.85, 'korna'], [2.1, 'korna'], [2.9, 'korna'], [3.15, 'korna'], ...every(0, 3.4, 0.5, 'motor')], { spots: ROAD_SPOTS, look: 0.1, watch: () => 0, cam: cam({ far: 6.6, y: 1.6, back: 0.9 }) }),

  pazar: scene((rig, d, who) => {
    if (who) return crowd(rig, d, who);
    const come = sin(d * 8.5);
    const yell = on(0, 1.5, d) + on(2.3, 3.6, d);
    const toss = on(1.45, 2.35, d);
    body(rig, { lean: 0.12 + 0.05 * sin(d * 6), roll: 0.08 * sin(d * 4), low: 0.02 * abs(come) });
    hand(rig, 'L', -0.13, 0.13, 0.2, yell, [1, -0.6, 0]);
    hand(rig, 'R', 0.2 + 0.04 * come, 0.14 + 0.16 * come, 0.34 - 0.1 * come, yell);
    both((s) => hand(rig, s, 0.02, -0.14 + 0.06 * abs(sin(d * 5)), 0.38, toss));
    fin(rig, d, 0, 3.6);
  }, [...every(0, 1.2, 0.3, 'alkis'), [1.6, 'dum'], [2.2, 'dum'], ...every(2.4, 3.3, 0.3, 'alkis')], { look: 0.4 }),

  // Omuzlar geride, tespih parmakta; arkadaşları aynı edayla peşinde
  abi: scene((rig, d, who) => {
    const e = d - 0.06 * who;
    const z = stroll(e, -1.5);
    if (e < 2.6) walk(rig, z, 0.85, -0.12, -0.05);
    else body(rig, { lean: -0.1, nod: -0.1 - 0.12 * bump(2.8, 3.2, e), wide: 0.2 });
    turn(rig, 'chest', Y, 0.12 * sin(z * 5)), rig.fk();
    both((s) => hand(rig, s, 0.24, -0.36, 0.1, 1, [1, 0.1, -0.5]));
    if (!who) hand(rig, 'R', 0.2, -0.16, 0.26, 1, [1, -0.3, -0.5]);
    // "Eyvallah": el göğse
    hand(rig, 'L', -0.17, -0.06, 0.18, smooth(2.8, 3.1, e), [1, -0.7, 0]);
    put(rig, 0, z, 0);
  }, [...every(0, 2.6, 0.65, 'dum'), ...every(0.3, 2.8, 0.65, 'kasik'), [2.9, 'vur']], { spots: [[0.85, 0.45], [-0.85, 0.45], [0.42, 1.1], [-0.42, 1.1]], watch: () => 0, look: 0.35 }),

  // Takı merasimi: arkadaşları sırayla gelip göğsüne altın takar
  taki: scene((rig, d, who) => {
    if (who) {
      const t = PINNED[who - 1]!;
      const near = on(t - 0.4, t + 0.5, d, 0.3);
      const [side, back] = [[1.35, -0.1], [-1.3, -0.1], [1.25, 0.85], [-1.2, 0.85]][who - 1]!;
      const k = 0.52 * near;
      body(rig, { lean: 0.12 * near, up: [0.05 * bump(t - 0.4, t - 0.1, d), 0.05 * bump(t + 0.2, t + 0.5, d)] });
      clap(rig, d);
      both((s, g) => hand(rig, s, -0.1, -0.02 + 0.015 * g * sin(d * 20), 0.42, near));
      fin(rig, d, who, 3.4);
      return put(rig, -side! * k, back! * k + (who > 2 ? 0.25 * near : 0), Math.atan2(-side!, back!) * (1 - smooth(3.2, 3.5, d)));
    }
    const nod = pulse(PINNED, d, 0.05, 0.3);
    body(rig, { nod: 0.2 * nod - 0.12, lean: -0.06, low: 0.01 * nod });
    both((s) => hang(rig, s));
    // Göğsündekileri şıngırdatır
    both((s) => hand(rig, s, 0.3, 0.02, 0.2, smooth(3, 3.2, d), [1, -0.6, -0.3]));
    turn(rig, 'chest', Y, 0.25 * sin(d * 22) * on(3, 3.7, d)), rig.fk();
  }, [...PINNED.map((t): [number, Beat] => [t, 'cink']), [3.1, 'cink'], [3.3, 'cink'], [3.5, 'cink']], { spots: [[1.35, -0.1], [-1.3, -0.1], [1.25, 0.85], [-1.2, 0.85]], look: 0.45, cam: cam({ a: 0.05, far: 5.2 }) }),

  doner: scene((rig, d, who) => {
    if (who) {
      crowd(rig, d, who);
      both((s) => hand(rig, s, 0.02, -0.14, 0.38, on(1.6 + 0.3 * who, 3.5, d)));
      return;
    }
    const work = 1 - smooth(2.9, 3.15, d);
    const cut = sin(d * TAU * 1.5);
    body(rig, { lean: 0.1, twist: 0.1 * cut * work, low: 0.05 * (1 - cut) * work });
    hand(rig, 'R', -0.05, 0.02 + 0.2 * cut, 0.42);
    hand(rig, 'L', 0.03, -0.28, 0.36);
    hand(rig, 'L', 0.04, 0.05, 0.48, 1 - work);
    waist(rig, 'R', 1 - work);
    face(rig, lerp(0.15, 1.15, work));
  }, [...every(0.1, 2.8, 0.33, 'firca'), [3, 'vur']], { look: 0.15, cam: cam({ mid: 0.35, y: 1.3 }), spots: [[1.75, 0.35], [-1, 0.6], [0.95, 1.35], [-0.2, 1.4]] }),

  // Direksiyonda golcü, arkasında borulara tutunan yolcular; hep birlikte viraja yatarlar
  minibus: scene((rig, d, who) => {
    const turnBy = sin(d * 2.6);
    const bumpy = 0.012 * sin(d * 21);
    if (who) {
      body(rig, { roll: -0.2 * turnBy, x: 0.05 * turnBy, low: bumpy + 0.01 });
      hand(rig, who % 2 ? 'R' : 'L', 0.08, 0.46, 0.14, 1, [1, -0.2, -0.3]);
      hang(rig, who % 2 ? 'L' : 'R');
      if (who < 3) hand(rig, who % 2 ? 'L' : 'R', 0.02, 0, 0.46, on(who === 1 ? 0.7 : 1.9, who === 1 ? 1.5 : 2.8, d));
      return;
    }
    chair(rig, 1, 0.04);
    rig.root.y += bumpy;
    turn(rig, 'spine', Z, -0.12 * turnBy), rig.fk();
    both((s, g) => hand(rig, s, 0.0 + 0.03 * turnBy * g, -0.12 + 0.12 * g * turnBy, 0.4));
    // Parayı omzunun üstünden alır, üstünü uzatır
    hand(rig, 'R', 0.12, 0.2, -0.1, on(1, 1.6, d), [1, 0.2, 0]);
    hand(rig, 'R', 0.12, 0.2, -0.1, on(2.1, 2.7, d), [1, 0.2, 0]);
    hand(rig, 'L', -0.16, -0.12, 0.42, pulse([0.3, 1.8, 3.3], d, 0.1, 0.3));
  }, [[0.3, 'korna'], [1.25, 'cink'], [1.8, 'korna'], [2.35, 'cink'], [3.3, 'korna'], ...every(0, 3.6, 0.45, 'motor')], { spots: [[0.42, 0.8], [-0.42, 0.8], [0.42, 1.5], [-0.42, 1.5]], look: 0.3, watch: () => 0, cam: cam({ a: 0.3, y: 1.25 }) }),

  // Dördü çimdeki alçak masada; golcü son taşı masaya vurur
  okey: scene((rig, d, who) => {
    if (who === 4) return crowd(rig, d, who);
    const up = who ? 0 : smooth(SLAM + 0.35, SLAM + 0.7, d);
    const low = smooth(-0.3, 0.1, d) * (1 - up);
    reset(rig, 0, lerp(0.9, 0.36, low), lerp(-0.1, -0.2, low));
    const mine = TILES[(who + 1) % 4]!;
    const play = bump(mine - 0.25, mine + 0.2, d);
    const slam = who ? 0 : on(SLAM - 0.45, SLAM + 0.02, d, 0.2);
    const hit = who ? 0 : bump(SLAM - 0.03, SLAM + 0.3, d);
    turn(rig, 'spine', X, 0.2 * low + 0.15 * play + 0.25 * hit - 0.15 * slam);
    knees(rig, low);
    hand(rig, 'L', -0.04, -0.3, 0.34);
    hand(rig, 'R', 0.02, -0.3 + 0.08 * play, 0.32 + 0.12 * play);
    hand(rig, 'R', 0.1, 0.42, 0.1, slam);
    hand(rig, 'R', -0.03, -0.32, 0.46, hit);
    const lost = smooth(SLAM + 0.1, SLAM + 0.35, d);
    if (who === 1) onHead(rig, lost);
    else if (who) both((s) => hand(rig, s, 0.3, 0.02 + 0.03 * sin(d * 9), 0.24, lost, [1, -0.8, 0]));
    else hooray(rig, d, 0, up);
    face(rig, [0, -PI / 2, PI / 2, PI][who]!);
  }, [...TILES.map((t): [number, Beat] => [t, 'tek']), [SLAM, 'vur'], [SLAM + 0.1, 'kasik']], { spots: [[0.95, -0.62], [-0.95, -0.62], [0, -1.3], [1.35, 0.6]], look: 0, thud: [0.62, 0], watch: (d) => (d < SLAM ? 0.5 : 1.2), cam: cam({ y: 1.7, a: 0.3, far: 5.4 }) }),

  // Dizlerinin üstünde kayar, takılır, yüzüstü serilir; yerden başparmağını kaldırır
  kapaklan: scene((rig, d, who) => {
    if (who) {
      const oops = on(0.75, 2.2, d);
      crowd(rig, d, who);
      return onHead(rig, oops);
    }
    const go = -1.05 * (1 - smooth(-0.6, 1.1, d));
    const drop = smooth(-0.3, 0.05, d);
    const fall = smooth(0.5, 0.78, d);
    if (fall <= 0) {
      reset(rig, 0, lerp(0.9, 0.49, drop), lerp(-0.42, -0.06, drop));
      turn(rig, 'spine', X, -0.2 * drop);
      knees(rig, drop);
      both((s) => hand(rig, s, 0.4, 0.2, -0.02, drop, [0.4, -1, -0.4]));
    } else {
      const thumb = on(1.9, 4.6, d, 0.3);
      prone(rig, fall, 0.5 * thumb);
      both((s) => hand(rig, s, 0.3, 0.3, 0.1, fall, [0.8, -0.2, -0.8]));
      hand(rig, 'R', 0.14, 0.3, 0.42 + 0.02 * sin(d * 10), thumb, [1, -0.3, -0.5]);
    }
    face(rig, 1.1, go * 0.89, go * 0.45);
  }, [[-0.1, 'firca'], [0.3, 'firca'], [0.76, 'vur'], [2.1, 'tek']], { look: 0, thud: [0.1, 0.8], drag: 1.3, cam: cam({ mid: 0.35, y: 0.85 }), watch: (d) => (d < 3.4 ? 0.3 : 0), spots: [[2.05, 0.75], [-1.1, 0.9], [1.1, 1.4], [0, 1.5]] }),

  // İki kez yeltenir, ellerini çırpıp vazgeçer
  caydi: scene((rig, d, who) => {
    if (who) return crowd(rig, d, who);
    const z = -0.7 * (1 - smooth(-0.6, 0.35, d));
    const try1 = on(0.45, 1.2, d, 0.25);
    const try2 = on(1.35, 2.1, d, 0.25);
    const down = max(try1, try2);
    const kick = 0.3 * bump(0.75, 1.05, d) + 0.18 * bump(1.65, 1.9, d);
    const dust = on(2.2, 2.9, d);
    body(rig, { low: 0.24 * down, lean: 2 * down, up: [0, kick], gap: [0.05, -0.05 - 0.4 * kick], nod: 0.1 * down });
    both((s) => hand(rig, s, 0.1, 0.46, 0.1, on(-0.3, 0.6, d)));
    both((s) => hang(rig, s, smooth(2, 2.2, d)));
    both((s, g) => rig.limb('arm', s, V(g * 0.2, 0.12, 0.52 + z * 0), V(g, 0.1, -0.5), down));
    both((s, g) => hand(rig, s, -0.15, -0.06 + 0.07 * g * sin(d * 16), 0.32, dust));
    // "Boş ver"
    hand(rig, 'R', 0.18 + 0.08 * sin(d * 10), 0.14, 0.34, on(2.9, 3.7, d));
    fin(rig, d, 0, 3.7);
    face(rig, 0.75 * (1 - smooth(2.1, 2.4, d)), 0, z);
  }, [[0.7, 'dum'], [1.05, 'tek'], [1.6, 'dum'], [1.9, 'tek'], [2.35, 'alkis'], [2.6, 'alkis'], [3, 'vur']], { look: 0.25 }),

  // Forma başında takılı: el yordamıyla dolanır, arkadaşı çekip kurtarır
  forma: scene((rig, d, who) => {
    const free = smooth(POPOFF, POPOFF + 0.15, d);
    if (who === 1) {
      const pull = on(1.9, POPOFF + 0.1, d);
      body(rig, { lean: -0.35 * pull * (0.6 + 0.4 * sin(d * 9)), low: 0.08 * pull, gap: [0.12, -0.1] });
      both((s) => hang(rig, s));
      both((s) => hand(rig, s, -0.06, 0.24, 0.4, pull));
      fin(rig, d, who, 3.2);
      return face(rig, -1.5 * (1 - smooth(3, 3.3, d)));
    }
    if (who) return crowd(rig, d, who);
    const lost = smooth(-0.1, 0.15, d) * (1 - free);
    const roam = lost * (1 - smooth(1.6, 1.9, d));
    const pulled = lost * smooth(1.9, 2.1, d);
    body(rig, {
      x: 0.22 * sin(d * 3.6) * roam, z: 0.12 * sin(d * 5) * roam, lean: 0.25 * lost + 0.3 * pulled, roll: 0.2 * sin(d * 3.6) * roam,
      up: [0.1 * max(0, sin(d * 8)) * roam, 0.1 * max(0, -sin(d * 8)) * roam], twist: 0.3 * sin(d * 4.4) * roam,
    });
    both((s) => hang(rig, s));
    both((s, g) => hand(rig, s, 0.12 + 0.12 * sin(d * 7 + g), 0.36 + 0.1 * sin(d * 9 + 2 * g), 0.22, lost, [1, -0.2, -0.2]));
    // Çıkınca başı döner
    turn(rig, 'neck', Z, 0.25 * sin(d * 10) * on(POPOFF + 0.1, 3.6, d)), rig.fk();
    fin(rig, d, 0, 3.6);
    face(rig, 0.9 * sin(d * 2.2) * roam + 1.2 * pulled);
  }, [[0.1, 'firca'], [0.7, 'tek'], [1.2, 'tek'], [1.7, 'firca'], [2.1, 'dum'], [2.45, 'dum'], [POPOFF, 'vur']], { spots: [[0.95, 0], [-1.25, 0.6], [0.55, 1.35], [-0.5, 1.35]], look: 0.1 }),

  selfie: scene((rig, d, who) => {
    const sad = smooth(SLIP + 0.35, SLIP + 0.7, d);
    if (who) {
      const pose = smooth(0, 0.4, d) * (1 - smooth(SLIP, SLIP + 0.2, d));
      const oops = on(SLIP + 0.05, SLIP + 0.9, d);
      crowd(rig, max(d, SLIP), who, 9);
      if (d < SLIP + 0.1) body(rig, { lean: 0.1, tilt: 0.2 * (who % 2 ? 1 : -1), low: 0.03 * (who % 2) });
      if (d < SLIP + 0.1) waist(rig, 'L');
      hand(rig, 'R', 0.08, 0.2, 0.3, pose);
      onHead(rig, oops);
      return;
    }
    // Kolunu uzatıp poz verir; telefon kayınca diz çöküp başını tutar
    body(rig, { low: 0.24 * sad, lean: 0.75 * sad, tilt: 0.12 * (1 - sad), nod: 0.2 * sad });
    waist(rig, 'L');
    hand(rig, 'R', 0.08, 0.26, 0.5, 1, [1, -0.6, 0]);
    both((s, g) => hand(rig, s, 0.12, 0.1 + 0.12 * g * sin(d * 25), 0.4, on(SLIP - 0.05, SLIP + 0.4, d, 0.1)));
    onHead(rig, sad);
  }, [[0.6, 'klik'], [1.2, 'klik'], [SLIP + 0.05, 'cizirti'], [SLIP + 0.42, 'vur'], [SLIP + 0.6, 'cizirti']], { spots: [[0.62, 0.38], [-0.62, 0.38], [0.3, 0.95], [-0.32, 0.98]], look: 0.5, thud: [0.62, -0.25], watch: (d) => (d < SLIP ? 0 : 0.2), cam: cam({ far: 5, y: 1.2 }) }),

  // Bayrağa vurur; bayrak eğilir, geri seker, başına çarpar
  intikam: scene((rig, d, who) => {
    if (who) {
      crowd(rig, d, who);
      return onHead(rig, on(WHACK, 2, d));
    }
    const wind = on(0.1, PUNCH, d, 0.3);
    const hit = bump(PUNCH - 0.12, PUNCH + 0.25, d);
    const ouch = smooth(WHACK, WHACK + 0.08, d);
    const down = smooth(WHACK + 0.25, WHACK + 0.75, d);
    if (down > 0) sit(rig, down, 0.25 * down);
    else body(rig, { lean: 0.2 * hit - 0.45 * ouch, twist: 0.4 * wind - 0.35 * hit, gap: [0.1, -0.12], nod: -0.4 * bump(WHACK, WHACK + 0.3, d) });
    turn(rig, 'neck', Z, 0.22 * sin(d * 5) * down), rig.fk();
    hand(rig, 'L', 0.06, -0.12, 0.3);
    hand(rig, 'R', 0.12, -0.02, 0.12);
    hand(rig, 'R', -0.02, 0.06, 0.52, hit);
    both((s) => hand(rig, s, 0.36, -0.05, 0.1, ouch * (1 - down)));
    hand(rig, 'L', 0.22, -0.4, -0.2, down, [0.6, 0, -1]);
    hand(rig, 'R', -0.06, 0.28, 0.08, down, [1, 0.3, 0]);
    face(rig, 1.15);
  }, [[PUNCH, 'dum'], [WHACK, 'vur'], [WHACK + 0.7, 'dum'], [2.2, 'uzay'], [2.7, 'uzay']], { look: 0, thud: [0, 0], cam: cam({ mid: 0.25 }), spots: [[1.75, 0.5], [-1.15, 0.6], [0.75, 1.35], [-0.4, 1.4]] }),

  // Misafir tribününe koşar, tabelayı görünce gerisin geri kaçar
  yanlis: scene((rig, d, who) => {
    if (who) {
      crowd(rig, d, who);
      return onHead(rig, on(0.7, 1.9, d));
    }
    const go = smooth(-0.3, 1.05, d);
    const flee = smooth(1.55, 2.5, d);
    const x = 1.05 * go - 1.7 * flee;
    const v = 2.4 * on(-0.3, 1.1, d, 0.3) + 4 * on(1.5, 2.6, d, 0.3);
    const gasp = on(1.05, 1.6, d, 0.12);
    walk(rig, x, v, 0.1 * flee);
    both((s) => hand(rig, s, 0.38, 0.26, 0.1, 1 - smooth(1, 1.1, d)));
    if (gasp) onHead(rig, gasp);
    // Alnını siler, "kimse duymasın" der
    hand(rig, 'R', -0.12 + 0.04 * sin(d * 12), 0.22, 0.17, on(2.6, 3.1, d), [1, 0, 0]);
    hand(rig, 'R', -0.15, 0.1, 0.19, on(3, 3.7, d), [1, -0.8, 0]);
    fin(rig, d, 0, 3.7);
    const back = smooth(1.5, 1.7, d);
    face(rig, lerp(1.2, -1.45, back) * smooth(-0.3, 0, d) * (1 - smooth(2.45, 2.75, d)), x, 0);
  }, [[0.2, 'alkis'], [0.5, 'alkis'], [1.05, 'cizirti'], ...every(1.6, 2.5, 0.18, 'tek'), [3.1, 'kasik']], { look: 0.1, spots: [[-0.95, 1.2], [0.4, 1.5], [-1.9, 0.9], [-0.3, 2.1]], cam: cam({ far: 6, mid: 0.25 }) }),

  kramp: scene((rig, d, who) => {
    if (who === 1) {
      // Yanına çöküp bacağını ovar
      const help = smooth(2.6, 2.95, d);
      crowd(rig, d, 4, 9);
      if (help > 0) {
        body(rig, { low: 0.3 * help, lean: 0.9 * help });
        both((s, g) => hand(rig, s, 0.02, -0.22 + 0.05 * g * sin(d * 14), 0.44));
      }
      return face(rig, -1.1 * help, -0.25 * help, 0.05 * help);
    }
    if (who) return crowd(rig, d, who);
    const a = on(-0.1, 0.9, d);
    const b = on(0.85, 1.75, d);
    const ouch = smooth(1.75, 1.9, d);
    const down = smooth(2.35, 2.8, d);
    const jump = ouch * (1 - down) * max(0, sin((d - 1.75) * 15));
    if (down > 0) sit(rig, down, 0.1);
    else body(rig, { low: 0.05 * b, lean: 0.45 * ouch, twist: 0.6 * b, up: [0.09 * jump, 0.34 * ouch], gap: [0.03, -0.03 + 0.12 * ouch], hop: 0 });
    both((s) => hand(rig, s, 0.24, 0.12 + 0.02 * sin(d * 20), 0.02, a, [1, 0, 0]));
    hand(rig, 'L', -0.08, -0.26, 0.28, b);
    hand(rig, 'R', -0.12, -0.24, 0.26, b);
    const calf = rig.pos[Rig.id('lowerLegR')]!.clone().lerp(rig.pos[Rig.id('footR')]!, 0.3).add(V(0, 0.08, 0.02));
    both((s, g) => rig.limb('arm', s, calf.clone().add(V(g * 0.06, 0, 0)), V(g, 0.2, -0.6), ouch));
    // Yerde yine de pazısını gösterir
    hand(rig, 'L', 0.24, 0.12 + 0.02 * sin(d * 20), 0.02, smooth(3.3, 3.6, d), [1, 0, 0]);
    face(rig, 0.6 * down);
  }, [[0, 'dum'], [0.9, 'dum'], [1.75, 'cizirti'], ...every(1.95, 2.35, 0.2, 'tek'), [2.7, 'vur']], { look: 0.3, thud: [-0.4, 0], spots: [[1.05, -0.05], [-1.2, 0.6], [0.6, 1.4], [-0.5, 1.4]] }),

  // Kollarını açıp bekler, arkasını döner, kimse yok; kendi sırtını sıvazlar
  yalniz: scene((rig, d, who) => {
    if (who) {
      // Uzakta kendi aralarında sohbet
      body(rig, { x: 0.02 * sin(d * 2 + who), twist: 0.1 * sin(d * 1.7 + who) });
      waist(rig, 'L');
      hand(rig, 'R', 0.15, -0.1 + 0.08 * sin(d * 5 + who * 2), 0.32);
      return face(rig, [0, -1.3, 1.3, 2.6, 0.2][who]!);
    }
    const open = on(-0.2, 1.4, d);
    const away = on(1.2, 2.5, d, 0.3);
    const sad = smooth(2.5, 2.8, d);
    body(rig, { low: 0.03 * sad, lean: 0.28 * sad, nod: 0.28 * sad, look: 0.8 * sin(d * 5) * away, twist: 0.15 * sin(d * 4) * open });
    both((s) => hang(rig, s));
    both((s) => hand(rig, s, 0.46, 0.14 + 0.03 * sin(d * 8), 0.12, open, [0.4, -1, -0.3]));
    both((s) => hand(rig, s, 0.28, -0.14, 0.22, on(2.2, 2.9, d), [1, -0.8, -0.3]));
    hand(rig, 'R', -0.22, 0.05 + 0.04 * sin(d * 9), 0.16, smooth(3, 3.3, d), [1, -0.8, 0.2]);
    hand(rig, 'L', -0.22, -0.06, 0.2, smooth(3, 3.3, d), [1, -0.8, 0.2]);
    face(rig, PI * away);
  }, [[0.1, 'alkis'], [1.4, 'tek'], ...every(1.8, 3.3, 0.5, 'cirt')], { look: 0.3, spots: [[2.6, 8], [1.7, 8.4], [-2.4, 9], [-3.3, 8.6]], watch: () => 0, quiet: true }),

  ayakkabi: scene((rig, d, who) => {
    const gone = smooth(KICKOFF, KICKOFF + 0.1, d);
    if (who) {
      crowd(rig, d, who);
      hand(rig, 'R', 0.05, 0.42, 0.28, on(KICKOFF + 0.1, 2.7, d));
      return;
    }
    const sw = sin(d * TAU * 1.2);
    const dance = 1 - smooth(KICKOFF - 0.4, KICKOFF - 0.2, d);
    const kick = on(KICKOFF - 0.25, KICKOFF + 0.4, d, 0.18);
    const hop = gone * (1 - kick) * (1 - smooth(3.5, 3.7, d));
    body(rig, {
      x: 0.1 * sw * dance, roll: 0.16 * sw * dance, twist: 0.4 * sw * dance, low: 0.05 * abs(sw) * dance, lean: -0.22 * kick + 0.15 * hop,
      up: [0.05 * hop * max(0, sin(d * 13)), 0.12 * max(0, sw) * dance + 0.5 * kick + 0.24 * hop], gap: [0.03, -0.03 + 0.5 * kick + 0.12 * hop],
    });
    both((s, g) => hand(rig, s, 0.22, 0.1 + 0.24 * g * sw, 0.24, 1));
    both((s) => hand(rig, s, 0.42, 0.05, 0.05, kick + hop * 0.5));
    // Elini siper edip ayakkabısının ardından bakar
    hand(rig, 'R', -0.06, 0.21, 0.2, on(KICKOFF + 0.5, 3.4, d), [1, 0.1, 0]);
    fin(rig, d, 0, 3.6);
    turn(rig, 'neck', X, -0.3 * on(KICKOFF + 0.1, 2.6, d)), rig.fk();
  }, [...every(-0.1, 1.2, 0.21, 'tek'), [KICKOFF, 'vur'], [KICKOFF + 0.1, 'uzay'], [2.8, 'dum']], { look: 0.2, watch: (d) => (d > KICKOFF && d < 2.7 ? 3 : 1) }),

  // Yan hakem bayrağı kaldırır, golcü donakalır; meğer sinek kovalıyormuş
  erken: scene((rig, d, who) => {
    if (who === KEEPER) {
      const flag = on(0.75, 1.95, d, 0.12);
      const swat = on(1.9, 3.1, d);
      body(rig, { look: 0.6 * sin(d * 6) * swat, lean: 0.1 * swat * sin(d * 10), wide: 0.13 });
      hang(rig, 'L');
      hang(rig, 'R');
      hand(rig, 'R', 0.05, 0.52, 0.06, flag, [1, -0.2, -0.2]);
      hand(rig, 'R', 0.12 + 0.24 * sin(d * 15), 0.3, 0.34, swat);
      // "Gol geçerli"
      hand(rig, 'L', 0.25, 0.05, 0.42, smooth(3.1, 3.35, d));
      return face(rig, -0.55);
    }
    const shock = on(0.95, 2.5, d, 0.15);
    const relief = on(2.5, 3.4, d);
    if (who) {
      body(rig, { hop: 0.12 * max(0, sin(d * 9 + who)) * (1 - smooth(0.7, 0.9, d)) });
      hooray(rig, d, who, 1 - smooth(0.85, 1, d));
      onHead(rig, shock);
      if (relief) clap(rig, d, relief);
      return fin(rig, d, who, 3.3);
    }
    body(rig, { hop: 0.16 * max(0, sin(d * 9)) * (1 - smooth(0.7, 0.9, d)), low: 0.06 * shock, lean: 0.15 * shock + 0.3 * relief });
    hooray(rig, d, 0, 1 - smooth(0.9, 1, d));
    onHead(rig, shock);
    hand(rig, 'R', -0.12, 0.22, 0.16, relief, [1, 0, 0]);
    hand(rig, 'L', -0.14, -0.1, 0.18, relief, [1, -0.7, 0]);
    fin(rig, d, 0, 3.4);
    face(rig, 0.9 * shock);
  }, [[0.1, 'alkis'], [0.4, 'alkis'], [0.8, 'duduk'], [1.1, 'cizirti'], ...every(2, 3, 0.25, 'firca'), [3.25, 'vur']], { guest: { who: 'hakem', side: 1.3, front: 0.1 }, look: 0.25 }),
};
export { road };

export type Skit = Legend | Joke;
const SCENES: Record<Skit, Scene> = { ...LEGENDS, ...JOKES };
export const sceneOf = (kind: string): Scene | null => SCENES[kind as Skit] ?? null;
export const isJoke = (kind: string | null): boolean => !!kind && kind in JOKES;
