import { Vector3 } from 'three';
import { clamp, lerp, smooth } from '../physics/vec';
import { bump, feet, put, reach, reset, SIDES, turn } from './moves';
import type { Beat, PartyCam } from './party';
import { Rig } from './rig';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const X = V(1, 0, 0);
const Y = V(0, 1, 0);
const Z = V(0, 0, 1);
const TAU = Math.PI * 2;

/** Absürt sevinçler. Oyunculardan başka eşyaları da vardır (esya.ts); her biri turda bir kez gelir */
export type Legend = 'ufo' | 'roket' | 'dev' | 'cenaze' | 'haber' | 'donma' | 'var' | 'belediye';
/** Sahnenin golden sonra başladığı an; buradaki bütün saniyeler (d) ondan sayılır ve sahne d = 4.4'te biter */
export const START = 1.2;

export interface Scene {
  look: number;
  cam: PartyCam;
  /** Arkadaşların golcünün soluna ve arkasına uzaklığı */
  spots: readonly (readonly [number, number])[];
  /** who 0 golcü, sonrası arkadaşları; KEEPER kaleci */
  pose: (rig: Rig, d: number, who: number, tail: boolean) => void;
  /** Baktıkları yükseklik, m; 0 ise kamera */
  watch: (d: number) => number;
  beats: [at: number, beat: Beat][];
  thud?: [front: number, side: number];
  /** Yerde sürüklendiği süre */
  drag?: number;
  /** Sahne kale önündeyse golcünün dünyadaki yeri; kaleye sırtı dönüktür */
  at?: { x: number; z: number };
  /** Sahneye katılan kaleci ya da yan hakem: golcünün soluna ve önüne uzaklığı, kameraya bakma payı */
  guest?: { readonly who: 'kaleci' | 'hakem'; readonly side: number; readonly front: number; readonly look?: number };
  /** Kimse kutlamaz: konfeti de alkış da yok */
  quiet?: boolean;
}
export const KEEPER = 9;

/** Bekleme: hafif yaylanan, ayakları yerde bir gövde */
function rest(rig: Rig, d: number, who: number, low = 0, lean = 0): void {
  reset(rig, 0.02 * Math.sin(d * 3 + who), 0.9 - low - 0.008 * Math.abs(Math.sin(d * 5 + who)), -0.7 * low);
  turn(rig, 'hips', X, 0.4 * lean);
  turn(rig, 'spine', X, 0.4 * lean);
  turn(rig, 'chest', X, 0.2 * lean);
  feet(rig, 0.18, [0.03, -0.03]);
}
/** İki kolunu havaya kaldırıp sallar */
export function hooray(rig: Rig, d: number, who: number, w: number): void {
  for (const s of SIDES) reach(rig, s, 0.2, 0.43 + 0.05 * Math.sin(d * 13 + who), 0.08, [1, -0.3, -0.3], w);
}
const clap = (rig: Rig, d: number, w: number) => {
  for (const s of SIDES) reach(rig, s, -0.15 + 0.07 * (1 + Math.sin(d * 15)), 0.03, 0.32, [1, -0.8, 0], w);
};
const hips = (rig: Rig, w = 1) => {
  for (const s of SIDES) reach(rig, s, 0.1, -0.42, 0.06, [1, 0.1, -0.7], w);
};
/** Havadaki bacaklar: kalçadan, dizden ve bilekten serbest */
function dangle(rig: Rig, l: [hip: number, knee: number], r: [hip: number, knee: number], point = 0.5): void {
  SIDES.forEach((s, i) => {
    const [hip, knee] = i ? r : l;
    rig.local[Rig.id('upperLeg' + s)]!.setFromAxisAngle(X, -hip);
    rig.local[Rig.id('lowerLeg' + s)]!.setFromAxisAngle(X, knee);
    rig.local[Rig.id('foot' + s)]!.setFromAxisAngle(X, point);
  });
  rig.fk();
}

