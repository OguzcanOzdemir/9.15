import { Quaternion, Vector3 } from 'three';
import { clamp, lerp, smooth } from '../physics/vec';
import { gait, kneel, lift, reach, SIDES, stand, strides } from './moves';
import { Rig } from './rig';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const X = V(1, 0, 0);
const Y = V(0, 1, 0);
const Z = V(0, 0, 1);
const q = new Quaternion();
const TAU = Math.PI * 2;

export type Party = 'kayma' | 'takla' | 'dans' | 'gobek' | 'okcu' | 'bebek' | 'sicrama' | 'kulak' | 'kurek' | 'ucak' | 'kalp' | 'heykel' | Dance;
/** Takımın hilal dizilip oynadığı yöre oyunları: ritmi, spiker sözü ve sırası ayrıdır */
export type Dance = 'guller' | 'kolbasti';

/** Golcüye bakan kamera. a: önden yana açı, orbit: saniyede dönüş (rad), wide: yan yana dizilen takım sığsın */
export interface PartyCam {
  a: number;
  far: number;
  y: number;
  orbit: number;
  wide?: boolean;
  /** Yatay ekranda takımın soldaki yazıların altında kalmaması için sağa kayması, m */
  aside?: number;
  /** Bakışın golcünün arkasına kayması, m */
  back?: number;
  /** Bu saniyeler arasında kamera y kadar alçalır, far kadar yaklaşır */
  dip?: { from: number; to: number; y: number; far: number };
}

interface Act {
  /** Koşunun bitip hareketin başladığı an ve durmaya yeten süre, s */
  act: number;
  stop: number;
  /** Koşarken başlayan hareketlerde duruşa geçiş süresi; yoksa oyuncu yavaşladıkça geçer */
  ease?: number;
  /** Arkadaşların toplanma düzeni. Halka dışındakilerde aynı hareketi birlikte yaparlar */
  team: 'halka' | 'yan' | 'arka' | 'hilal';
  /** Yere vurduğu an (act'ten sonra) ve yerde sürüklendiği süre */
  thud?: number;
  drag?: number;
  /** Başını kameraya çevirme payı */
  look: number;
  cam: PartyCam;
  /** Bütün sevinçlere ayrılan süreden fazlası, s */
  extra?: number;
}

const AIR = 0.62;
const FLIP = 0.7;
/** Yöre oyunlarının başladığı an; Kırşehir'in güllerinin yazılı saniyelerinin gerçek süreye oranı */
const DANCE_AT = 1.2;
const DANCE = 1.12;
const FRONT: PartyCam = { a: 0.3, far: 5.8, y: 0.95, orbit: 0 };

export const ACTS: Record<Party, Act> = {
  kayma: { act: 0.95, stop: 1.2, ease: 0.2, team: 'halka', drag: 1, look: 0.5, cam: { a: 0.55, far: 5.2, y: 0.6, orbit: -0.16 } },
  takla: { act: 0.95, stop: FLIP + 0.3, ease: 0.12, team: 'halka', thud: FLIP, look: 0.6, cam: { a: 1.05, far: 6, y: 0.9, orbit: -0.22 } },
  dans: { act: 0.7, stop: 0.75, team: 'yan', look: 0.6, cam: { a: 0.12, far: 5.9, y: 1.05, orbit: 0, wide: true } },
  gobek: { act: 0.95, stop: 1.3, ease: 0.22, team: 'halka', thud: 0.34, drag: 1.2, look: 0.7, cam: { a: 0.62, far: 5, y: 0.5, orbit: -0.12 } },
  okcu: { act: 0.7, stop: 0.75, team: 'halka', look: 0, cam: { a: 0.75, far: 5, y: 0.8, orbit: -0.18 } },
  bebek: { act: 0.7, stop: 0.75, team: 'yan', look: 0.15, cam: { a: 0.1, far: 5.7, y: 1.05, orbit: 0, wide: true } },
  sicrama: { act: 1.05, stop: AIR + 0.25, ease: 0.14, team: 'halka', thud: AIR, look: 0.6, cam: FRONT },
  kulak: { act: 0.85, stop: 0.95, team: 'halka', look: 0.3, cam: { a: 0.5, far: 4.8, y: 1.1, orbit: -0.3 } },
  kurek: { act: 0.65, stop: 0.75, team: 'arka', look: 0.4, cam: { a: 0.85, far: 5.8, y: 0.85, orbit: 0, wide: true, back: 0.9 } },
  ucak: { act: 1.75, stop: 0.75, team: 'halka', look: 0.6, cam: { a: 0.25, far: 5.8, y: 0.8, orbit: 0.1 } },
  kalp: { act: 0.75, stop: 0.8, team: 'halka', look: 0.8, cam: { a: 0.2, far: 4.9, y: 1.15, orbit: -0.1 } },
  heykel: { act: 0.85, stop: 0.8, team: 'halka', look: 0.5, cam: { a: -0.55, far: 5, y: 0.55, orbit: 0.42 } },
  guller: {
    act: 0.6, stop: 0.6, team: 'hilal', look: 0.75, extra: 1.6,
    cam: { a: 0.16, far: 6.2, y: 1.15, orbit: 0, wide: true, aside: 0.7, dip: { from: DANCE_AT + 1.0 * DANCE, to: DANCE_AT + 2.1 * DANCE, y: 0.4, far: 1.4 } },
  },
  kolbasti: {
    act: 0.6, stop: 0.6, team: 'hilal', look: 0.75, extra: 1.6,
    cam: { a: 0.16, far: 6.2, y: 1.1, orbit: 0, wide: true, aside: 0.7, dip: { from: DANCE_AT + 1.4, to: DANCE_AT + 2.1, y: 0.35, far: 1.2 } },
  },
};
export const PARTIES = Object.keys(ACTS) as Party[];
const TOP = 6;

