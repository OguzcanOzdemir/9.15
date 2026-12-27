import type { IUniform, Material } from 'three';
import { clamp, smooth } from '../physics/vec';

/** Açılış gösterisi: yazı ne diyorsa statta o olur. at: başladığı an, s */
export const STEPS = [
  { at: 0, text: 'Işıklar yanıyor', board: ['IŞIKLAR', 'YANIYOR'] },
  { at: 1.7, text: 'Taraftar geliyor', board: ['TARAFTAR', 'GELİYOR'] },
  { at: 3.7, text: 'Pankartlar açılıyor', board: ['HERKES', 'AYAĞA'] },
  { at: 5, text: 'Takımlar sahaya çıkıyor', board: ['9.15', 'FRİKİK GECESİ'] },
] as const;
/** Menünün geldiği an; son oyuncular yerini alana dek sahne biraz daha sürer */
export const SHOW_END = 7.3;
export const SHOW_TAIL = 8.6;

/** Statın bütün gölgelendiricileri bunları paylaşır. 1: ışıklar açık, tribün dolu, pankartlar açık */
export const show = { uLit: { value: 1 }, uFill: { value: 1 }, uCloth: { value: 1 }, uGust: { value: 0 } };

/**
 * Kumaşların rüzgârı: coşkunun zamanla birikmişi. Hız uTime * uHype diye yazılamaz;
 * coşku değiştiği an geçen bütün süre yeniden hızlanır, bez saniyede onlarca kez çırpar.
 */
let blown: number | null = null;
export function blow(time: number, excitement: number): void {
  if (blown !== null) show.uGust.value += Math.min(0.1, Math.max(0, time - blown)) * excitement;
  blown = time;
}

/** Gösterinin s anı; null ise gösteri yok, her şey yerinde */
export function setShow(s: number | null): void {
  show.uLit.value = s === null ? 1 : clamp((s - 0.3) / 1.3, 0, 1);
  show.uFill.value = s === null ? 1 : clamp((s - STEPS[1].at) / 2, 0, 1);
  show.uCloth.value = s === null ? 1 : clamp((s - STEPS[2].at) / 1.2, 0, 1);
}

/** Projektörler uzaktan kaleye doğru dört kümede yanar; her küme bir kez çakıp oturur. */
export function litAt(z: number): number {
  const t = show.uLit.value * 4 - (z > 46 ? 0 : z > 26 ? 1 : z > 6 ? 2 : 3);
  return t <= 0 ? 0 : t < 0.12 ? 0.7 : t < 0.3 ? 0.12 : smooth(0.3, 0.8, t);
}
/** litAt'in aynısı */
export const LIT = /* glsl */ `
  uniform float uLit;
  float lit(float z){
    float t = uLit * 4. - (z > 46. ? 0. : z > 26. ? 1. : z > 6. ? 2. : 3.);
    return t <= 0. ? 0. : t < .12 ? .7 : t < .3 ? .12 : smoothstep(.3, .8, t);
  }`;

/** Kendi ışıyan durağan malzemeyi projektörlere bağlar. rest: ışıklar kapalıyken kalan parlaklık */
export function dim<T extends Material>(m: T, rest: number): T {
  const uRest: IUniform<number> = { value: rest };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uLit: show.uLit, uRest });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vShowZ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvShowZ = position.z;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vShowZ; uniform float uRest;\n${LIT}`)
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= mix(uRest, 1., lit(vShowZ));');
  };
  return m;
}