/** Uzay gemisinin geldiği, ışığın yandığı, bıraktığı an */
export const UFO = { come: 0.75, beam: 0.85, drop: 3.05, land: 3.55, y: 4.75 };
export const ufoRise = (d: number): number => (1.9 + 0.08 * Math.sin(d * 5)) * smooth(UFO.beam + 0.1, 2, d) * (1 - smooth(UFO.drop, UFO.land, d) ** 1.5);
function ufo(rig: Rig, d: number, who: number): void {
  const land = d - UFO.land;
  if (who) {
    // Biri ayağından yakalamaya zıplar, ötekiler başını tutup yukarı bakar
    const awe = smooth(0, 0.4, d - 0.05 * who) * (1 - smooth(0, 0.3, land));
    const hop = who === 1 ? awe * smooth(1, 1.2, d) * Math.max(0, Math.sin((d - 1) * TAU * 1.4)) : 0;
    reset(rig, 0, 0.9 - 0.05 * awe + 0.22 * hop, 0);
    turn(rig, 'spine', X, -0.14 * awe);
    turn(rig, 'neck', X, -0.3 * awe);
    if (hop > 0.02) {
      rig.fk();
      for (const s of SIDES) rig.leg(s, V(s === 'L' ? 0.17 : -0.17, rig.sole + 0.22 * hop, -0.03), V(s === 'L' ? 0.2 : -0.2, 0.1, 1), 0.5 * hop);
    } else feet(rig, 0.18, [0.04, -0.04]);
    clap(rig, d, 1);
    for (const s of SIDES) {
      if (who === 1) reach(rig, s, 0.03, 0.44, 0.24, [1, -0.3, -0.3], awe);
      else if (who === 2 && s === 'R') reach(rig, s, 0.02, 0.36, 0.38, [1, -0.6, 0], awe);
      else reach(rig, s, -0.1, 0.27, 0.1, [1, 0.35, 0.1], awe);
    }
    return hooray(rig, d, who, smooth(0, 0.3, land));
  }
  const h = ufoRise(d);
  const up = smooth(0.05, 0.4, h);
  const bend = 0.3 * bump(0.45, UFO.beam + 0.3, d) + 0.7 * bump(0, 0.35, land);
  const swim = Math.sin(d * 7);
  reset(rig, 0, 0.9 - 0.2 * bend + h, 0);
  turn(rig, 'spine', X, 0.25 * bend + up * 0.1 * swim);
  turn(rig, 'neck', X, -0.35 * (1 - smooth(0, 0.2, land)));
  turn(rig, 'hips', Z, 0.12 * up * Math.sin(d * 2.6));
  // Havada bacakları çırpınır
  if (up > 0) dangle(rig, [up * (0.35 + 0.35 * swim), up * (0.7 - 0.4 * swim)], [up * (0.35 - 0.35 * swim), up * (0.7 + 0.4 * swim)], 0.5 * up);
  if (up < 1) {
    rig.fk();
    for (const s of SIDES) if (h < 0.02) rig.leg(s, V(s === 'L' ? 0.18 : -0.18, rig.sole, 0), V(s === 'L' ? 0.25 : -0.25, 0.1, 1));
  }
  for (const s of SIDES) {
    const g = s === 'L' ? 1 : -1;
    reach(rig, s, 0.2, -0.3, 0.12, [1, -0.2, -0.7]);
    // Işığa karşı elini gözüne siper eder, sonra kollarını çırpar
    if (s === 'R') reach(rig, s, -0.06, 0.2, 0.22, [1, 0.1, 0], smooth(0, 0.35, d) * (1 - up));
    reach(rig, s, 0.42, 0.12 + 0.16 * g * swim, 0.12, [0.5, -0.6, -0.6], up);
  }
  hooray(rig, d, 0, smooth(0.1, 0.4, land));
  put(rig, 0, 0, TAU * smooth(UFO.beam + 0.2, UFO.land, d));
}