/** Golcünün koşusu: s saniyede aldığı yol, hızı ve adımı */
export function partyRun(kind: Party, s: number): { d: number; v: number; p: number } {
  const { act, stop } = ACTS[kind];
  const free = (t: number) => {
    const v = Math.min(TOP, 7 * t);
    const d = t < TOP / 7 ? 3.5 * t * t : (TOP * TOP) / 14 + TOP * (t - TOP / 7);
    return { d, v, p: strides(d, v, v, 7, 7, false) };
  };
  if (s <= 0) return { d: 0, v: 0, p: 0 };
  if (s <= act) return free(s);
  const a = free(act);
  const u = Math.min(s - act, stop);
  const d = a.d + a.v * u - (a.v * u * u) / (2 * stop);
  const v = a.v * (1 - u / stop);
  return { d, v, p: strides(d, v, a.v, 7, a.v / stop, true) };
}

const turn = (rig: Rig, bone: string, axis: Vector3, a: number) => rig.local[Rig.id(bone)]!.premultiply(q.setFromAxisAngle(axis, a));

/** Gövdenin duruşu serbestçe verildikten sonra ayakları yerdeki yerlerine bağlar. up: her ayağın yerden yüksekliği */
function feet(rig: Rig, wide: number, front: [number, number] = [0, 0], up: [number, number] = [0, 0]): void {
  rig.fk();
  SIDES.forEach((s, i) => {
    const g = s === 'L' ? 1 : -1;
    // Kalkan ayağın ucu hafifçe yere bakar
    rig.leg(s, V(g * wide, rig.sole + up[i]!, front[i]!), V(g * 0.25, 0.1, 1), up[i]! * 1.5);
  });
}

function reset(rig: Rig, x: number, y: number, z: number): void {
  for (const b of rig.local) b.identity();
  rig.root.set(x, y, z);
}

/** Bacaklarını karnına çeker. k: 0 düz, 1 top gibi */
function tuck(rig: Rig, k: number): void {
  for (const s of SIDES) {
    rig.local[Rig.id('upperLeg' + s)]!.setFromAxisAngle(X, -2 * k);
    rig.local[Rig.id('lowerLeg' + s)]!.setFromAxisAngle(X, 2.2 * k);
  }
  turn(rig, 'spine', X, 0.45 * k);
  turn(rig, 'chest', X, 0.3 * k);
  turn(rig, 'neck', X, 0.35 * k);
  rig.fk();
}

const bump = (a: number, b: number, d: number) => Math.sin(Math.PI * clamp((d - a) / (b - a), 0, 1));
/** Oyunun dibindeki an, 0..1 */
const bottom = (d: number): number => smooth(1.32, 1.5, d) * (1 - smooth(1.98, 2.14, d));
const crouch = (d: number): number => smooth(1.42, 1.6, d) * (1 - smooth(2.16, 2.28, d));

/** Kolbastının sıçrayışı: yerden kesildiği an ve havada kaldığı süre */
const LEAP = 2.26;
const HANG = 0.48;

