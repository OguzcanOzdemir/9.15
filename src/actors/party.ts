import { Quaternion, Vector3 } from 'three';
import { clamp, lerp, smooth } from '../physics/vec';
import { grow, LEGENDS, START, type Legend } from './efsane';
import { bump, feet, gait, kneel, lift, put, reach, reset, SIDES, stand, strides, tiptoe, turn } from './moves';
import { Rig } from './rig';
import { JOKES, sceneOf, type Joke, type Skit } from './saka';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const X = V(1, 0, 0);
const Y = V(0, 1, 0);
const Z = V(0, 0, 1);
const q = new Quaternion();
const TAU = Math.PI * 2;

export type Party = 'kayma' | 'takla' | 'dans' | 'gobek' | 'okcu' | 'bebek' | 'sicrama' | 'kulak' | 'kurek' | 'ucak' | 'kalp' | 'heykel' | Dance;
/** Takımın birlikte oynadığı sahneler (yöre oyunları, balık avı, krampon parlatma): ritmi, spiker sözü ve sırası ayrıdır */
export type Dance = 'guller' | 'kolbasti' | 'topal' | 'halay' | 'balik' | 'krampon' | Skit;

/** Golcüye bakan kamera. a: önden yana açı, orbit: saniyede dönüş (rad), wide: yan yana dizilen takım sığsın */
export interface PartyCam {
  a: number;
  far: number;
  y: number;
  orbit: number;
  wide?: boolean;
  /** Yatay ekranda takımın soldaki yazıların altında kalmaması için sağa kayması, m */
  aside?: number;
  /** from ile to arasında kamera far kadar uzaklaşır, up kadar yukarı bakar */
  zoom?: { from: number; to: number; far: number; up: number };
  /** Golcü sıranın ucundaysa bakışın onun soluna, sıranın ortasına kayması, m */
  mid?: number;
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
  team: 'halka' | 'yan' | 'arka' | 'hilal' | 'sira' | 'sahne';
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
const DANCE_AT = START;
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
    cam: { a: 0.16, far: 6.2, y: 1.15, orbit: 0, wide: true, aside: 0.7, dip: { from: DANCE_AT + 1.0 * DANCE, to: DANCE_AT + 2.1 * DANCE, y: 0.55, far: 1.5 } },
  },
  kolbasti: {
    act: 0.6, stop: 0.6, team: 'hilal', look: 0.75, extra: 1.6,
    cam: { a: 0.16, far: 6.2, y: 1.1, orbit: 0, wide: true, aside: 0.7, dip: { from: DANCE_AT + 1.9, to: DANCE_AT + 2.55, y: 0.35, far: 1.2 } },
  },
  topal: {
    act: 0.6, stop: 0.6, team: 'hilal', look: 0.75, extra: 1.6,
    cam: { a: 0.24, far: 6.2, y: 1.05, orbit: 0, wide: true, aside: 0.7, dip: { from: DANCE_AT + 0.4, to: DANCE_AT + 2.2, y: 0.2, far: 0.7 } },
  },
  halay: {
    act: 0.6, stop: 0.6, team: 'sira', look: 0.7, extra: 1.6,
    cam: { a: 0.2, far: 6.1, y: 1.15, orbit: 0, wide: true, aside: 0.7, mid: 0.8, dip: { from: DANCE_AT + 1.7, to: DANCE_AT + 2.4, y: 0.3, far: 0.8 } },
  },
  balik: {
    act: 0.6, stop: 0.6, team: 'sahne', look: 0.5, extra: 2.2,
    cam: { a: 0.12, far: 6, y: 1.15, orbit: 0, wide: true, aside: 0.6, mid: 0.85, dip: { from: DANCE_AT + 2.3, to: DANCE_AT + 3.4, y: 0.25, far: 0.7 } },
  },
  ...Object.fromEntries(Object.entries(LEGENDS).map(([k, l]) => [k, { act: 0.6, stop: 0.6, team: 'sahne', extra: 2.2, look: l.look, cam: l.cam }])) as unknown as Record<Legend, Act>,
  ...Object.fromEntries(Object.entries(JOKES).map(([k, l]) => [k, { act: 0.6, stop: 0.6, team: 'sahne', extra: 1.7, look: l.look, cam: l.cam, drag: l.drag }])) as unknown as Record<Joke, Act>,
  krampon: {
    act: 0.6, stop: 0.6, team: 'sahne', look: 0.45, extra: 2.2,
    cam: { a: 0.1, far: 5.6, y: 1.05, orbit: 0, wide: true, aside: 0.4, mid: 0.4, dip: { from: DANCE_AT + 0.7, to: DANCE_AT + 2.7, y: 0.4, far: 1.7 } },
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

/** Oyunun dibindeki an, 0..1 */
const bottom = (d: number): number => smooth(1.32, 1.5, d) * (1 - smooth(1.98, 2.14, d));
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
  const k = down * (who % 2 ? 0.96 : 1);
  reset(rig, 0, 0.91 - 0.55 * k - 0.03 * end, -0.07 * k + 0.08 * end);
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
    const heel = 0.11 * Math.max(0, k);
    const y = rig.sole + heel + (right ? 0.2 * step + 0.012 * end : 0);
    rig.leg(s, V(g * (0.19 + 0.02 * k), y, g * 0.03 + (right ? 0.36 * smooth(2.56, 2.79, d) : -0.06 * end)), V(g * (0.12 + 0.45 * k), 0.1, 1), 0.8 * Math.max(0, k) + (right ? 0.35 * step - 0.3 * end : 0));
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

const crouch = (d: number): number => smooth(1.96, 2.12, d) * (1 - smooth(2.6, 2.72, d));
/** a ile b arasında 1; kenarları yumuşak */
const span = (a: number, b: number, d: number): number => smooth(a - 0.07, a + 0.07, d) * (1 - smooth(b - 0.07, b + 0.07, d));

/** Kolbastının sıçrayışı: yerden kesildiği an ve havada kaldığı süre */
const LEAP = 2.7;
const HANG = 0.48;
/** Kolbastıda bir sekmenin süresi */
const HOP = 0.15;

/**
 * Kolbastı. Ayakları oyunun kendi temel adımlarıdır: "çift sol çift sağ" sekme ve ayağı yere basıp geriye süren "yürüme".
 * Saniyeler: 0 omuz atarak seker, 0.6 yürürken yüzer, 1.2 ağ atar, 1.6 ağı çeker, 2.05 çömelip dize vurur ve alkışlar, 2.7 sıçrar, 3.18 yere basıp yumruğunu kaldırır.
 */
function kolbasti(rig: Rig, u: number, who: number): void {
  const raw = u + ACTS.kolbasti.act - DANCE_AT;
  // Yandakiler bir iki kare geriden gelir; sıçrayış ve bitiş hep birliktedir
  const d = raw - [0, 0.03, 0.017, 0.035, 0.025][who]! * (1 - smooth(2.1, 2.6, raw));
  const low = crouch(d);
  const swim = span(0.6, 1.2, d);
  const cast = span(1.2, 1.6, d);
  const pull = span(1.6, 2.02, d);
  const skip = smooth(-0.35, -0.1, d) * (1 - smooth(0.5, 0.64, d)) + cast;
  const drag = swim + pull;
  const air = clamp((d - LEAP) / HANG, 0, 1);
  const up = 4.9 * HANG * HANG * air * (1 - air);
  const end = smooth(LEAP + HANG - 0.14, LEAP + HANG, d);
  const land = d - LEAP - HANG;
  const squash = smooth(0, 0.07, land) * (1 - smooth(0.1, 0.34, land));
  const load = bump(LEAP - 0.14, LEAP + 0.05, d);

  // Çift sol çift sağ: iki sekme bir ayakta, iki sekme ötekinde. left: ağırlığın sol ayaktaki payı
  const h = (d + 0.6) / HOP;
  const left = clamp(0.5 + 1.5 * Math.sin((h * TAU) / 4), 0, 1);
  const lean = left * 2 - 1;
  const f = h % 1;
  const spring = 0.055 * skip * 4 * f * (1 - f);
  const jig = 0.022 * drag * Math.abs(Math.sin(h * Math.PI));
  const throwing = smooth(1.36, 1.5, d);
  const slap = ((d - 2.1) / 0.35) * TAU;

  reset(
    rig, 0.08 * lean * skip,
    0.9 - 0.07 * skip - 0.09 * drag - 0.42 * low - 0.06 * load - 0.15 * squash - 0.025 * end + up + spring + jig + 0.03 * low * Math.abs(Math.sin(slap)),
    -0.05 * drag - 0.08 * low,
  );
  const bow = 0.2 * skip + 0.36 * swim + 0.12 * pull + (who ? 0.36 : 0.12) * low + 0.16 * squash - 0.1 * end * (1 - squash);
  const stroke = ((d - 0.6) / 0.4) * TAU;
  const haul = ((d - 1.6) / 0.28) * TAU;
  const twist = 0.55 * lean * skip * (1 - cast) - 0.32 * Math.cos(stroke) * swim + lerp(-0.6, 0.35, throwing) * cast - 0.3 * Math.cos(haul) * pull;
  turn(rig, 'hips', X, 0.4 * bow);
  turn(rig, 'hips', Y, 0.35 * twist);
  turn(rig, 'hips', Z, -0.07 * lean * skip);
  turn(rig, 'spine', X, 0.6 * bow);
  // Bir omuz öne gelir, öteki geri gider
  turn(rig, 'chest', Y, 0.9 * twist);
  turn(rig, 'chest', X, -0.1 * end);
  turn(rig, 'neck', X, -0.55 * bow);
  turn(rig, 'neck', Y, -0.7 * twist);
  const shiver = low * (who ? 0.06 : 0.2) * Math.sin(d * TAU * 5.5);
  rig.local[Rig.id('shoulderL')]!.setFromAxisAngle(Z, shiver);
  rig.local[Rig.id('shoulderR')]!.setFromAxisAngle(Z, -shiver);
  rig.fk();

  const fly = Math.sin(Math.PI * air);
  SIDES.forEach((s, i) => {
    const g = i ? -1 : 1;
    // Sekerken boştaki ayak öne tekmeler
    const free = i ? left : 1 - left;
    const kick = skip * free;
    // Yürürken ayak yere basılı geriye sürülür, sonra dizle birlikte kalkıp öne gelir
    const c = (h / 2 + i * 0.5) % 1;
    const swing = c < 0.58 ? 0 : (c - 0.58) / 0.42;
    const slide = c < 0.58 ? lerp(0.15, -0.17, c / 0.58) : lerp(-0.17, 0.15, smooth(0, 1, swing));
    const rise = Math.sin(Math.PI * swing);
    const wide = 0.15 + 0.07 * low + 0.12 * smooth(0.5, 1, air) - 0.02 * drag;
    rig.leg(
      s,
      V(g * wide, rig.sole + 0.025 * Math.min(1, skip + drag) + spring + 0.13 * kick + 0.13 * drag * rise + 0.075 * low + 0.035 * squash + up + 0.1 * fly, g * 0.02 + 0.17 * kick + drag * slide - 0.1 * fly),
      V(g * (0.2 + 0.3 * low), 0.1, 1),
      0.17 * Math.min(1, skip + drag) + 0.12 * kick + 0.5 * drag * rise + 0.55 * low + 0.25 * squash + 0.7 * fly,
    );
  });

  const clap = 0.5 - 0.5 * Math.cos(slap);
  SIDES.forEach((s, i) => {
    const g = i ? -1 : 1;
    // Sekerken yumruklar göğsün önünde, omuzla birlikte gidip gelir
    reach(rig, s, 0.12, -0.17 - 0.05 * g * lean, 0.25 + 0.09 * g * lean, [1, -0.7, -0.6]);
    if (swim > 0) {
      const a = stroke + (i ? Math.PI : 0);
      reach(rig, s, 0.13 - 0.05 * Math.sin(a), 0.08 + 0.22 * Math.sin(a), 0.3 + 0.22 * Math.cos(a), [1, 0.1, -0.5], swim);
    }
    // Ağı sağ kalçasında toplar, savurup öne yukarı açar
    if (cast > 0) reach(rig, s, lerp(i ? 0.2 : -0.22, i ? 0.06 : 0.24, throwing), lerp(-0.3, 0.26, throwing), lerp(i ? 0.08 : 0.26, 0.42, throwing), [1, -0.5, -0.5], cast);
    // Ağı iki eliyle sırayla kendine çeker
    if (pull > 0) {
      const a = 0.5 + 0.5 * Math.cos(haul + (i ? Math.PI : 0));
      reach(rig, s, lerp(0.05, -0.04, a), lerp(-0.2, 0.06, a), lerp(0.16, 0.48, a), [1, -0.4, -0.5], pull);
    }
    if (low > 0) {
      if (!who) reach(rig, s, 0.2, 0.42 + 0.03 * Math.sin(d * TAU * 5.5), 0.06, [1, -0.3, -0.3], low);
      else {
        rig.limb('arm', s, rig.pos[Rig.id('lowerLeg' + s)]!.clone().add(V(0, 0.09, -0.03)), V(g, 0.2, -0.5), low);
        reach(rig, s, -0.15, 0.1, 0.38, [1, -0.6, 0], low * smooth(0.1, 0.9, clap));
      }
    }
    // Sıçrarken kollar aşağıdan savrulur; inince sağ yumruk göğe, sol yumruk bele
    if (d > LEAP - 0.1) {
      reach(rig, s, 0.24, lerp(-0.3, 0.3, air), 0.16, [1, -0.4, -0.4], smooth(LEAP - 0.1, LEAP + 0.1, d));
      if (i) reach(rig, s, 0.1, 0.5, 0.06, [1, -0.2, -0.2], end);
      else reach(rig, s, 0.12, -0.36, 0.16, [1, -0.2, -0.7], end);
    }
  });
  rig.fk();
}

/** Topalın sekmeye başladığı an, bir sekişin süresi ve boyu, topuğunu vurduğu an */
const LIMP = 0.3;
const LIMP_T = 0.5;
const STEP = 0.16;
const HEAL = 2.6;

/**
 * Topal oyun havası. Düğünlerde meydana çıkan tek kişinin oyunudur: golcü sağ elini bacağına, sol elini beline koyup iki zamanlı ezgiyle seker,
 * tek ayak üstünde bilerek duraksar, sonunda dimdik doğrulup topuğunu vurur. Takım çevresinde alkışla ve kaşıkla tempo tutar.
 */
function topal(rig: Rig, u: number, who: number): void {
  const d = u + ACTS.topal.act - DANCE_AT;
  if (who) return tempo(rig, d - [0, 0.03, 0.015, 0.04, 0.025][who]!, who);
  const bend = smooth(0, 0.32, d) * (1 - smooth(HEAL - 0.3, HEAL - 0.02, d));
  const p = clamp((d - LIMP) / LIMP_T, 0, 3);
  const [n, c] = [Math.floor(p), p % 1];
  const on = smooth(LIMP - 0.08, LIMP + 0.1, d) * (1 - smooth(LIMP + 3 * LIMP_T - 0.1, LIMP + 3 * LIMP_T + 0.05, d));
  // Sağ ayağa basınca gövde çöker, sol ayağın üstünde seker
  const drop = on * (0.5 + 0.5 * Math.cos(TAU * (c - 0.2)));
  const hop = on * bump(0.5, 0.88, c);
  const wait = smooth(1.76, 1.92, d) * (1 - smooth(HEAL - 0.36, HEAL - 0.2, d));
  const wobble = wait * Math.sin((d - 1.8) * TAU * 2.6);
  const end = smooth(HEAL - 0.24, HEAL, d);
  const stomp = smooth(HEAL, HEAL + 0.07, d) * (1 - smooth(HEAL + 0.1, HEAL + 0.36, d));
  const far = 3 * STEP;

  reset(rig, -0.07 * drop + 0.06 * on * (1 - drop) + 0.12 * wait + 0.03 * wobble, 0.91 - 0.04 * bend - 0.15 * drop + 0.07 * hop - 0.03 * wait - 0.02 * end - 0.08 * stomp, STEP * p - 0.08 * wait + 0.07 * end);
  turn(rig, 'hips', X, 0.32 * bend * (1 - 0.6 * wait));
  turn(rig, 'hips', Z, 0.22 * drop - 0.1 * on * (1 - drop) - 0.07 * wait + 0.05 * wobble);
  turn(rig, 'spine', X, (0.26 + 0.14 * drop) * bend * (1 - 0.7 * wait) - 0.06 * end);
  turn(rig, 'spine', Z, -0.05 * drop + 0.16 * wobble);
  turn(rig, 'chest', Y, (-0.22 * drop + 0.12 * on) * bend);
  turn(rig, 'chest', X, -0.08 * end);
  turn(rig, 'neck', X, -0.5 * bend * (1 - 0.6 * wait));
  rig.fk();

  // Basan ayak çimde yerinden oynamaz; kalkan ayak bir sonraki yerine gider
  const swingR = c < 0.42 ? 0 : (c - 0.42) / 0.58;
  const swingL = c < 0.4 ? c / 0.4 : 1;
  const right = Math.min(far, STEP * (n + smooth(0, 1, swingR)));
  const left = p ? lerp(n ? STEP * (n - 0.5) : 0, STEP * (n + 0.5), smooth(0, 1, swingL)) : 0;
  const lifted = on * Math.sin(Math.PI * swingR);
  rig.leg('L', V(0.15, rig.sole + 0.035 * drop + (0.018 + 0.036 * stomp) * end + 0.07 * hop + 0.09 * on * Math.sin(Math.PI * swingL), Math.min(left, far) - 0.02), V(0.2, 0.1, 1), 0.2 * hop + 0.25 * drop + (0.12 + 0.25 * stomp) * end + 0.45 * on * Math.sin(Math.PI * swingL));
  rig.leg(
    'R', V(-0.15 - 0.05 * wait - 0.03 * end, rig.sole + 0.05 * drop + 0.2 * lifted + 0.24 * wait * (1 - end) + 0.1 * bump(HEAL - 0.24, HEAL, d), right + 0.03 + 0.12 * wait * (1 - end) + 0.24 * end),
    V(-0.35, 0.1, 1), 0.36 * drop + 0.5 * lifted + 0.55 * wait * (1 - end) - 0.12 * end * (1 - stomp),
  );

  // Sağ el bacağın üstünde, sol el belde; son sekişte sol eliyle parmak şıklatır
  reach(rig, 'R', 0.12, -0.4, 0.16, [1, -0.2, -0.8]);
  reach(rig, 'L', 0.1, -0.42, 0.06, [1, 0.1, -0.7]);
  const thigh = rig.pos[Rig.id('upperLegR')]!.clone().lerp(rig.pos[Rig.id('lowerLegR')]!, 0.66).add(V(-0.06, 0.13, 0.08));
  rig.limb('arm', 'R', thigh, V(-1, 0.1, -0.5), bend * (1 - wait));
  const snap = Math.sin(d * TAU * 2);
  reach(rig, 'L', 0.2, 0.3 + 0.03 * snap, 0.16, [1, -0.5, -0.2], smooth(LIMP + 0.9, LIMP + 1.1, d) * (1 - wait));
  for (const s of SIDES) {
    const g = s === 'L' ? 1 : -1;
    // Tek ayakta kollarıyla denge arar, doğrulunca ikisini de açıp kaldırır
    reach(rig, s, 0.44, 0.02 + 0.16 * g * wobble, 0.12, [0.4, -0.7, -0.6], wait);
    reach(rig, s, 0.3, 0.38 + 0.02 * Math.sin(d * 9), 0.05, [1, -0.4, -0.3], end);
  }
  rig.fk();
}

/** Meydandakine tempo tutar: tekler kaşık çalar, çiftler alkışlar; bitişte hepsi kollarını açar */
function tempo(rig: Rig, d: number, who: number): void {
  const t = (d - LIMP) / LIMP_T;
  const go = smooth(-0.3, 0.1, d);
  const end = smooth(HEAL - 0.24, HEAL, d);
  const sw = Math.sin(t * Math.PI) * go * (1 - end);
  const beat = Math.abs(Math.sin(t * Math.PI));
  reset(rig, 0.05 * sw, 0.9 - 0.045 * go * beat * (1 - end) - 0.02 * end - 0.05 * bump(HEAL, HEAL + 0.3, d), 0);
  turn(rig, 'hips', Z, 0.05 * sw);
  turn(rig, 'spine', Z, -0.07 * sw);
  turn(rig, 'spine', X, 0.05 * go - 0.08 * end);
  feet(rig, 0.19, [0.03, -0.03 + 0.12 * end], [0.07 * Math.max(0, -sw), 0.07 * Math.max(0, sw) + 0.09 * bump(HEAL - 0.24, HEAL, d)]);
  // Alkış, davulun iki vuruşunun arasına düşer
  const apart = 0.5 - 0.5 * Math.cos((t - 0.5) * TAU);
  const snap = Math.sin(t * TAU * 2);
  for (const s of SIDES) {
    const g = s === 'L' ? 1 : -1;
    if (who % 2) reach(rig, s, 0.17, 0.2 + 0.03 * g * snap, 0.18, [1, -0.5, -0.15]);
    else reach(rig, s, -0.15 + 0.15 * apart, 0.03, 0.34, [1, -0.8, 0]);
    reach(rig, s, 0.3, 0.38, 0.05, [1, -0.4, -0.3], end);
    if (who % 2 === 0) continue;
    const hand = Rig.id('hand' + s);
    rig.local[hand]!.setFromAxisAngle(rig.offset[hand]!.clone().normalize(), g * 0.7 * snap * (1 - end));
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
/** Halayda bir adımın süresi, yan yana iki kişinin arası, sıçrayış ve sondaki ayak vuruşu */
const PACE = 0.26;
const NEXT = 0.64;
const HOPS = 2.6;
const STAMP = 2.9;

/** Zamanla değişen yer: anahtarlar arasında yumuşak geçer */
function track(keys: readonly (readonly number[])[], d: number, i: number): number {
  let n = keys.findIndex((k) => k[0]! > d);
  if (n < 0) n = keys.length;
  const [a, b] = [keys[Math.max(0, n - 1)]!, keys[Math.min(keys.length - 1, n)]!];
  return lerp(a[i]!, b[i]!, b[0]! > a[0]! ? smooth(a[0]!, b[0]!, d) : 1);
}
/** Ayakların yazısı: an, yana, öne, yukarı. Sağa üç adım, sol ayak öne; geri basış, sağ ayak öne; yan yana */
const HALAY = {
  R: [[-0.26, -0.14, 0, 0], [0, -0.34, 0, 0], [0.28, -0.34, 0, 0], [0.52, -0.5, 0, 0], [1.06, -0.5, 0, 0], [1.3, -0.26, 0.42, 0.32], [1.56, -0.42, 0, 0], [2.62, -0.42, 0, 0], [STAMP, -0.44, 0.12, 0]],
  L: [[0.02, 0.14, 0, 0], [0.26, -0.13, 0.05, 0], [0.54, -0.13, 0.05, 0], [0.78, -0.32, 0.42, 0.32], [1.04, -0.12, 0, 0], [2.62, -0.12, 0, 0], [STAMP, -0.11, -0.03, 0]],
  body: [[-0.26, 0], [0, -0.13], [0.26, -0.25], [0.52, -0.4], [0.78, -0.44], [1.04, -0.2], [1.3, -0.16], [1.56, -0.27]],
} as const;

/**
 * Halay. Golcü sağ uçta halay başıdır, mendil sallar; ötekiler onun soluna dizilip serçe parmaktan tutuşur.
 * Saniyeler: 0 üç adım ve ayak kaldırma, 1.56 omuz omuza iki kez çöküp kalkar, 2.6 hep birlikte sıçrar, 2.9 yere basıp tutuştukları elleri göğe kaldırır.
 * Kimse geriden gelmez: eller iki oyuncunun ortasındaki noktada buluşur. tail: sıranın sonuncusu
 */
function halay(rig: Rig, u: number, who: number, tail = false): void {
  const d = u + ACTS.halay.act - DANCE_AT;
  const x = track(HALAY.body, d, 1);
  const go = smooth(-0.3, 0, d);
  const step = go * (1 - smooth(1.4, 1.6, d));
  const beat = 0.5 + 0.5 * Math.cos((d / PACE) * TAU);
  const k = 0.66 * (smooth(1.58, 1.84, d) - smooth(2.34, 2.56, d)) - 0.3 * bump(1.88, 2.2, d) + 0.22 * bump(2.46, 2.66, d) + 0.24 * bump(STAMP - 0.01, STAMP + 0.26, d);
  const air = clamp((d - HOPS) / (STAMP - HOPS), 0, 1);
  const up = 0.6 * air * (1 - air);
  const end = smooth(HOPS, STAMP, d);
  const sway = Math.sin((d / PACE) * Math.PI) * step;
  const huddle = smooth(1.44, 1.68, d) * (1 - smooth(2.44, 2.66, d));
  reset(rig, x, 0.905 - (0.012 + 0.036 * beat) * step - 0.5 * k - 0.02 * end + up, -0.06 * k + 0.03 * end);
  turn(rig, 'hips', Z, 0.035 * sway);
  turn(rig, 'hips', Y, 0.09 * sway);
  turn(rig, 'hips', X, 0.08 * k);
  turn(rig, 'spine', X, 0.05 * step + 0.06 * k - 0.07 * end);
  turn(rig, 'spine', Y, -0.12 * sway);
  // Herkes başını kendince sallar, sıra kopya gibi durmaz
  turn(rig, 'neck', Z, 0.06 * Math.sin((d / PACE) * Math.PI + who * 1.3) * go * (1 - end));
  rig.fk();
  for (const s of SIDES) {
    const g = s === 'L' ? 1 : -1;
    const [fx, fz, fy] = [1, 2, 3].map((i) => track(HALAY[s], d, i)) as [number, number, number];
    // Yer değiştiren ayak çime sürtmez; öne kalkan ayağın ucu hafif aşağı bakar
    const move = HALAY[s].reduce((a, key, n, all) => {
      const next = all[n + 1];
      return next && next[3] === 0 && key[3] === 0 && next[0] < HOPS && Math.hypot(next[1] - key[1], next[2] - key[2]) > 0.05 ? a + bump(key[0], next[0], d) : a;
    }, 0);
    const bent = Math.max(0, k);
    rig.leg(s, V(fx, rig.sole + fy + 0.07 * move + up + 0.1 * bent, fz), V(g * (0.14 + 0.2 * bent), 0.1, 1), 0.35 * move + 0.7 * fy + 0.75 * bent + 1.6 * up);
  }

  const pump = Math.cos((d / PACE) * Math.PI);
  for (const s of SIDES) {
    const g = s === 'L' ? 1 : -1;
    if (who === 0 && s === 'R') {
      // Mendil başının üstünde döner
      const w = d * TAU * 1.9;
      reach(rig, s, 0.2 + 0.14 * Math.sin(w), 0.46 + 0.05 * Math.cos(w) * go, 0.12 + 0.1 * Math.cos(w), [1, -0.3, -0.3]);
      continue;
    }
    if (tail && s === 'L') {
      // Sonuncunun boştaki eli belinde, bitişte havada
      reach(rig, s, 0.1, -0.42, 0.06, [1, 0.1, -0.7]);
      reach(rig, s, 0.24, 0.44, 0.06, [1, -0.3, -0.3], end);
      continue;
    }
    // Tutuşan parmaklar iki oyuncunun tam ortasında, bilekler bir el boyu geride; adımla ileri geri gider
    const between = x + g * (NEXT / 2 - 0.075);
    rig.limb('arm', s, V(between + g * 0.045, 1.31 + 0.05 * pump * step, 0.27 + 0.07 * pump * step), V(-g * 0.12, -1, -0.15));
    if (huddle > 0) {
      const top = rig.pos[Rig.id('upperArm' + s)]!;
      rig.limb('arm', s, V(top.x + g * 0.31, top.y + (g > 0 ? 0.1 : 0.05), top.z - (g > 0 ? 0.05 : 0.11)), V(g * 0.4, -0.5, -0.8), huddle);
    }
    if (end > 0) rig.limb('arm', s, V(between + g * 0.04, 1.93 - 0.5 * k + up, 0.1), V(g * 0.4, 0, 1), end);
  }
  rig.fk();
}

/** Balık avı: oltanın atıldığı, balığın takıldığı, çekilip yere serildiği ve boyunun gösterildiği an; bir çekişin süresi */
const CAST = 0.55;
const BITE = 1.1;
const LAND = 2.85;
const SHOW = 3.55;
const TUG = 0.4;
/** Sahnelerde oyuncuların golcünün soluna ve arkasına uzaklığı. Balık: oltadaki, golcüyü belinden tutan, arkadaki iki hamsi. Krampon: boyacı ve üç seyirci */
const SPOTS: Partial<Record<Party, readonly (readonly [number, number])[]>> = {
  balik: [[2.5, 0.05], [-0.62, 0.26], [1, 1.35], [1.66, 1.35]],
  krampon: [[1, -0.35], [-0.55, 0.75], [1.25, 0.85], [0.35, 1.15]],
  ...(Object.fromEntries([...Object.entries(LEGENDS), ...Object.entries(JOKES)].map(([k, l]) => [k, l.spots])) as object),
};
const fight = (d: number): number => smooth(BITE, BITE + 0.15, d) * (1 - smooth(2.2, 2.4, d));
/** Çekişin gücü, 0..1 */
const haul = (d: number): number => 0.5 - 0.5 * Math.cos(((d - BITE - 0.1) / TUG) * TAU);
const heave = (d: number): number => smooth(2.25, 2.5, d) * (1 - smooth(LAND + 0.05, LAND + 0.3, d));

/** Avın sonunda gülerek kollarını açar; omuzları kahkahayla sarsılır */
function laugh(rig: Rig, d: number, who: number): void {
  const w = smooth(LAND + 0.1, SHOW, d);
  for (const s of SIDES) reach(rig, s, 0.4, 0.1 + 0.04 * Math.sin(d * 17 + who), 0.2, [0.5, -1, -0.3], w);
}

/**
 * Balık avı. Golcü oltayı atıp makarayı sarar, balık takılınca geriye yaslanıp çeker, sonunda kameraya dönüp balığın boyunu gösterir.
 * who 1 balıktır: ağzından takılır, direnir, çöküp çimde çırpınır. 2 golcüyü belinden tutup birlikte çeker, 3 ve 4 omuz omuza kıvrılan hamsilerdir.
 */
function balik(rig: Rig, u: number, who: number, tail = false): void {
  const d = u + ACTS.balik.act - DANCE_AT;
  if (who === 1) return fish(rig, d);
  if (who > 2) return shoal(rig, d, who, who === 3 && tail);
  const pull = fight(d);
  const tug = haul(d - 0.03 * who);
  const up = heave(d - 0.03 * who);
  const show = smooth(SHOW - 0.15, SHOW + 0.15, d);
  const wind = who ? 0 : smooth(-0.15, 0.28, d) * (1 - smooth(CAST - 0.14, CAST + 0.02, d));
  const bite = bump(BITE - 0.05, BITE + 0.25, d);
  // Balığı kucaklar gibi öne adımlayıp eğilir
  const scoop = who ? 0 : smooth(LAND + 0.05, LAND + 0.3, d) * (1 - show);
  const lean = 0.06 - 0.16 * wind + 0.1 * bump(CAST - 0.12, CAST + 0.25, d) * (who ? 0 : 1) + 0.22 * bite - pull * (0.16 + 0.2 * tug) - 0.42 * up + 0.85 * scoop - 0.1 * show;
  const low = 0.09 * pull + 0.04 * tug * pull + 0.1 * up + 0.24 * scoop;
  reset(rig, 0, 0.9 - low - 0.015 * Math.abs(Math.sin(d * 11)) * show, -0.08 * pull - 0.18 * up + 0.02 * scoop);
  turn(rig, 'hips', X, 0.4 * lean);
  turn(rig, 'spine', X, 0.35 * lean);
  turn(rig, 'chest', X, 0.25 * lean);
  turn(rig, 'neck', X, -0.5 * lean);
  turn(rig, 'chest', Y, -0.35 * wind);
  const shake = 0.08 * show * Math.sin(d * 23 + who);
  rig.local[Rig.id('shoulderL')]!.setFromAxisAngle(Z, shake);
  rig.local[Rig.id('shoulderR')]!.setFromAxisAngle(Z, -shake);
  const step = who ? 0 : bump(LAND, LAND + 0.32, d);
  const apart = lerp(0.2, 0.03, show);
  feet(rig, 0.18, [apart, -apart]);
  // Yük binince arkadaki ayağın topuğu kalkar
  tiptoe(rig, 'R', V(-0.18, rig.sole, -apart), V(-0.25, 0.1, 1), 0.55 * Math.max(pull, up, scoop), 0.1 * step + 0.05 * bump(SHOW - 0.15, SHOW + 0.15, d));
  if (who) {
    // Önce alkışlar, balık takılınca golcünün beline sarılır
    const hold = smooth(BITE - 0.05, BITE + 0.2, d) * (1 - smooth(LAND, LAND + 0.2, d));
    for (const s of SIDES) {
      reach(rig, s, -0.15 + 0.07 * (1 + Math.sin(d * 15)), 0.02, 0.32, [1, -0.8, 0]);
      reach(rig, s, -0.03, -0.32 + 0.1 * up, 0.42, [1, -0.5, -0.3], hold);
    }
    laugh(rig, d, who);
  } else {
    const reel = d * TAU * 2.4;
    const cast = smooth(CAST - 0.14, CAST + 0.06, d);
    // Kamış sağ elinde, sol el makarada döner; atarken ikisi de omzunun üstünden savrulur
    reach(rig, 'R', lerp(0.04, -0.08, cast), lerp(0.3 * wind - 0.15, -0.12 + 0.12 * tug * pull, cast), lerp(0.3 - 0.28 * wind, 0.42 - 0.1 * tug * pull, cast), [1, -0.5, -0.5]);
    reach(rig, 'L', lerp(-0.12 - 0.12 * wind, -0.06 + 0.02 * Math.cos(reel), cast), lerp(0.26 * wind - 0.25, -0.25 + 0.08 * Math.sin(reel), cast), lerp(0.3 - 0.12 * wind, 0.3 + 0.08 * Math.cos(reel), cast), [1, -0.6, -0.4]);
    for (const s of SIDES) {
      reach(rig, s, s === 'R' ? -0.06 : -0.1, s === 'R' ? 0.34 : 0.2, 0.26, [1, -0.4, -0.3], up);
      reach(rig, s, 0.12, -0.2, 0.44, [1, -0.5, 0], scoop);
      // "Bu kadardı": iki avuç birbirine bakar, arası balığın boyu
      reach(rig, s, 0.34 + 0.05 * Math.sin(d * 7), -0.02, 0.32, [0.6, -1, -0.2], show);
    }
  }
  rig.fk();
  put(rig, who ? 0 : 0.3 * smooth(LAND, LAND + 0.32, d) * (1 - show), 0, lerp(1.15, who ? 0.6 : 0.1, show));
}

/** Oltaya takılan */
function fish(rig: Rig, d: number): void {
  const pull = fight(d);
  const tug = haul(d - 0.05);
  const hook = smooth(BITE, BITE + 0.12, d);
  const kneeling = smooth(2.25, 2.5, d);
  const prone = smooth(2.46, LAND, d);
  const wag = Math.sin(d * TAU * (1.4 + 1.2 * hook));
  // Yerde iki üç kez sıçrar, sonra yavaşlar
  const tired = 1 - 0.65 * smooth(LAND + 0.4, LAND + 1.4, d);
  const flop = smooth(LAND - 0.05, LAND + 0.05, d) * Math.abs(Math.sin((d - LAND) * TAU * 1.35)) * tired;
  const lean = 0.1 + 0.25 * bump(BITE, BITE + 0.25, d) - pull * (0.34 - 0.3 * tug) + 0.5 * kneeling;
  reset(rig, 0.04 * wag * (1 - prone), lerp(0.87 - 0.1 * pull - 0.05 * pull * Math.abs(wag) - 0.3 * kneeling, 0.17 + 0.1 * flop, prone), 0.6 * prone + 0.1 * kneeling - 0.12 * pull);
  turn(rig, 'hips', X, lerp(0.4 * lean, 1.52, prone));
  turn(rig, 'hips', Y, 0.24 * wag * (1 - prone));
  turn(rig, 'spine', X, lerp(0.35 * lean, -0.12 - 0.3 * flop, prone));
  turn(rig, 'chest', X, lerp(0.25 * lean, -0.12 - 0.28 * flop, prone));
  turn(rig, 'chest', Y, -0.4 * wag * (1 - prone));
  turn(rig, 'neck', X, lerp(-0.4 * lean, -0.35 - 0.2 * flop, prone));
  const shiver = 0.16 * hook * (1 - prone) * Math.sin(d * TAU * 6);
  rig.local[Rig.id('shoulderL')]!.setFromAxisAngle(Z, shiver);
  rig.local[Rig.id('shoulderR')]!.setFromAxisAngle(Z, -shiver);
  rig.fk();
  SIDES.forEach((s, i) => {
    const g = i ? -1 : 1;
    const bent = kneeling * (1 - prone);
    rig.leg(s, V(g * 0.17, rig.sole + 0.1 * bent + 0.05 * pull * Math.max(0, g * wag), g * 0.05 + 0.1 * pull), V(g * (0.25 + 0.2 * bent), 0.1, 1), 0.7 * bent);
    // Yerde iki bacak kuyruk gibi birlikte kalkıp iner
    for (const [bone, a] of [['upperLeg', 0.12 * flop], ['lowerLeg', 0.18 + 0.75 * flop], ['foot', 0.75]] as const) rig.local[Rig.id(bone + s)]!.slerp(q.setFromAxisAngle(X, a), bone === 'foot' ? smooth(0, 0.4, prone) : prone);
  });
  rig.fk();
  const flap = Math.sin(d * TAU * 3);
  for (const s of SIDES) {
    const g = s === 'L' ? 1 : -1;
    // Kollar yüzgeçtir; takılınca sağ eliyle yanağındaki kancayı tutar
    reach(rig, s, 0.24 + 0.05 * flap, -0.3 + 0.1 * flap, 0.02, [1, 0.2, -0.6]);
    if (s === 'R') reach(rig, s, -0.1, 0.13, 0.2, [1, -0.6, 0], hook * (1 - kneeling));
    reach(rig, s, 0.3, 0.12 + 0.05 * g * flap, 0.1 - 0.14 * flop, [0.8, -0.2, -0.8], prone);
  }
  rig.fk();
  // Her çekişte biraz daha yaklaşır
  let near = 0;
  for (let n = 0; n < 3; n++) near += smooth(BITE + (n + 0.3) * TUG, BITE + (n + 0.75) * TUG, d) / 3;
  put(rig, -0.34 * near, 0.1 * near, -1.3);
  lift(rig);
}

/** Arkada omuz omuza kıvrılan hamsiler; her çekişte golcüye doğru savrulurlar */
function shoal(rig: Rig, d: number, who: number, alone: boolean): void {
  const swim = 1 - smooth(LAND, SHOW, d);
  const wave = Math.sin(d * TAU * 1.25) * swim;
  const jerk = fight(d) * haul(d) + heave(d);
  reset(rig, 0.1 * wave - 0.05 * jerk, 0.88 - 0.05 * Math.abs(wave) - 0.04 * jerk - 0.02 * Math.abs(Math.sin(d * 11)) * (1 - swim), 0);
  turn(rig, 'hips', Y, 0.3 * wave);
  turn(rig, 'hips', Z, 0.1 * wave + 0.08 * jerk);
  turn(rig, 'spine', Z, -0.2 * wave + 0.08 * jerk);
  turn(rig, 'chest', Y, -0.35 * wave);
  const shake = 0.08 * (1 - swim) * Math.sin(d * 23 + who);
  rig.local[Rig.id('shoulderL')]!.setFromAxisAngle(Z, shake);
  rig.local[Rig.id('shoulderR')]!.setFromAxisAngle(Z, -shake);
  feet(rig, 0.18, [0.03, -0.03], [0.07 * Math.max(0, -wave), 0.07 * Math.max(0, wave)]);
  const flap = Math.sin(d * TAU * 2.5 + who);
  for (const s of SIDES) {
    // İçteki kol arkadaşının omzunda, dıştaki yüzgeç
    if (!alone && (s === 'L') === (who === 3)) {
      const g = s === 'L' ? 1 : -1;
      const top = rig.pos[Rig.id('upperArm' + s)]!;
      rig.limb('arm', s, V(top.x + g * 0.33, top.y + (g > 0 ? 0.1 : 0.05), top.z - (g > 0 ? 0.05 : 0.11)), V(g * 0.4, -0.5, -0.8));
    } else reach(rig, s, 0.3 + 0.05 * flap, -0.18 + 0.12 * flap, 0.04, [1, 0.1, -0.5]);
  }
  laugh(rig, d, who);
  rig.fk();
}

/** Krampon parlatma: boyacının çöktüğü, forma ucuna geçtiği, işin bittiği ve birlikte kalktıkları an; bir fırça darbesinin süresi */
const KNELT = 0.7;
const SHIRT = 1.85;
const DONE = 2.6;
const RISE = 3.2;
const BRUSH = 0.3;
/** Golcünün gövdesinin ve boyacının dönüklüğü, uzatılan ayağın bileği (golcünün gövdesine göre) */
const SHOW_YAW = 1.05;
const SHINE_YAW = -1.25;
/** Boyacının çökerken bastığı yer */
const TOES = -0.42;
const ANKLE = V(-0.12, 0.13, 0.44);
/** Uzatılan kramponun burnu, golcünün koşu yönüne göre */
const SHOE = V(ANKLE.x, 0.17, ANKLE.z + 0.12).applyAxisAngle(Y, SHOW_YAW);

/**
 * Krampon parlatma. Golcü ayağını topuğunun üstünde uzatır, elleri belinde gururla bekler; who 1 önünde diz çöküp iki eliyle fırçalar,
 * forma ucuyla son bir kez parlatır, "tertemiz" işareti yapar ve birlikte ayağa kalkarlar. Ötekiler çevrede eğilip bakar, sonra alkışlar.
 */
function krampon(rig: Rig, u: number, who: number): void {
  const d = u + ACTS.krampon.act - DANCE_AT;
  if (who === 1) return shine(rig, d);
  const joy = smooth(RISE, RISE + 0.35, d);
  if (who) {
    const lag = d - 0.08 * who;
    const peek = smooth(0.4, 0.8, lag) * (1 - smooth(DONE, DONE + 0.35, lag));
    const sw = Math.sin(lag * 8);
    reset(rig, 0.03 * sw * (1 - peek), 0.9 - 0.13 * peek - 0.02 * Math.abs(sw) * (1 - peek), -0.1 * peek);
    turn(rig, 'hips', X, 0.4 * peek);
    turn(rig, 'spine', X, 0.3 * peek);
    turn(rig, 'neck', X, -0.2 * peek);
    feet(rig, 0.2, [0.04, -0.04]);
    for (const s of SIDES) {
      reach(rig, s, -0.15 + 0.07 * (1 + Math.sin(lag * 15)), 0.03, 0.32, [1, -0.8, 0]);
      // Eller dizlerde, pür dikkat
      rig.limb('arm', s, rig.pos[Rig.id('lowerLeg' + s)]!.clone().add(V(0, 0.12, 0.02)), V(s === 'L' ? 1 : -1, 0.2, -0.5), peek);
      reach(rig, s, 0.24, 0.42 + 0.04 * Math.sin(d * 13 + who), 0.06, [1, -0.4, -0.3], joy);
    }
    rig.fk();
    return put(rig, 0, 0, [0, 0, 0.45, -0.55, 0.05][who]! * (1 - joy));
  }
  const out = smooth(-0.1, 0.3, d) * (1 - smooth(RISE, RISE + 0.3, d));
  const proud = smooth(DONE - 0.1, DONE + 0.3, d);
  const chuckle = proud * Math.sin(d * 21);
  const tap = Math.max(0, Math.sin((d - DONE) * TAU * 2.4)) * smooth(DONE, DONE + 0.05, d) * (1 - smooth(DONE + 0.4, DONE + 0.45, d));
  reset(rig, 0.05 * out, 0.9 - 0.03 * out + 0.006 * chuckle, -0.1 * out);
  turn(rig, 'hips', X, -0.05 * out);
  turn(rig, 'spine', X, -0.05 * out - 0.07 * proud);
  turn(rig, 'chest', X, -0.05 * proud);
  turn(rig, 'neck', X, 0.2 * out * (1 - proud) - 0.2 * proud);
  rig.local[Rig.id('shoulderL')]!.setFromAxisAngle(Z, 0.07 * chuckle);
  rig.local[Rig.id('shoulderR')]!.setFromAxisAngle(Z, -0.07 * chuckle);
  rig.fk();
  rig.leg('L', V(0.15, rig.sole, -0.14 * out), V(0.3, 0.1, 1));
  // Topuk çimde, burun yukarıda; iş bitince burnunu iki kez vurup denetler
  rig.leg('R', V(lerp(-0.15, ANKLE.x, out), lerp(rig.sole, ANKLE.y - 0.02, out) + 0.14 * bump(-0.1, 0.3, d) + 0.08 * bump(RISE, RISE + 0.3, d), ANKLE.z * out), V(-0.15, 0.1, 1), -0.36 * out * (1 - tap));
  for (const s of SIDES) {
    reach(rig, s, 0.1, -0.42, 0.06, [1, 0.1, -0.7]);
    // Kalkarken boyacıyı omzundan tutup kaldırır, öteki yumruğu göğe
    if (s === 'L') reach(rig, s, 0.05, 0, 0.46, [1, -0.5, -0.3], joy);
    else reach(rig, s, 0.12, 0.46 + 0.04 * Math.sin(d * 13), 0.06, [1, -0.3, -0.2], joy);
  }
  rig.fk();
  put(rig, 0, 0, lerp(SHOW_YAW, 0.45, joy));
}

/** Kramponu parlatan */
function shine(rig: Rig, d: number): void {
  const k = smooth(0.1, KNELT, d) * (1 - smooth(RISE, RISE + 0.4, d));
  const work = smooth(KNELT - 0.2, KNELT, d) * (1 - smooth(DONE, DONE + 0.2, d));
  const cloth = smooth(SHIRT - 0.12, SHIRT + 0.06, d);
  const joy = smooth(RISE + 0.1, RISE + 0.45, d);
  const okay = smooth(DONE + 0.05, DONE + 0.25, d) * (1 - joy);
  const rub = Math.sin(((d - KNELT) / lerp(BRUSH, BRUSH * 0.6, cloth)) * Math.PI);
  const yaw = lerp(SHINE_YAW, -0.45, joy);
  // Ayak uçları yerinden oynamaz; dizler öne inerken gövde de öne gelir
  reset(rig, 0, lerp(0.9, 0.49, k) - 0.02 * work * Math.abs(rub), lerp(TOES, -0.06, k));
  const bow = 1.12 * work + 0.12 * okay + 0.35 * bump(0.1, KNELT, d);
  turn(rig, 'hips', X, 0.3 * bow);
  turn(rig, 'spine', X, 0.42 * bow);
  turn(rig, 'chest', X, 0.28 * bow);
  turn(rig, 'chest', Y, 0.16 * rub * work);
  turn(rig, 'neck', X, -0.25 * bow);
  rig.fk();
  SIDES.forEach((s, i) => {
    const g = i ? -1 : 1;
    // Kalkıp dönerken ayaklarını sırayla kaldırır
    const step = 0.09 * bump(RISE + 0.12 + 0.14 * i, RISE + 0.34 + 0.14 * i, d);
    // Diz çökerken topuk kalkar, ayak ucu yerde kalır
    const at = V(g * 0.17, rig.sole, TOES);
    const pole = V(g * 0.2, lerp(0.1, -0.5, k), 1);
    rig.leg(s, at, pole);
    const shin = rig.pos[Rig.id('lowerLeg' + s)]!.clone().sub(rig.pos[Rig.id('foot' + s)]!);
    const tilt = Math.atan2(shin.z, shin.y);
    const heel = Math.max(0, tilt - 0.5);
    tiptoe(rig, s, at, pole, heel, step);
  });
  // Krampon, boyacının kendi gövdesine göre nerede
  const [side, back] = SPOTS.krampon![0]!;
  const shoe = SHOE.clone().sub(V(side, 0, -back)).applyAxisAngle(Y, -yaw);
  SIDES.forEach((s, i) => {
    const g = i ? -1 : 1;
    reach(rig, s, 0.16, -0.36, 0.2, [1, -0.2, -0.7]);
    if (work > 0) {
      // İki el sırayla ileri geri; sonra forma ucunu iki elinin arasında gerip hızlıca siler
      const stroke = g * rub;
      const brush = shoe.clone().add(V(g * 0.075, 0.02 * Math.abs(rub), 0.1 + 0.1 * stroke));
      const buff = shoe.clone().add(V(g * 0.1 + 0.06 * rub, -0.02 * stroke, 0.09));
      rig.limb('arm', s, brush.lerp(buff, cloth), V(g, 0.1, -0.4), work);
    }
    // "İş tamam, tertemiz": sağ el havada, sol el dizinde
    if (i) reach(rig, s, 0.16, 0.2 + 0.03 * Math.sin(d * 12), 0.3, [1, -0.8, -0.2], okay);
    else rig.limb('arm', s, rig.pos[Rig.id('lowerLeg' + s)]!.clone().add(V(0, 0.12, 0.02)), V(1, 0.2, -0.5), okay);
    reach(rig, s, i ? 0.05 : 0.14, i ? 0 : 0.46 + 0.04 * Math.sin(d * 13), i ? 0.4 : 0.06, [1, -0.4, -0.3], joy);
  });
  rig.fk();
  put(rig, 0, 0, yaw);
  lift(rig);
}

/** Son davulla çimin ya da parıltının kalktığı yer: golcünün önüne ve soluna uzaklığı */
export const THUD: Record<Dance, [front: number, side: number]> = { guller: [0.35, 0], kolbasti: [0, 0], topal: [0.7, 0], halay: [0, 0], balik: [0.1, 1.3], krampon: [SHOE.z, SHOE.x],
  ...(Object.fromEntries([...Object.entries(LEGENDS), ...Object.entries(JOKES)].map(([k, l]) => [k, l.thud ?? [0, 0]])) as Record<Skit, [number, number]>) };

/** Oltanın s anındaki hâli: kamışın yönü (golcünün koşu yönüne göre), bükümü, golcünün elinden düşme payı ve misinanın ucunun balığa varma payı. Av yoksa null */
export function rod(s: number): { yaw: number; rise: number; bend: number; drop: number; out: number; bite: number } | null {
  const d = s - DANCE_AT;
  if (d < -0.35) return null;
  const wind = smooth(-0.15, 0.28, d) * (1 - smooth(CAST - 0.14, CAST + 0.02, d));
  const pull = fight(d);
  const drop = smooth(LAND + 0.02, LAND + 0.35, d);
  return {
    yaw: 1.15,
    rise: lerp(0.75 + 1.3 * wind - 0.35 * bump(CAST - 0.1, CAST + 0.35, d) + pull * (0.1 + 0.25 * haul(d)) + 0.65 * heave(d), 0.03, drop),
    bend: (0.25 * bump(BITE - 0.05, BITE + 0.3, d) + 0.3 * pull * (0.5 + haul(d)) + 0.35 * heave(d)) * (1 - drop),
    drop, out: smooth(CAST - 0.02, CAST + 0.3, d), bite: smooth(BITE - 0.12, BITE + 0.03, d),
  };
}

const POSE: Partial<Record<Party, (rig: Rig, u: number, who: number, tail?: boolean) => void>> = {
  guller,
  kolbasti,
  topal,
  halay,
  balik,
  krampon,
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

function pose(rig: Rig, kind: Party, u: number, who: number, tail = false): void {
  const l = sceneOf(kind);
  if (l) l.pose(rig, u + ACTS[kind].act - DANCE_AT, who, tail);
  else POSE[kind]!(rig, u, who, tail);
}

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
  pose(temp, kind, u, 0);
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
export function matePose(rig: Rig, kind: Party, s: number, who = 1, tail = false): void {
  pose(rig, kind, Math.max(0, s - ACTS[kind].act), who, tail);
}

const dip = (kind: Party, s: number): number => (kind === 'guller' ? bottom((s - DANCE_AT) / DANCE) : kind === 'kolbasti' ? crouch(s - DANCE_AT) : kind === 'topal' ? span(0, HEAL - 0.2, s - DANCE_AT) : 0);
/** Hilaldeki arkadaşın golcüye dönüklüğü, rad: çömelince iyice ona dönerler */
export const turnIn = (kind: Party, s: number, rank: number): number => (ACTS[kind].team !== 'hilal' ? 0 : kind === 'guller' ? 0.4 + 0.55 * dip(kind, s) : 0.12 + (kind === 'topal' ? 0.45 : 0.6) * dip(kind, s)) * (rank < 2 ? 1 : 0.6);
/** Golcünün baktıkları yüksekliği, m; 0 ise kameraya bakarlar. Oyunun dibinde ve av sürerken golcüye, silinirken krampona */
export const watch = (kind: Party, s: number): number => sceneOf(kind)?.watch(s - DANCE_AT) ?? (dip(kind, s) > 0.5 || (kind === 'balik' && s - DANCE_AT < LAND) ? 1 : kind === 'krampon' && s - DANCE_AT < DONE ? 0.12 : 0);

export type Beat = 'dum' | 'tek' | 'kasik' | 'alkis' | 'vur' | 'uzay' | 'ates' | 'bip' | 'cizirti' | 'motor' | 'tugla' | 'cink' | 'horul' | 'gidak' | 'klik' | 'duduk' | 'korna' | 'firca' | 'cirt';
/** Yöre oyunlarının davul, kaşık ve alkışı; saniyeler golden sonra */
export const BEATS = {
  guller: ([
    [0, 'dum'], [0.2, 'kasik'], [0.3, 'kasik'], [0.4, 'tek'], [0.6, 'dum'], [0.7, 'kasik'], [0.8, 'kasik'], [0.9, 'tek'], [1, 'dum'], [1.1, 'kasik'], [1.2, 'kasik'], [1.3, 'tek'], [1.4, 'dum'],
    [1.6, 'alkis'], [1.7, 'kasik'], [1.8, 'alkis'], [1.9, 'kasik'], [2, 'dum'], [2, 'alkis'], [2.1, 'kasik'], [2.2, 'kasik'], [2.3, 'tek'], [2.4, 'dum'], [2.5, 'kasik'], [2.6, 'kasik'], [2.8, 'vur'],
  ] as [number, Beat][]).map(([t, b]) => [DANCE_AT + t * DANCE, b]),
  // Kolbastı: her sekmeye bir vuruş, dipte dize vurma ve alkış, sıçrarken susar, inişte patlar
  kolbasti: ([
    ...Array.from({ length: 16 }, (_, i): [number, Beat] => [-0.3 + i * HOP, i % 2 ? 'tek' : 'dum']), [0.675, 'tek'], [0.975, 'tek'], [1.275, 'tek'], [1.725, 'tek'],
    [2.1, 'dum'], [2.1875, 'tek'], [2.275, 'alkis'], [2.3625, 'tek'], [2.45, 'dum'], [2.5375, 'tek'], [2.625, 'alkis'], [2.67, 'dum'], [LEAP + HANG, 'vur'],
  ] as [number, Beat][]).map(([t, b]) => [DANCE_AT + t, b]),
  // Topal: iki zamanlı; sağ ayağa basınca davul, arada alkış ve kaşık. Duraksamada yalnızca kaşık kalır
  topal: ([
    ...[-1, 0, 1, 2].flatMap((n): [number, Beat][] => ([[0.08, 'dum'], [0.205, 'kasik'], [0.25, 'alkis'], [0.33, 'tek'], [0.39, 'kasik'], [0.45, 'kasik']] as [number, Beat][]).map(([t, b]) => [LIMP + n * LIMP_T + t, b])),
    [1.88, 'dum'], [2, 'kasik'], [2.12, 'kasik'], [2.2, 'kasik'], [2.26, 'kasik'], [2.32, 'tek'], [2.4, 'dum'], [2.5, 'dum'], [HEAL, 'vur'],
  ] as [number, Beat][]).map(([t, b]) => [DANCE_AT + t, b]),
  // Halay: her adıma bir tokmak, arası çubuk; sıçrarken susar
  halay: ([
    ...Array.from({ length: 11 }, (_, i) => i - 1).flatMap((n): [number, Beat][] => [[n * PACE, 'dum'], [(n + 0.5) * PACE, 'tek'], ...(n % 2 ? [[(n + 0.75) * PACE, 'tek'] as [number, Beat]] : [])]),
    [HOPS, 'dum'], [STAMP, 'vur'],
  ] as [number, Beat][]).map(([t, b]) => [DANCE_AT + t, b]),
  // Balık avı: makara kaşık gibi tıkırdar, her çekişe bir davul, balık yere serilince patlar ve alkış başlar
  balik: ([
    [CAST, 'tek'], ...[0.7, 0.78, 0.86, 0.94, 1.02].map((t): [number, Beat] => [t, 'kasik']), [BITE, 'dum'],
    ...[0, 1, 2].flatMap((n): [number, Beat][] => [[BITE + 0.1 + (n + 0.5) * TUG, 'dum'], [BITE + 0.1 + (n + 0.75) * TUG, 'kasik'], [BITE + 0.1 + (n + 1) * TUG, 'kasik']]),
    [2.55, 'tek'], [2.65, 'tek'], [2.75, 'tek'], [LAND, 'vur'], ...Array.from({ length: 6 }, (_, i): [number, Beat] => [SHOW - 0.3 + i * 0.25, 'alkis']),
  ] as [number, Beat][]).map(([t, b]) => [DANCE_AT + t, b]),
  // Krampon: her fırça darbesine bir kaşık, forma ucunda hızlanır, iş bitince davul, kalkarken alkış
  krampon: ([
    [0.25, 'dum'], ...[0, 1, 2, 3].flatMap((n): [number, Beat][] => [[KNELT + n * BRUSH, n % 2 ? 'tek' : 'dum'], [KNELT + (n + 0.5) * BRUSH, 'kasik']]),
    ...[0, 1, 2, 3].map((n): [number, Beat] => [SHIRT + n * BRUSH * 0.6, 'kasik']), [DONE, 'vur'], [DONE + 0.2, 'tek'], [DONE + 0.4, 'tek'],
    ...[0, 1, 2, 3].map((n): [number, Beat] => [RISE + 0.1 + n * 0.25, 'alkis']),
  ] as [number, Beat][]).map(([t, b]) => [DANCE_AT + t, b]),
} as Record<Dance, [at: number, beat: Beat][]>;
for (const [k, l] of [...Object.entries(LEGENDS), ...Object.entries(JOKES)]) BEATS[k as Skit] = l.beats.map(([t, b]) => [DANCE_AT + t, b]);
/** Golcünün boyu, katı */
export const sizeOf = (kind: Party, s: number): number => (kind === 'dev' ? grow(s - DANCE_AT) : 1);
export const danceOf = (kind: Party | null): Dance | null => (kind && kind in BEATS ? (kind as Dance) : null);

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
  } else if (team === 'sira') side = NEXT * n;
  else if (team === 'sahne') [side, back] = SPOTS[kind]![i % 4]!;
  else if (team === 'arka') back = 0.88 * n;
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
      const dances = PARTIES.filter((k) => danceOf(k) && !sceneOf(k));
      // Kısa sevinçler ikişer kez: uzun sahnelerin arasında oyun nefes alır
      this.left = PARTIES.flatMap((k) => (dances.includes(k) ? [] : danceOf(k) ? [k] : [k, k]));
      const n = this.left.length;
      for (let i = this.left.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [this.left[i], this.left[j]] = [this.left[j]!, this.left[i]!];
      }
      if (this.left[0] === this.last) this.left.push(this.left.shift()!);
      // Eşler yan yana düşmesin
      for (let i = 1; i < n; i++) if (this.left[i] === this.left[i - 1]) {
        const j = (i + Math.floor(n / 2)) % n;
        if (j && this.left[j - 1] !== this.left[i] && this.left[j + 1] !== this.left[i]) [this.left[i], this.left[j]] = [this.left[j]!, this.left[i]!];
      }
      // Yöre oyunlarının ve sahnelerin her biri turda iki kez oynanır: biri başlarda, biri sonlara doğru, hiç art arda değil
      for (const half of [0, 1]) {
        const left = [...dances];
        for (let i = 0; left.length; i++) this.left.splice(1 + half * n + 2 * i, 0, left.splice(Math.floor(this.random() * left.length), 1)[0]!);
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