/** Ayakkabıların ateşlendiği, kalktığı, inişe geçtiği ve bastığı an */
export const ROCKET = { spark: 0.15, lift: 0.75, down: 2.7, land: 3.4 };
export const rocketRise = (d: number): number => {
  const up = clamp((d - ROCKET.lift) / 0.9, 0, 1);
  return (3 * up * up * (3 - 2 * up) + 0.12 * Math.sin(d * 6) * up) * (1 - smooth(ROCKET.down, ROCKET.land, d));
};
/** Ayakkabıdaki alevin boyu, 0..1 */
export const flame = (d: number): number => 0.35 * smooth(ROCKET.spark, 0.4, d) * (1 - smooth(ROCKET.land - 0.1, ROCKET.land + 0.25, d)) + 0.65 * smooth(0.6, ROCKET.lift, d) * (1 - 0.6 * smooth(ROCKET.down, ROCKET.down + 0.3, d)) * (1 - smooth(ROCKET.land - 0.15, ROCKET.land, d));
function roket(rig: Rig, d: number, who: number): void {
  const land = d - ROCKET.land;
  if (who) {
    // Sıcaktan geri kaçılıp yüzlerini kapatırlar, sonra ağızları açık bakar
    const duck = smooth(0.35, 0.65, d) * (1 - smooth(1.2, 1.6, d));
    const gaze = smooth(1.2, 1.6, d) * (1 - smooth(0, 0.3, land));
    rest(rig, d, who, 0.14 * duck, 0.5 * duck - 0.25 * gaze);
    clap(rig, d, 1);
    for (const s of SIDES) {
      reach(rig, s, -0.08, 0.16, 0.27, [1, -0.3, 0], duck);
      if (who % 2) reach(rig, s, -0.1, 0.27, 0.1, [1, 0.35, 0.1], gaze);
      else reach(rig, s, s === 'R' ? 0.02 : 0.1, s === 'R' ? 0.4 : -0.42, s === 'R' ? 0.32 : 0.06, [1, -0.4, -0.3], gaze);
    }
    return hooray(rig, d, who, smooth(0, 0.3, land));
  }
  const h = rocketRise(d);
  const air = smooth(0.02, 0.3, h);
  const load = smooth(0.1, 0.6, d) * (1 - smooth(ROCKET.lift - 0.05, ROCKET.lift + 0.15, d));
  const squash = bump(0, 0.4, land);
  const shake = 0.012 * flame(d) * Math.sin(d * 60);
  const sway = Math.sin(d * 3.4) * air;
  reset(rig, 0.35 * sway + shake, 0.92 - 0.26 * load - 0.2 * squash + h, -0.14 * load - 0.1 * squash);
  turn(rig, 'hips', X, 0.3 * load + 0.3 * squash);
  turn(rig, 'hips', Z, -0.16 * sway);
  turn(rig, 'spine', X, 0.3 * load + 0.25 * squash - 0.1 * air);
  if (h > 0.02) dangle(rig, [0.05 * air, 0.1 * air], [0.32 * air, 0.75 * air], 0.45 * air);
  else feet(rig, 0.17);
  for (const s of SIDES) {
    // Kalkarken yumruğu önde, ötekini beline dayar; inerken kollarıyla dengeler
    reach(rig, s, 0.16, -0.34, 0.24 - 0.3 * load, [1, -0.2, -0.7]);
    if (s === 'R') reach(rig, s, 0.06, 0.52, 0.1, [1, -0.2, -0.2], air);
    else reach(rig, s, 0.1, -0.42, 0.06, [1, 0.1, -0.7], air);
    reach(rig, s, 0.45, 0.05, 0.1, [0.5, -0.6, -0.6], air * smooth(ROCKET.down, ROCKET.down + 0.3, d));
  }
  hooray(rig, d, 0, smooth(0.2, 0.45, land));
}

/** Devin ayağını vurduğu anlar */
const STOMPS = [1.45, 2.05, 2.65];
const BIG = 2.75;
/** Golcünün boyu, katı */
export const grow = (d: number): number => {
  const k = smooth(0.25, 1.05, d) - smooth(3.15, 3.65, d);
  // Büyürken iki kez geri sekerek şişer
  return 1 + (BIG - 1) * clamp(k + 0.05 * Math.sin(d * 22) * k * (1 - k) * 4, 0, 1.1);
};
function dev(rig: Rig, d: number, who: number): void {
  const big = smooth(0.25, 1.05, d) * (1 - smooth(3.15, 3.65, d));
  if (who) {
    // Her vuruşta yerden zıplarlar
    const hop = STOMPS.reduce((a, t) => a + bump(t + 0.02, t + 0.32, d), 0);
    const awe = smooth(0.4, 0.8, d) * (1 - smooth(3.3, 3.7, d));
    reset(rig, 0.05 * hop * (who % 2 ? 1 : -1), 0.89 - 0.06 * awe + 0.17 * hop, -0.05 * awe);
    turn(rig, 'spine', X, -0.15 * awe);
    turn(rig, 'neck', X, -0.35 * awe);
    turn(rig, 'hips', Z, 0.1 * hop * (who % 2 ? 1 : -1));
    rig.fk();
    for (const s of SIDES) rig.leg(s, V((s === 'L' ? 1 : -1) * (0.19 + 0.05 * hop), rig.sole + 0.17 * hop, 0), V(s === 'L' ? 0.25 : -0.25, 0.1, 1), 0.4 * hop);
    clap(rig, d, 1);
    for (const s of SIDES) reach(rig, s, who % 2 ? 0.34 : -0.1, who % 2 ? 0.3 : 0.27, who % 2 ? 0.16 : 0.1, [1, who % 2 ? -0.4 : 0.35, 0.1], awe);
    for (const s of SIDES) reach(rig, s, 0.44, 0.1, 0.1, [0.5, -0.6, -0.6], hop);
    return hooray(rig, d, who, smooth(3.5, 3.8, d));
  }
  const stomp = STOMPS.map((t) => smooth(t - 0.42, t - 0.12, d) * (1 - smooth(t - 0.1, t, d)));
  const right = stomp[0]! + stomp[2]!;
  const left = stomp[1]!;
  const hit = STOMPS.reduce((a, t) => a + bump(t - 0.01, t + 0.25, d), 0);
  reset(rig, 0.07 * (right - left), 0.9 - 0.05 * big - 0.05 * hit, 0);
  turn(rig, 'hips', Z, -0.07 * (right - left));
  turn(rig, 'spine', X, 0.22 * big + 0.1 * hit);
  turn(rig, 'neck', X, 0.12 * big);
  feet(rig, 0.24, [0.03 + 0.1 * left, -0.03 + 0.1 * right], [0.22 * left, 0.22 * right]);
  for (const s of SIDES) {
    // Kollarını pazı gösterir gibi açar, adımla sallar
    const g = s === 'L' ? 1 : -1;
    reach(rig, s, 0.2, -0.3, 0.16, [1, -0.2, -0.7]);
    reach(rig, s, 0.36, -0.02 + 0.12 * g * (right - left) - 0.08 * hit, 0.22, [1, 0, -0.5], big);
  }
  hooray(rig, d, 0, smooth(3.4, 3.7, d));
}