/** Kolbastı. Saniyeler: 0 omuz atar, 0.6 öne eğilip kürek çeker, 1.5 çömelip dize vurur ve alkışlar, 2.26 sıçrar, 2.74 yere basıp yumruğunu kaldırır. */
function kolbasti(rig: Rig, u: number, who: number): void {
  const raw = u + ACTS.kolbasti.act - DANCE_AT;
  // Yandakiler bir iki kare geriden gelir; sıçrayış ve bitiş hep birliktedir
  const d = raw - [0, 0.03, 0.017, 0.035, 0.025][who]! * (1 - smooth(1.7, 2.2, raw));
  const row = smooth(0.52, 0.7, d) * (1 - smooth(1.4, 1.56, d));
  const low = crouch(d);
  const sway = smooth(-0.35, 0, d) * (1 - smooth(0.52, 0.7, d));
  const air = clamp((d - LEAP) / HANG, 0, 1);
  const up = 4.9 * HANG * HANG * air * (1 - air);
  const end = smooth(LEAP + HANG - 0.14, LEAP + HANG, d);
  const land = d - LEAP - HANG;
  const squash = smooth(0, 0.07, land) * (1 - smooth(0.1, 0.34, land));
  const swing = Math.sin((d / 0.4) * TAU);
  const stroke = ((d - 0.6) / 0.45) * TAU;
  const hop = d * TAU * 4.4;
  const busy = Math.max(row, 0.6 * sway) * (1 - low);
  const load = bump(2.12, LEAP + 0.05, d);

  reset(rig, 0.07 * swing * sway, 0.91 - 0.09 * sway - 0.08 * row - 0.36 * low - 0.06 * load - 0.15 * squash - 0.035 * end + up + 0.025 * busy * Math.abs(Math.sin(hop)) + 0.03 * low * Math.abs(Math.sin(((d - 1.5) / 0.35) * TAU)), -0.06 * row - 0.1 * low);
  const lean = 0.42 * row + (who ? 0.4 : 0.14) * low + 0.16 * squash - 0.1 * end * (1 - squash);
  turn(rig, 'hips', X, 0.4 * lean);
  turn(rig, 'hips', Y, 0.3 * swing * sway);
  turn(rig, 'spine', Z, -0.13 * swing * sway);
  turn(rig, 'spine', X, 0.6 * lean);
  // Bir omuz öne gelir, öteki geri gider; kürekte gövde çeken kola döner
  turn(rig, 'chest', Y, 0.75 * swing * sway - 0.3 * Math.cos(stroke) * row);
  turn(rig, 'chest', X, -0.1 * end);
  turn(rig, 'neck', X, -0.55 * lean);
  const shiver = low * (who ? 0.06 : 0.2) * Math.sin(d * TAU * 5.5);
  rig.local[Rig.id('shoulderL')]!.setFromAxisAngle(Z, shiver);
  rig.local[Rig.id('shoulderR')]!.setFromAxisAngle(Z, -shiver);
  rig.fk();

  const fly = Math.sin(Math.PI * air);
  SIDES.forEach((s, i) => {
    const g = i ? -1 : 1;
    // Hızlı sekme: ayaklar sırayla kalkar, topuk ve burun yer değiştirir
    const beat = Math.sin(hop + (i ? Math.PI : 0));
    const lifted = 0.11 * busy * Math.max(0, beat);
    const heel = 0.07 * low + 0.035 * squash;
    const wide = 0.17 + 0.05 * low + 0.1 * smooth(0.5, 1, air);
    rig.leg(s, V(g * wide, rig.sole + lifted + heel + up + 0.1 * fly, g * 0.03 + 0.07 * busy * Math.cos(hop + (i ? Math.PI : 0)) - 0.1 * fly), V(g * (0.2 + 0.28 * low), 0.1, 1), 0.45 * busy * Math.max(0, beat) + 0.5 * low + 0.25 * squash + 0.7 * fly);
  });

  const c = 0.5 - 0.5 * Math.cos(((d - 1.5) / 0.35) * TAU);
  SIDES.forEach((s, i) => {
    const g = i ? -1 : 1;
    // Omuz atarken yumruklar göğsün önünde
    reach(rig, s, 0.1, -0.16 + 0.03 * g * swing, 0.24 + 0.07 * g * swing, [1, -0.7, -0.6]);
    if (row > 0) {
      const a = stroke + (i ? Math.PI : 0);
      reach(rig, s, 0.13 - 0.05 * Math.sin(a), 0.07 + 0.21 * Math.sin(a), 0.3 + 0.2 * Math.cos(a), [1, 0.1, -0.5], row);
    }
    if (low > 0) {
      if (!who) reach(rig, s, 0.2, 0.42 + 0.03 * Math.sin(d * TAU * 5.5), 0.06, [1, -0.3, -0.3], low);
      else {
        rig.limb('arm', s, rig.pos[Rig.id('lowerLeg' + s)]!.clone().add(V(0, 0.09, -0.03)), V(g, 0.2, -0.5), low);
        reach(rig, s, -0.15, 0.1, 0.38, [1, -0.6, 0], low * smooth(0.1, 0.9, c));
      }
    }
    // Sıçrarken kollar aşağıdan savrulur; inince sağ yumruk göğe, sol yumruk bele
    if (d > LEAP - 0.1) {
      const throwing = smooth(LEAP - 0.1, LEAP + 0.1, d);
      reach(rig, s, 0.24, lerp(-0.3, 0.3, air), 0.16, [1, -0.4, -0.4], throwing);
      if (i) reach(rig, s, 0.1, 0.5, 0.06, [1, -0.2, -0.2], end);
      else reach(rig, s, 0.12, -0.36, 0.16, [1, -0.2, -0.7], end);
    }
  });
  rig.fk();
}

/** Kırşehir'in gülleri. Yazılı saniyeler: 0 kollar kalkar, 0.6 iki kademede çöker, 1.4 dipte alkış ve omuz, 2.0 iki yaylanmayla kalkar, 2.8 sağ topuğunu vurur. */
function guller(rig: Rig, u: number, who: number): void {
  // Yandakiler iki üç kare geriden gelir, kimse ötekinin kopyası olmaz
  const lag = [0, 0.045, 0.03, 0.06, 0.05][who]!;
  const d = (u + ACTS.guller.act - DANCE_AT - lag) / DANCE;
  const mid = bottom(d);
  const end = smooth(2.64, 2.8, d);
  const down =
    0.5 * (smooth(0.6, 0.84, d) + smooth(1, 1.24, d) - smooth(2, 2.22, d) - smooth(2.4, 2.62, d)) -
    0.1 * (bump(0.84, 1, d) + bump(1.24, 1.4, d)) + 0.09 * (bump(2.22, 2.4, d) + bump(2.62, 2.8, d)) + 0.12 * bump(2.79, 2.98, d) -
    0.07 * mid * Math.abs(Math.sin(((d - 1.4) * Math.PI) / 0.2));
  const k = down * (who % 2 ? 0.94 : 1);
  reset(rig, 0, 0.91 - 0.4 * k - 0.03 * end, -0.05 * k + 0.08 * end);
  turn(rig, 'hips', Y, [0, 0.07, -0.06, 0.05, -0.08][who]!);
  turn(rig, 'hips', X, 0.08 * k);
  turn(rig, 'spine', X, -0.02 * k - 0.07 * end);
  turn(rig, 'chest', X, -0.07 * end);
  // Omuzlar oyun boyunca titrer; golcü dipte onları iyice silker
  const shiver = smooth(0.5, 0.7, d) * (1 - smooth(2.5, 2.7, d));
  const shrug = 0.11 * shiver * Math.sin(d * TAU * 5 + who) + (who ? 0 : 0.3 * mid * Math.abs(Math.sin(((d - 1.4) * Math.PI) / 0.2)));
  rig.local[Rig.id('shoulderL')]!.setFromAxisAngle(Z, shrug);
  rig.local[Rig.id('shoulderR')]!.setFromAxisAngle(Z, -shrug);
  rig.fk();
  const step = smooth(2.5, 2.64, d) * (1 - smooth(2.7, 2.8, d));
  for (const s of SIDES) {
    const g = s === 'L' ? 1 : -1;
    const right = s === 'R';
    // Çömelince topuklar kalkar; sonda sağ ayak öne çıkıp topuğunun üstüne iner
    const heel = 0.075 * Math.max(0, k);
    const y = rig.sole + heel + (right ? 0.2 * step + 0.012 * end : 0);
    rig.leg(s, V(g * (0.19 + 0.02 * k), y, g * 0.03 + (right ? 0.36 * smooth(2.56, 2.79, d) : -0.06 * end)), V(g * (0.12 + 0.35 * k), 0.1, 1), 0.55 * Math.max(0, k) + (right ? 0.35 * step - 0.3 * end : 0));
  }
  // Kollar dirsekten kırık, eller omuz hizasının üstünde; bilekler içe dışa döner
  const up = smooth(0, 0.42, d);
  const snap = Math.sin(d * TAU * 2.5);
  const open = Math.abs(Math.sin(((d - 1.4) * Math.PI) / 0.2));
  for (const s of SIDES) {
    const g = s === 'L' ? 1 : -1;
    const side = who % 2 === 1;
    const [o, h, f] = [lerp(lerp(0.08, 0.17, up), side ? 0.46 : 0.26, end), lerp(lerp(-0.44, 0.2 + 0.03 * g * snap, up), side ? 0.2 : 0.45, end), lerp(lerp(0.12, 0.16, up), 0.03, end)];
    reach(rig, s, o, h, f, [1, lerp(-0.2, -0.5, 1 - up), lerp(-1, -0.15, up)]);
    if (who && mid > 0) {
      if (side) reach(rig, s, -0.15 + 0.13 * open, 0.02, 0.33, [1, -0.8, 0], mid);
      else rig.limb('arm', s, rig.pos[Rig.id('lowerLeg' + s)]!.clone().add(V(0, 0.09 + 0.12 * open, -0.03)), V(g, 0.2, -0.5), mid);
    }
    const hand = Rig.id('hand' + s);
    rig.local[hand]!.setFromAxisAngle(rig.offset[hand]!.clone().normalize(), g * 0.75 * snap * up * (1 - end) * (who ? 1 - mid : 1));
  }
  rig.fk();
}

/** Tek dizinin üstünde yay gerer, bırakır. */
function archer(rig: Rig, u: number): void {
  reset(rig, 0, 0.55, 0);
  const c = Math.max(0, u - 0.1) % 1.15;
  const draw = smooth(0.05, 0.62, c) * (1 - smooth(0.74, 0.79, c));
  const loose = smooth(0.74, 0.8, c) * (1 - smooth(0.85, 1.1, c));
  turn(rig, 'hips', Y, -0.45);
  turn(rig, 'spine', Y, -0.35);
  turn(rig, 'spine', X, -0.12 - 0.1 * loose);
  rig.fk();
  rig.leg('L', V(0.14, rig.sole, 0.42), V(0.12, 1, 0.6));
  rig.leg('R', V(-0.18, 0.13, -0.4), V(-0.12, -1, 0.5), 2.55, 0);
  const bow = rig.pos[Rig.id('upperArmL')]!.clone();
  const dir = V(0.05, 0.42, 0.9).normalize();
  rig.limb('arm', 'L', bow.clone().addScaledVector(dir, 0.52), V(0.3, -1, 0));
  const back = 0.42 - 0.44 * draw - 0.62 * loose;
  rig.limb('arm', 'R', bow.clone().addScaledVector(dir, back).add(V(-0.06 - 0.2 * loose, 0.05 + 0.1 * loose, 0)), V(-1, 0.15, -0.3));
  turn(rig, 'neck', Y, 0.45);
  turn(rig, 'neck', X, -0.3);
}