/** Tabutun kapağının attığı an */
export const POP = 2.95;
const BEAT = 0.42;
const dirge = (d: number) => {
  const go = smooth(0, 0.35, d) * (1 - smooth(POP - 0.25, POP, d));
  const dip = go * (0.5 - 0.5 * Math.cos((d / BEAT) * TAU));
  return { sway: go * Math.sin((d / BEAT) * Math.PI), dip, low: 0.17 * smooth(1.45, 1.75, d) * (1 - smooth(2.2, 2.5, d)) };
};
/** Omuzda taşınan sandık: golcünün gövdesine göre yeri ve yatıklığı */
export function bier(d: number): { x: number; y: number; z: number; roll: number; lid: number } {
  const { sway, dip, low } = dirge(d);
  const on = smooth(-0.5, -0.1, d);
  return { x: -0.5 + 0.1 * sway, y: 1.49 - 0.04 * dip - low, z: -0.62, roll: -0.05 * sway * on, lid: smooth(POP, POP + 0.3, d) };
}
function cenaze(rig: Rig, d: number, who: number): void {
  const { sway, dip, low } = dirge(d);
  const joy = smooth(POP + 0.05, POP + 0.35, d);
  if (who === 4) {
    // Arkadan gözünü sile sile gelir
    rest(rig, d, who, 0.02 + 0.03 * dip, 0.3 * (1 - joy));
    const wipe = 0.05 * Math.sin(d * 9);
    reach(rig, 'R', -0.12 + wipe, 0.2, 0.17, [1, -0.4, 0]);
    reach(rig, 'L', 0.02, -0.12, 0.2, [1, -0.6, -0.2]);
    return hooray(rig, d, who, joy);
  }
  const outer = who === 0 || who === 2 ? 'L' : 'R';
  reset(rig, 0.1 * sway, 0.9 - 0.04 * dip - low, -0.95 * low);
  turn(rig, 'hips', Z, 0.05 * sway);
  turn(rig, 'spine', Z, -0.05 * sway);
  turn(rig, 'neck', X, 0.18 * (1 - joy));
  // Ağır adım: basan ayak yerinde, öteki bir karış kalkar
  feet(rig, 0.17, [0.05, -0.05], [0.09 * Math.max(0, -sway), 0.09 * Math.max(0, sway)]);
  for (const s of SIDES) {
    const g = s === 'L' ? 1 : -1;
    const top = rig.pos[Rig.id('upperArm' + s)]!;
    if (s === outer) {
      // Dıştaki el göğsünde
      reach(rig, s, -0.16, -0.12, 0.19, [1, -0.7, -0.1]);
      reach(rig, s, 0.2, 0.44 + 0.04 * Math.sin(d * 13 + who), 0.06, [1, -0.3, -0.3], joy);
    } else rig.limb('arm', s, V(top.x + g * 0.2, 1.5 - 0.04 * dip - low, 0.2), V(g, -0.8, 0.3));
  }
  rig.fk();
}