/** u: hareketin saniyesi, who: 0 golcü, sonrası arkadaşları. Duruşu model uzayında kurar; yön +z. */
const POSE: Partial<Record<Party, (rig: Rig, u: number, who: number) => void>> = {
  guller,
  kolbasti,
  okcu: archer,
  kayma(rig, u) {
    // Dizlerinin üstüne iner, geriye yaslanıp kollarını açar, sonra yumruklarını sıkıp öne kapanır
    const roar = smooth(1.05, 1.4, u);
    kneel(rig, smooth(0.05, 0.3, u) - 1.5 * roar);
    const wave = Math.sin(u * 9);
    for (const h of SIDES) reach(rig, h, lerp(0.46, 0.24, roar), lerp(0.24 + 0.03 * wave, 0.02 + 0.05 * wave, roar), lerp(-0.04, 0.3, roar), [0.3, -1, -0.4]);
  },
  gobek(rig, u) {
    // Balıklama atlar, göğsünün üstünde kollarını açıp kayar, sonunda ayaklarını çırpar
    const down = smooth(0, 0.34, u);
    reset(rig, 0, lerp(0.98, 0.17, smooth(0.08, 0.36, u)) + 0.16 * Math.sin(Math.PI * clamp(u / 0.34, 0, 1)), 0);
    turn(rig, 'hips', X, 1.5 * down);
    turn(rig, 'spine', X, -0.2 * down);
    turn(rig, 'chest', X, -0.24 * down);
    turn(rig, 'neck', X, -0.45 * down);
    const kick = smooth(0.8, 1.1, u);
    SIDES.forEach((s, i) => {
      rig.local[Rig.id('lowerLeg' + s)]!.setFromAxisAngle(X, 0.3 + kick * (0.7 + 0.6 * Math.sin(u * 12 + i * Math.PI)));
      rig.local[Rig.id('foot' + s)]!.setFromAxisAngle(X, 0.7);
      rig.local[Rig.id('upperLeg' + s)]!.setFromAxisAngle(Z, (i ? -1 : 1) * 0.12);
    });
    rig.fk();
    const open = smooth(0.4, 0.75, u);
    for (const h of SIDES) reach(rig, h, lerp(0.05, 0.5, open), lerp(0.5, 0.12, open), lerp(0.12, 0.04, open), [0.6, -0.4, -0.6]);
  },
  takla(rig, u) {
    const a = clamp(u / FLIP, 0, 1);
    const land = u - FLIP;
    if (land > 0) {
      // Çömelerek iner, doğrulur, yumruklarını göğe kaldırır
      const squash = smooth(0, 0.08, land) * (1 - smooth(0.12, 0.45, land));
      stand(rig, 0.7, 0.55 * squash);
      const up = smooth(0.1, 0.4, land);
      const pump = 0.05 * Math.sin(land * 13) * up;
      for (const h of SIDES) reach(rig, h, lerp(0.4, 0.22, up), lerp(-0.1, 0.44 + pump, up), lerp(0.25, 0.04, up), [1, -0.4, -0.3]);
      return;
    }
    reset(rig, 0, 0.93 + 4.9 * FLIP * FLIP * a * (1 - a) + 0.12 * Math.sin(Math.PI * a), 0);
    const k = smooth(0, 0.3, a) * (1 - smooth(0.66, 0.96, a));
    tuck(rig, k);
    for (const h of SIDES) reach(rig, h, lerp(0.12, 0.02, k), lerp(0.42 * (1 - a) - 0.1 * a, -0.42, k), lerp(0.16, 0.34, k), [1, -0.3, -0.5]);
  },
  sicrama(rig, u) {
    // Dönerek sıçrar, bacaklarını açıp yere basar ve kollarını iki yana savurur
    const a = clamp(u / AIR, 0, 1);
    const land = u - AIR;
    const squash = land > 0 ? smooth(0, 0.09, land) * (1 - 0.65 * smooth(0.12, 0.4, land)) : 0;
    stand(rig, smooth(0.5, 1, a), a < 1 ? 0.35 * Math.sin(Math.PI * a) : 0.62 * squash, 4.9 * AIR * AIR * a * (1 - a));
    const down = smooth(-0.1, 0.07, land);
    for (const h of SIDES) reach(rig, h, lerp(0.1, 0.42, down), lerp(h === 'R' ? 0.5 : 0.1, -0.32 + 0.02 * Math.sin(u * 9), down), lerp(0.14, -0.16, down), [1, -0.3, -0.5]);
  },
  dans(rig, u) {
    // Ağırlığını sağa sola verir; kolun biri göğe, öteki kalçaya iner
    const b = u * TAU * 1.15;
    const sw = Math.sin(b);
    reset(rig, 0.13 * sw, 0.88 - 0.06 * Math.abs(Math.cos(b)), 0);
    turn(rig, 'hips', Z, 0.13 * sw);
    turn(rig, 'hips', Y, 0.3 * sw);
    turn(rig, 'spine', Z, -0.2 * sw);
    turn(rig, 'chest', Y, -0.4 * sw);
    feet(rig, 0.23, [0.05 * sw, -0.05 * sw], [0.13 * Math.max(0, -sw), 0.13 * Math.max(0, sw)]);
    SIDES.forEach((h, i) => {
      const up = smooth(-0.8, 0.8, i ? sw : -sw);
      reach(rig, h, lerp(0.26, 0.2, up), lerp(-0.3, 0.46, up), lerp(0.24, 0.1, up), [1, -0.5, -0.4]);
    });
  },
  bebek(rig, u) {
    // Kucağında bebek sallar
    const sw = Math.sin(u * TAU * 0.95);
    reset(rig, 0.1 * sw, 0.89 - 0.02 * Math.abs(sw), 0);
    turn(rig, 'spine', Z, -0.14 * sw);
    turn(rig, 'chest', Y, 0.3 * sw);
    turn(rig, 'neck', X, 0.25);
    feet(rig, 0.24);
    reach(rig, 'L', -0.2, -0.24, 0.3, [1, -0.7, -0.1]);
    reach(rig, 'R', -0.16, -0.31, 0.25, [1, -0.7, -0.1]);
  },
  kurek(rig, u) {
    // Yere oturur, takımla birlikte kürek çeker
    const pull = 0.5 - 0.5 * Math.cos(u * TAU * 0.95);
    reset(rig, 0, 0.16, 0);
    turn(rig, 'hips', X, lerp(0, -0.35, pull));
    turn(rig, 'spine', X, lerp(0.35, -0.05, pull));
    turn(rig, 'chest', X, lerp(0.2, 0, pull));
    rig.fk();
    for (const s of SIDES) {
      const g = s === 'L' ? 1 : -1;
      // Topuk çimde, ayak ucu yukarıda
      rig.leg(s, V(g * 0.2, rig.sole + 0.02, lerp(0.76, 0.82, pull)), V(g * 0.3, 1, 0.2), -0.4);
      reach(rig, s, lerp(-0.08, 0.06, pull), lerp(-0.12, -0.22, pull), lerp(0.5, 0.16, pull), [1, -0.5, -0.5]);
    }
  },
  kulak(rig, u) {
    // "Duyamıyorum": elini kulağına götürüp tribüne eğilir, sonra öteki yana
    const k = smooth(0.95, 1.25, u);
    const lean = lerp(-1, 1, k);
    const nod = 0.04 * Math.sin(u * 8);
    reset(rig, 0.08 * lean, 0.88, 0.02);
    turn(rig, 'spine', X, 0.12);
    turn(rig, 'spine', Z, -(0.2 + nod) * lean);
    turn(rig, 'chest', Y, -0.35 * lean);
    turn(rig, 'neck', Z, -0.18 * lean);
    feet(rig, 0.26, [0.1 * lean, -0.1 * lean]);
    SIDES.forEach((h, i) => {
      const ear = i ? 1 - k : k;
      reach(rig, h, lerp(0.24, 0.02, ear), lerp(-0.4, 0.2, ear), lerp(0.12, 0.06, ear), [1, lerp(-0.4, 0.2, ear), lerp(-0.8, 0.1, ear)]);
    });
  },
  kalp(rig, u) {
    // Kollarıyla başının üstünde kalp yapar, iki yana salınır
    const sw = Math.sin(u * TAU * 0.8);
    reset(rig, 0.07 * sw, 0.9, 0);
    turn(rig, 'spine', Z, -0.1 * sw);
    feet(rig, 0.2);
    const up = smooth(0, 0.35, u + 0.2);
    for (const h of SIDES) reach(rig, h, lerp(0.2, -0.115, up), lerp(-0.1, 0.36, up), lerp(0.2, 0.04, up), [1, 0.25, 0]);
  },
  heykel(rig, u) {
    // Kollarını kavuşturur, çenesini kaldırır, kıpırdamadan durur; en sonda başıyla selam verir
    const nod = Math.sin(Math.PI * clamp((u - 1.35) / 0.45, 0, 1));
    reset(rig, 0, 0.9, 0);
    turn(rig, 'spine', X, -0.08);
    turn(rig, 'neck', X, -0.16 + 0.4 * nod);
    feet(rig, 0.25);
    reach(rig, 'L', -0.27, -0.19, 0.2, [1, -0.6, 0.1]);
    reach(rig, 'R', -0.25, -0.24, 0.25, [1, -0.6, 0.1]);
  },
};

/** Golcünün s anındaki duruşu; yer: başlangıç, yön: +z. Dönen değer ek dönüş (rad); 0 değilse gövde havada döner. */
export function partyPose(rig: Rig, temp: Rig, kind: Party, s: number): number {
  const { act, ease } = ACTS[kind];
  const { v, p } = partyRun(kind, s);
  const u = s - act;
  gait(rig, p, v);
  const wing = kind === 'ucak' ? smooth(0.15, 0.45, s) : 0;
  if (wing) {
    // Kollar kanat olur, gövde sağa sola yatar
    const stop = smooth(0.2, 0.7, u);
    if (u > 0) {
      stand(temp, 0.6, 0.06 + 0.04 * Math.sin(s * 9));
      rig.blend(temp, smooth(0.25, 0.7, u));
      rig.fk();
    }
    rig.turn('spine', Z, Math.sin(s * 4.6) * 0.42 * wing * (1 - stop));
    for (const h of SIDES) reach(rig, h, 0.52, 0.03 + 0.25 * stop, -0.05, [0, -0.6, -1], wing);
    return 0;
  }
  // Koşarken bir yumruğunu havada sallar
  reach(rig, 'R', 0.14, 0.42 + 0.07 * Math.sin(s * 9), 0.12, [1, -0.2, -0.4], smooth(0.1, 0.35, s) * (1 - smooth(-0.15, 0.1, u)));
  if (u <= 0) return 0;
  POSE[kind]!(temp, u, 0);
  rig.blend(temp, ease ? smooth(0, ease, u) : 1 - smooth(0.5, 3.4, v));
  rig.fk();
  if (kind === 'takla' && u < FLIP) {
    rig.local[0]!.premultiply(q.setFromAxisAngle(X, TAU * smooth(-0.12, 1.06, u / FLIP)));
    rig.fk();
    return 1e-6;
  }
  lift(rig);
  return kind === 'sicrama' && u < AIR ? TAU * smooth(0.02, 0.98, u / AIR) : 0;
}