/** Sorduğu ve cevapladığı an sınırları */
const TURNS = [-0.1, 1.05, 2.05, 2.95];
/** 1 soruyor, 0 cevaplıyor */
export const asking = (d: number): number => clamp(1 - smooth(TURNS[1]! - 0.12, TURNS[1]! + 0.12, d) + smooth(TURNS[2]! - 0.12, TURNS[2]! + 0.12, d) - smooth(TURNS[3]! - 0.12, TURNS[3]! + 0.12, d), 0, 1);
function haber(rig: Rig, d: number, who: number): void {
  const end = smooth(3.75, 4, d);
  if (who === 1) {
    // Kameraman: sağ omzunda kamera, dizleri kırık
    rest(rig, d, 1, 0.06 + 0.02 * Math.sin(d * 2), 0.08);
    reach(rig, 'R', 0.02, 0.1, 0.3, [1, -0.7, -0.2]);
    reach(rig, 'L', -0.24, 0, 0.36, [1, -0.8, 0]);
    return put(rig, 0, 0, -2.05);
  }
  if (who) {
    // Muhabirin arkasında kameraya el sallayanlar
    const t = d * (7 + who) + who * 1.7;
    const hop = 0.12 * Math.max(0, Math.sin(t * 0.8));
    reset(rig, 0.05 * Math.sin(t * 0.4), 0.89 + hop, 0);
    rig.fk();
    for (const s of SIDES) rig.leg(s, V(s === 'L' ? 0.17 : -0.17, rig.sole + hop, 0), V(s === 'L' ? 0.2 : -0.2, 0.1, 1), 1.6 * hop);
    for (const s of SIDES) {
      const wave = s === (who % 2 ? 'L' : 'R');
      if (wave) reach(rig, s, 0.2 + 0.13 * Math.sin(t), 0.44, 0.1, [1, -0.3, -0.2]);
      // Biri öne uzanıp golcünün başına tavşan kulağı yapar
      else reach(rig, s, who === 3 ? 0.02 : 0.12, who === 3 ? 0.24 : -0.36, who === 3 ? 0.44 : 0.14, [1, -0.5, -0.4]);
    }
    rig.fk();
    return;
  }
  const ask = asking(d);
  const nod = Math.sin(d * 9);
  rest(rig, d, 0, 0.01, 0.02);
  turn(rig, 'neck', X, 0.06 * nod);
  // Soran sağa, cevaplayan sola döner
  const side = lerp(0.42, -0.42, ask) * (1 - end);
  rig.fk();
  // Mikrofon sağ elinde: sorarken ağzında, cevaplarken de ağzında, arada karşısındakine uzatır
  const pass = Math.max(bump(TURNS[1]! - 0.3, TURNS[1]! + 0.1, d), bump(TURNS[2]! - 0.3, TURNS[2]! + 0.1, d), bump(TURNS[3]! - 0.3, TURNS[3]! + 0.1, d));
  reach(rig, 'R', -0.13, 0.06 + 0.015 * nod, lerp(0.22, 0.5, pass), [1, -0.9, -0.1]);
  // Boştaki el: muhabir elini kulağına götürür, golcü kendini gösterip anlatır
  reach(rig, 'L', 0.03, 0.21, 0.05, [1, 0.1, 0]);
  reach(rig, 'L', 0.12 + 0.1 * Math.sin(d * 6), -0.14 + 0.08 * Math.sin(d * 8), 0.32, [1, -0.8, -0.2], 1 - ask);
  reach(rig, 'L', 0.2, 0.45, 0.08, [1, -0.3, -0.3], end);
  put(rig, 0, 0, side);
}

/** Donduğu, ışınlanmaya başladığı ve bağlandığı an */
export const FREEZE = { from: 0.12, jump: 2.05, back: 2.95 };
/** Işınlandığı yerler: an, sola, öne */
export const HOPS: [at: number, side: number, front: number][] = [[FREEZE.jump, 1.5, 0.55], [2.3, -1.6, 0.35], [2.55, 0.3, 1], [2.75, 1.6, -0.3], [FREEZE.back, 0, 0]];

function donma(rig: Rig, d: number, who: number): void {
  if (who) {
    const near = smooth(0.35, 0.75, d - 0.06 * who) * (1 - smooth(FREEZE.jump, FREEZE.jump + 0.15, d));
    const lost = smooth(FREEZE.jump, FREEZE.jump + 0.2, d) * (1 - smooth(FREEZE.back, FREEZE.back + 0.25, d));
    rest(rig, d, who, 0.02 * near, 0.12 * near);
    hips(rig);
    if (who === 1) reach(rig, 'R', 0.05 + 0.17 * Math.sin(d * 9), 0.28, 0.4, [1, -0.6, -0.2], near);
    else if (who === 2) reach(rig, 'L', -0.06, 0, 0.42 + 0.07 * Math.sin(d * 11), [1, -0.6, -0.2], near);
    else if (who === 3) for (const s of SIDES) reach(rig, s, 0.3, -0.14 + 0.05 * Math.sin(d * 3), 0.24, [1, -0.8, -0.3], near);
    else for (const s of SIDES) reach(rig, s, s === 'R' ? -0.12 : -0.05, s === 'R' ? 0.12 : -0.2, s === 'R' ? 0.18 : 0.2, [1, -0.6, 0], near);
    for (const s of SIDES) reach(rig, s, -0.1, 0.27, 0.1, [1, 0.35, 0.1], lost);
    if (lost > 0) turn(rig, 'neck', Y, 0.7 * lost * Math.sin(d * 14)), rig.fk();
    return hooray(rig, d, who, smooth(FREEZE.back + 0.1, FREEZE.back + 0.4, d));
  }
  // Koşarken yumruğunu sallayıp sıçrar ve tam havadayken donar
  const t = Math.min(d, FREEZE.from);
  const back = d - FREEZE.back;
  const up = back > 0 ? 1 - smooth(0, 0.16, back) : smooth(-0.35, FREEZE.from, t);
  const squash = bump(0.14, 0.5, back);
  reset(rig, 0, 0.92 + 0.34 * up - 0.18 * squash, -0.1 * squash);
  turn(rig, 'hips', X, 0.12 * up + 0.2 * squash);
  turn(rig, 'spine', X, 0.05 * up + 0.2 * squash);
  turn(rig, 'chest', Y, 0.25 * up);
  if (up > 0.02) dangle(rig, [1.35 * up, 1.5 * up], [-0.2 * up, 0.85 * up], 0.45 * up);
  else feet(rig, 0.17);
  reach(rig, 'R', lerp(0.16, 0.12, up), lerp(-0.3, 0.5, up), lerp(0.2, 0.12, up), [1, -0.2, -0.4]);
  reach(rig, 'L', lerp(0.16, 0.2, up), lerp(-0.3, -0.12, up), lerp(0.2, 0.34, up), [1, -0.6, -0.5]);
  hooray(rig, d, 0, smooth(0.25, 0.5, back));
  if (d >= FREEZE.jump) {
    const [, x, z] = HOPS.filter(([at]) => at <= d).at(-1)!;
    put(rig, x, z, 0);
  }
}