/** Arkadaşlarının golcüyle aynı anda yaptığı hareket */
export function matePose(rig: Rig, kind: Party, s: number, who = 1): void {
  POSE[kind]!(rig, Math.max(0, s - ACTS[kind].act), who);
}

const dip = (kind: Party, s: number): number => (kind === 'guller' ? bottom((s - DANCE_AT) / DANCE) : kind === 'kolbasti' ? crouch(s - DANCE_AT) : 0);
/** Hilaldeki arkadaşın golcüye dönüklüğü, rad: çömelince iyice ona dönerler */
export const turnIn = (kind: Party, s: number, rank: number): number => (kind === 'guller' ? 0.4 + 0.55 * dip(kind, s) : 0.12 + 0.6 * dip(kind, s)) * (rank < 2 ? 1 : 0.6);
/** Oyunun dibinde golcüye mi bakıyorlar */
export const facing = (kind: Party, s: number): boolean => dip(kind, s) > 0.5;

export type Beat = 'dum' | 'tek' | 'kasik' | 'alkis' | 'vur';
/** Yöre oyunlarının davul, kaşık ve alkışı; saniyeler golden sonra */
export const BEATS: Record<Dance, [at: number, beat: Beat][]> = {
  guller: ([
    [0, 'dum'], [0.2, 'kasik'], [0.3, 'kasik'], [0.4, 'tek'], [0.6, 'dum'], [0.7, 'kasik'], [0.8, 'kasik'], [0.9, 'tek'], [1, 'dum'], [1.1, 'kasik'], [1.2, 'kasik'], [1.3, 'tek'], [1.4, 'dum'],
    [1.6, 'alkis'], [1.7, 'kasik'], [1.8, 'alkis'], [1.9, 'kasik'], [2, 'dum'], [2, 'alkis'], [2.1, 'kasik'], [2.2, 'kasik'], [2.3, 'tek'], [2.4, 'dum'], [2.5, 'kasik'], [2.6, 'kasik'], [2.8, 'vur'],
  ] as [number, Beat][]).map(([t, b]) => [DANCE_AT + t * DANCE, b]),
  // Kolbastı: hızlı davul, dipte dize vurma ve alkış, sıçrarken susar, inişte patlar
  kolbasti: ([
    [-0.3, 'tek'], [-0.15, 'tek'], [0, 'dum'], [0.1, 'tek'], [0.2, 'dum'], [0.3, 'tek'], [0.4, 'dum'], [0.5, 'tek'],
    [0.6, 'dum'], [0.7125, 'tek'], [0.7688, 'tek'], [0.825, 'dum'], [0.9375, 'tek'], [1.05, 'dum'], [1.1625, 'tek'], [1.2188, 'tek'], [1.275, 'dum'], [1.3875, 'tek'],
    [1.5, 'dum'], [1.5875, 'tek'], [1.675, 'alkis'], [1.7625, 'tek'], [1.85, 'dum'], [1.9375, 'tek'], [2.025, 'alkis'], [2.08, 'tek'], [2.14, 'tek'], [2.2, 'dum'], [LEAP + HANG, 'vur'],
  ] as [number, Beat][]).map(([t, b]) => [DANCE_AT + t, b]),
};
export const danceOf = (kind: Party | null): Dance | null => (kind === 'guller' || kind === 'kolbasti' ? kind : null);

export type Cheer = 'zipla' | 'adim' | 'diz';