/** Masada izlerken gövdesinin dönüklüğü; tekrar düğmesine bastığı anlar; kararı verdiği an */
export const DESK = 1.2;
export const REWIND = [0.55, 1.25, 1.95];
export const VERDICT = 3.3;
function varOda(rig: Rig, d: number, who: number): void {
  const stood = smooth(2.55, 2.85, d);
  const box = smooth(2.75, 2.9, d) * (1 - smooth(VERDICT + 0.35, VERDICT + 0.6, d));
  const joy = smooth(VERDICT + 0.4, VERDICT + 0.7, d);
  // Parmaklar havada ekranı çizer: üst kenar, yanlar, alt kenar
  const draw = clamp((d - 2.85) / 0.42, 0, 1);
  const frame = (s: 'L' | 'R') => {
    const wide = lerp(0, 0.3, smooth(0, 0.35, draw)) - 0.3 * smooth(0.68, 1, draw);
    reach(rig, s, -0.17 + wide, lerp(0.24, -0.2, smooth(0.3, 0.7, draw)), 0.42, [1, -0.6, -0.2], box);
  };
  if (who) {
    const lean = smooth(0.1, 0.5, d) * (1 - stood);
    const oo = REWIND.reduce((a, t) => a + bump(t + 0.42, t + 0.72, d), 0);
    rest(rig, d, who, 0.08 * lean - 0.05 * oo, 0.75 * lean - 0.5 * oo);
    hips(rig);
    for (const s of SIDES) {
      if (who % 2) rig.limb('arm', s, rig.pos[Rig.id('lowerLeg' + s)]!.clone().add(V(0, 0.16, 0.02)), V(s === 'L' ? 1 : -1, 0.2, -0.5), lean);
      reach(rig, s, who % 2 ? -0.1 : 0.25, who % 2 ? 0.27 : 0.35, 0.12, [1, who % 2 ? 0.35 : -0.4, 0.1], Math.min(1, oo));
      frame(s);
    }
    hooray(rig, d, who, joy);
    return put(rig, 0, 0, lerp(DESK - 0.15, 0, smooth(2.55, 2.85, d)));
  }
  const sit = smooth(-0.2, 0.15, d) * (1 - stood);
  const push = REWIND.reduce((a, t) => a + bump(t - 0.16, t + 0.14, d), 0);
  reset(rig, 0, lerp(0.9, 0.52, sit), -0.22 * sit);
  turn(rig, 'hips', X, 0.1 * sit);
  turn(rig, 'spine', X, 0.22 * sit + 0.08 * push);
  rig.fk();
  for (const s of SIDES) rig.leg(s, V(s === 'L' ? 0.17 : -0.17, rig.sole, 0.24 * sit), V(s === 'L' ? 0.15 : -0.15, 0.4 * sit + 0.1, 1));
  // Sol eli çenesinde, sağ eli tekrar düğmesinde
  reach(rig, 'L', -0.13, -0.02, 0.24, [1, -0.8, 0]);
  reach(rig, 'R', 0.02, -0.26 + 0.14 * push, 0.4, [1, -0.3, -0.5]);
  hips(rig, stood);
  for (const s of SIDES) frame(s);
  hooray(rig, d, 0, joy);
  put(rig, 0, 0, lerp(DESK, 0, stood));
}

/** Duvar golcünün solunda örülür: ortası, genişliği, ilk ve son tuğlanın düştüğü an */
export const WALL = { x: 1.62, z: -0.35, wide: 1.8, from: 0.55, to: 3.05, rows: 7, cols: 5 };
/** Kaleci duvarın arkasındadır */
export const TRAPPED = { x: WALL.x, z: WALL.z - 0.62 };
function belediye(rig: Rig, d: number, who: number): void {
  const done = smooth(WALL.to + 0.1, WALL.to + 0.4, d);
  if (who === KEEPER) {
    // Yükselen duvara bakar, telaşla el sallar; duvar boyunu geçince zıplayıp bakar
    const panic = smooth(0.7, 1.2, d);
    const c = clamp((((d - 2.2) % 0.62) + 0.62) % 0.62 / 0.42, 0, 1);
    const hop = d > 2.2 ? 1.5 * c * (1 - c) : 0;
    reset(rig, 0, 0.9 - 0.07 * (1 - panic) + hop, 0);
    rig.fk();
    for (const s of SIDES) rig.leg(s, V(s === 'L' ? 0.17 : -0.17, rig.sole + hop, 0), V(s === 'L' ? 0.2 : -0.2, 0.1, 1), Math.min(0.6, 2 * hop));
    hips(rig);
    for (const s of SIDES) reach(rig, s, 0.22 + 0.12 * Math.sin(d * 14 + (s === 'L' ? 0 : 1.5)), 0.42, 0.12, [1, -0.3, -0.2], panic);
    rig.fk();
    return;
  }
  if (who === 1) {
    // Tek çalışan: tuğlaları eliyle düzeltip mala vurur
    const t = Math.sin(d * TAU * 1.9);
    const rise = lerp(-0.45, 0.12, smooth(WALL.from, WALL.to, d));
    const low = 0.24 * (1 - smooth(WALL.from, 2, d));
    rest(rig, d, 1, low, 1.6 * low + 0.1);
    reach(rig, 'L', 0.02, rise, 0.42, [1, -0.4, -0.4]);
    reach(rig, 'R', 0.02 + 0.08 * t, rise + 0.1 + 0.07 * Math.abs(t), 0.4, [1, -0.4, -0.4]);
    // Sonunda alnının terini siler
    reach(rig, 'R', -0.12 + 0.04 * t, 0.24, 0.16, [1, 0, 0], done);
    return put(rig, 0, 0, -1.75);
  }
  if (who) {
    // Çalışmayı izleyenler: eller arkada, onaylayan baş
    const nod = Math.max(0, Math.sin(d * 4 + who * 2));
    rest(rig, d, who, 0, -0.06);
    turn(rig, 'neck', X, 0.16 * nod);
    rig.fk();
    for (const s of SIDES) reach(rig, s, -0.1, -0.42, -0.17, [1, 0, -0.6]);
    if (who === 3) reach(rig, 'R', 0, -0.02 + 0.04 * nod, 0.44, [1, -0.6, 0], bump(1.2, 2.4, d));
    clap(rig, d, done);
    return put(rig, 0, 0, 0.75 * (1 - done));
  }
  // Baretli golcü makineye "gel, gel" yapar, sonra "tamam" deyip kollarını açar
  const come = Math.sin(d * TAU * 1.7);
  const stop = smooth(WALL.to - 0.1, WALL.to + 0.1, d);
  rest(rig, d, 0, 0.01, 0.02);
  hips(rig);
  reach(rig, 'R', 0.14, 0.24 + 0.12 * come, 0.26 - 0.1 * come, [1, -0.7, -0.2], 1 - stop);
  reach(rig, 'L', 0.36, 0.06, 0.24, [0.5, -1, -0.3], 1 - stop);
  hooray(rig, d, 0, stop);
  put(rig, 0, 0, 0.5 * (1 - stop));
}

const every = (from: number, to: number, gap: number, beat: Beat): [number, Beat][] => Array.from({ length: Math.floor((to - from) / gap + 1e-6) + 1 }, (_, i) => [from + i * gap, beat]);
const RING = [[0.72, 0.1], [-1.15, 0.65], [1.5, 0.95], [-0.2, 1.5]] as const;
const WIDE = [[1.5, 0.5], [-1.45, 0.5], [0.95, 1.5], [-0.85, 1.55]] as const;