/** Golcünün çevresindeki arkadaşın gövdesi ve bacakları; kollarını arms verir. Dönen: tabanların yerden yüksekliği, m */
export function cheer(rig: Rig, how: Cheer, clock: number): number {
  let up = 0;
  if (how === 'zipla') {
    // Çömelip iki ayağıyla sıçrar, havada dizlerini biraz çeker, yaylanarak iner
    const T = 0.36;
    const c = clock % 0.7;
    const air = c < T ? c / T : 0;
    const sq = c < T ? 0 : Math.sin(Math.PI * clamp((c - T) / (0.7 - T), 0, 1));
    up = 4.9 * T * T * air * (1 - air);
    const pull = 0.09 * Math.sin(Math.PI * air);
    reset(rig, 0, 0.91 + up - 0.1 * sq, -0.04 * sq);
    turn(rig, 'hips', X, 0.16 * sq);
    turn(rig, 'spine', X, 0.12 * sq);
    turn(rig, 'neck', X, -0.2 * sq);
    feet(rig, 0.17, [0.05 - pull * 0.6, -0.05 - pull], [up + pull, up + pull * 1.3]);
  } else if (how === 'adim') {
    // Alkışlarken ağırlığını bir ayağından ötekine verir, boşta kalan ayak kalkıp basar
    const sw = Math.sin(clock * 5.2);
    reset(rig, 0.09 * sw, 0.905 - 0.03 * (1 - Math.abs(sw)), 0);
    turn(rig, 'hips', Z, 0.05 * sw);
    turn(rig, 'hips', Y, 0.12 * sw);
    turn(rig, 'spine', Z, -0.08 * sw);
    feet(rig, 0.2, [0.03 * sw, -0.03 * sw], [0.1 * Math.max(0, -sw), 0.1 * Math.max(0, sw)]);
  } else {
    // Olduğu yerde dizlerini sırayla karnına çeker
    const sw = Math.sin(clock * 8.5);
    const lift = (x: number) => 0.3 * smooth(0.05, 1, x);
    reset(rig, 0.05 * sw, 0.9 - 0.03 * (1 - Math.abs(sw)), 0);
    turn(rig, 'hips', Y, 0.12 * sw);
    turn(rig, 'spine', Y, -0.18 * sw);
    const [l, r] = [lift(-sw), lift(sw)];
    feet(rig, 0.13, [0.35 * l, 0.35 * r], [l, r]);
  }
  rig.fk();
  for (const s of SIDES) reach(rig, s, 0.1, -0.44, 0.12, [0.3, -0.2, -1]);
  return up;
}

/** Arkadaşların toplanma yeri: halkada hep arkada ve yanlarda, kamerayla golcünün arasına girmezler. side: golcünün solu +1, sağı -1, tam arkası 0 */
export function gatherAt(star: { x: number; z: number; yaw: number }, kind: Party, i: number): { x: number; z: number; side: number } {
  const { team } = ACTS[kind];
  const n = i + 1;
  let side = 0;
  let back = 0;
  if (team === 'hilal') {
    // Yarım ay: ikisi golcünün iki yanında, ötekiler aralarda ve daha geride
    side = (i % 2 ? -1 : 1) * (i < 2 ? 1.3 : 0.68);
    back = i < 2 ? 0.7 : 1.3;
  } else if (team === 'arka') back = 0.88 * n;
  else if (team === 'yan') {
    side = (i % 2 ? 1 : -1) * 1.05 * Math.ceil(n / 2);
    back = 0.12 * n;
  } else {
    // Golcünün iki omzunun gerisinde, içine girmeden
    const a = [0.95, -1.05, 1.5, -0.35][i % 4]!;
    const r = kind === 'gobek' ? 1.75 : [1.2, 1.2, 1.6, 1.7][i % 4]!;
    side = -Math.sin(a) * r;
    back = Math.cos(a) * r;
  }
  const c = Math.cos(star.yaw);
  const k = Math.sin(star.yaw);
  return { x: star.x + side * c - back * k, z: star.z - side * k - back * c, side: Math.sign(side) };
}

/** Hepsi görülmeden hiçbiri yinelenmez (yöre oyunları dışında); yeni tur bir öncekinin sonuncusuyla başlamaz. */
export class Deck {
  private left: Party[] = [];
  private last: Party | null = null;

  constructor(private readonly random: () => number = Math.random) {}

  get next(): Party {
    if (!this.left.length) {
      this.left = PARTIES.filter((k) => !danceOf(k));
      for (let i = this.left.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [this.left[i], this.left[j]] = [this.left[j]!, this.left[i]!];
      }
      if (this.left[0] === this.last) this.left.push(this.left.shift()!);
      // Yöre oyunlarının her biri turda iki kez oynanır: ikisi başlarda, ikisi sonlara doğru, hiç art arda değil
      for (const at of [1, 9]) {
        const two: Dance[] = this.random() < 0.5 ? ['guller', 'kolbasti'] : ['kolbasti', 'guller'];
        two.forEach((k, i) => this.left.splice(at + 3 * i + Math.floor(this.random() * 1.99), 0, k));
      }
    }
    return this.left[0]!;
  }

  /** Sıradaki sevinç ekranda görüldü */
  shown(): void {
    this.last = this.next;
    this.left.shift();
  }
}