export const LEGENDS: Record<Legend, Scene> = {
  ufo: {
    look: 0, spots: RING, pose: ufo, watch: (d) => (d < UFO.land ? 2.6 : 0),
    cam: { a: 0.3, far: 6.2, y: 0.8, orbit: 0, wide: true, aside: 0.7, zoom: { from: START - 0.4, to: START + UFO.land + 0.1, far: 4.2, up: 1.75 } },
    beats: [...every(0, 3.4, 0.42, 'uzay'), [UFO.land + 0.05, 'vur'], [3.8, 'alkis'], [4.05, 'alkis']],
  },
  roket: {
    look: 0.2, spots: WIDE, pose: roket, watch: (d) => (d < 0.7 ? 0.3 : d < ROCKET.land ? 1 + rocketRise(d) : 0),
    cam: { a: 0.3, far: 6.2, y: 0.7, orbit: 0, wide: true, aside: 0.7, zoom: { from: START + 0.3, to: START + ROCKET.land - 0.2, far: 2.8, up: 1.3 } },
    beats: [[0.15, 'bip'], [0.4, 'bip'], [0.65, 'bip'], ...every(ROCKET.lift, ROCKET.land - 0.2, 0.3, 'ates'), [ROCKET.land, 'vur'], [3.8, 'alkis'], [4.05, 'alkis']],
  },
  dev: {
    look: 0.25, spots: [[1.85, -0.15], [-1.8, 0], [2.35, 1.5], [-2.2, 1.6]], pose: dev, watch: (d) => (d < 3.4 ? 1.7 * grow(d) : 0), thud: [0.4, 0],
    cam: { a: 0.22, far: 6.2, y: 0.55, orbit: 0, wide: true, aside: 0.7, zoom: { from: START + 0.1, to: START + 3.1, far: 4.4, up: 1.55 } },
    beats: [[0.3, 'uzay'], ...STOMPS.map((t): [number, Beat] => [t, 'vur']), [3.2, 'uzay'], [3.8, 'alkis'], [4.05, 'alkis']],
  },
  cenaze: {
    look: 0.15, spots: [[-1, 0], [0, 1.24], [-1, 1.24], [-0.5, 2.3]], pose: cenaze, watch: () => 0, thud: [-0.6, -0.5],
    cam: { a: 0.5, far: 6.2, y: 1.2, orbit: 0, wide: true, aside: 0.5, mid: -0.4 },
    beats: [...every(0, 2.6, BEAT, 'dum'), ...every(BEAT / 2, 2.6, BEAT * 2, 'tek'), [POP, 'vur'], ...every(3.3, 4.1, 0.25, 'alkis')],
  },
  haber: {
    look: 0.45, spots: [[1.5, -0.75], [-0.62, 0.75], [0.3, 0.8], [1.05, 1.1]], pose: haber, watch: () => 0,
    cam: { a: 0.02, far: 5.4, y: 1.2, orbit: 0, wide: true, aside: 0.5, mid: 0.25 },
    beats: [[-0.1, 'bip'], [0.1, 'bip'], [1.05, 'tek'], [2.05, 'tek'], [2.95, 'tek'], ...every(3.6, 4.2, 0.2, 'alkis')],
  },
  donma: {
    look: 0, spots: [[0.78, -0.2], [-0.85, 0.3], [0.85, 0.95], [-0.25, 1.2]], pose: donma, watch: (d) => (d < FREEZE.back ? 1.8 : 0),
    cam: { a: 0.12, far: 6.2, y: 1.1, orbit: 0, wide: true, aside: 0.5 },
    beats: [[FREEZE.from, 'cizirti'], [0.7, 'bip'], [1.2, 'bip'], [1.7, 'bip'], ...HOPS.map(([t]): [number, Beat] => [t, 'cizirti']), [FREEZE.back + 0.16, 'vur'], [3.6, 'alkis'], [3.85, 'alkis']],
  },
  var: {
    look: 0.1, spots: [[-0.72, 0.1], [-0.35, 0.95], [0.5, 1], [-1.2, 0.95]], pose: varOda, watch: (d) => (d < 2.6 ? 1.05 : 0),
    cam: { a: 0.12, far: 5.7, y: 1.15, orbit: 0, wide: true, aside: 0.5, mid: 0.45 },
    beats: [...REWIND.flatMap((t): [number, Beat][] => [[t, 'bip'], [t + 0.45, 'dum']]), [2.9, 'tek'], [3.1, 'tek'], [VERDICT, 'vur'], ...every(3.7, 4.2, 0.25, 'alkis')],
  },
  belediye: {
    look: 0.2, guest: { who: 'kaleci', side: TRAPPED.x, front: TRAPPED.z, look: 0.7 }, spots: [[2.95, 0.1], [-0.85, 0.45], [-0.3, 1.05], [-1.5, 0.9]], pose: belediye, watch: () => 0, thud: [WALL.z + 0.3, WALL.x],
    cam: { a: 0.08, far: 6.6, y: 1.35, orbit: 0, wide: true, aside: 0.5, mid: 1.05, zoom: { from: START - 0.6, to: START + 9, far: 0.6, up: 0.25 } },
    beats: [...every(-0.2, 3, 0.4, 'motor'), ...every(WALL.from, WALL.to, 0.25, 'tugla'), [WALL.to + 0.2, 'vur'], ...every(3.6, 4.2, 0.25, 'alkis')],
  },
};