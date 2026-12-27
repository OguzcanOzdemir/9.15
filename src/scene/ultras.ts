import {
  BufferAttribute, CanvasTexture, Color, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, SRGBColorSpace, BufferGeometry, Vector2, type Vector3, type WebGLRenderer,
} from 'three';
import { makeRng } from '../physics/rng';
import { LIT, show } from './show';
import { FUN, Shuffle, STAR, WORDS } from './words';

/** Aynı anda asılı farklı söz sayısı */
export const SLOTS = 24;
const COLS = 2;
const ROWS = SLOTS / COLS;
const W = 768;
const H = 110;
/** Pankartın eninin boyuna oranı */
export const RATIO = W / H;

/**
 * Boyalı bezler: harfler hafif eğri, boya yer yer akmış.
 * Sıradaki takım arkadaki dokuya her karede bir bez boyanıp yüklenir; değişirken yalnızca iki doku yer değiştirir, oyun takılmaz.
 */
function cloths(big: number[], renderer: WebGLRenderer): { map: { value: CanvasTexture }; paint: () => void; change: () => void } {
  const c = document.createElement('canvas');
  c.width = COLS * W;
  c.height = ROWS * H;
  let g = c.getContext('2d')!;
  const r = makeRng(1903);
  const main = new Shuffle(WORDS);
  const fun = new Shuffle(FUN);
  // Yan yana üç bezden biri şakadır; böylece kale arkasında hep en az bir tane görünür
  const take = () => {
    const [a, b] = [fun.take(SLOTS / 3), main.take((SLOTS * 2) / 3)];
    const all = Array.from({ length: SLOTS }, (_, i) => (i % 3 === 1 ? a : b).pop()!);
    // Tribündeki iki büyük bezde gezer; üç atışta bir kalenin arkasındaki en büyük bezde, birinde de öndeki teldedir
    const n = big.length;
    all[big[turn % n]!] = all[big[(turn + (n >> 1)) % n]!] = STAR;
    if (turn % 3 === 1) all[big[0]!] = STAR;
    if (turn % 3 === 2) all[1 + (turn % 4) % 3] = STAR;
    turn++;
    return all;
  };
  let shift = 0;
  let turn = 0;
  const looks = [['#f4f1e8', '#15161b'], ['#15161b', '#f4f1e8'], ['#f4f1e8', '#c4121f'], ['#13225a', '#ffffff'], ['#b3101c', '#ffffff'], ['#15161b', '#e8b32f']] as const;
  /** alone: bez kendi tuvaline boyanır */
  const draw = (text: string, i: number, alone = false) => {
    const [bg, ink] = looks[(i + shift) % looks.length]!;
    g.save();
    if (!alone) g.translate((i % COLS) * W, Math.floor(i / COLS) * H);
    g.beginPath();
    g.rect(0, 0, W, H);
    g.clip();
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    // Kırışık ve leke
    for (let k = 0; k < 26; k++) {
      g.globalAlpha = 0.05;
      g.fillStyle = k % 2 ? '#000' : '#fff';
      const x = r() * W;
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + 14 + r() * 40, 0);
      g.lineTo(x + r() * 60 - 30, H);
      g.fill();
    }
    g.globalAlpha = 1;
    g.fillStyle = ink;
    g.strokeStyle = ink;
    g.textBaseline = 'alphabetic';
    const lines = text.split('\n');
    const tall = lines.length > 1 ? 47 : 102;
    let px = tall;
    const font = () => (g.font = `900 ${px}px "Sofia Sans Extra Condensed Variable", "Arial Narrow", sans-serif`);
    font();
    const gap = 3;
    const width = (t: string) => [...t].reduce((a, ch) => a + g.measureText(ch).width + gap, 0);
    while (Math.max(...lines.map(width)) > W - 52 && px > 40) {
      px -= 2;
      font();
    }
    // Kısa söz bezi doldursun diye harfler genişler
    const wide = Math.min(lines.length > 1 ? 1.6 : 1.75, (W - 52) / Math.max(...lines.map(width)));
    let x = 0;
    let base = 0;
    for (const [n, line] of lines.entries()) for (const [j, ch] of [...line].entries()) {
      if (!j) {
        x = (W - width(line) * wide) / 2;
        base = H / 2 + px * 0.34 + (n - (lines.length - 1) / 2) * 49;
      }
      const w = g.measureText(ch).width;
      g.save();
      g.translate(x, base + (r() - 0.5) * 5);
      g.rotate((r() - 0.5) * 0.05);
      g.scale(wide, 0.96 + r() * 0.08);
      g.fillText(ch, 0, 0);
      if (ch !== ' ' && r() < 0.22) {
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(w * (0.2 + r() * 0.5), -3);
        g.lineTo(w * (0.2 + r() * 0.5), 6 + r() * 14);
        g.stroke();
      }
      g.restore();
      x += (w + gap) * wide;
    }
    g.restore();
  };
  const first = take();
  first.forEach((t, i) => draw(t, i));
  const [full, cell] = [c, document.createElement('canvas')];
  const make = (from: HTMLCanvasElement) => {
    const t = new CanvasTexture(from);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  /** Ekrandaki ve arkada boyanan takım */
  let [front, back] = [make(full), make(full)];
  const map = { value: front };
  cell.width = W;
  cell.height = H;
  // İşlemcide tutulan tuval ekran kartından geri okunmadan yüklenir
  g = cell.getContext('2d', { willReadFrequently: true })!;
  const piece = make(cell);
  // Küçültülmüş hallerin yeri ilk yüklemede ayrılır
  renderer.initTexture(back);
  const at = new Vector2();
  let wait = take();
  shift++;
  return {
    map,
    paint() {
      const text = wait.pop();
      if (text === undefined) return;
      const i = wait.length;
      draw(text, i, true);
      // Uzaktan bakış için küçültülmüş halleri son bezden sonra bir kez üretilir
      back.generateMipmaps = !i;
      renderer.copyTextureToTexture(piece, back, null, at.set((i % COLS) * W, full.height - (Math.floor(i / COLS) + 1) * H));
    },
    change() {
      if (wait.length) return;
      [front, back] = [back, front];
      map.value = front;
      wait = take();
      shift++;
    },
  };
}

export interface Hanging {
  /** u 0..1 pankart boyunca, v 0..1 aşağıdan yukarı */
  at: (u: number, v: number) => Vector3;
  /** Kaçıncı bez, 0..SLOTS */
  word: number;
  /** 0 tele bağlı, 1 taraftarın elinde dalgalanır */
  held: number;
}

export interface Banners {
  mesh: Mesh<BufferGeometry, ShaderMaterial>;
  /** Her karede bir bez boyar */
  paint: () => void;
  /** Bütün sözleri yenileriyle değiştirir */
  change: () => void;
}

/** Tellere asılan ve tribünde açılan pankartlar, tek çizimde. big: büyük bezlerin numaraları */
export function makeBanners(list: Hanging[], big: number[], renderer: WebGLRenderer): Banners {
  const { map, paint, change } = cloths(big, renderer);
  const NX = 20;
  const NY = 2;
  const p: number[] = [];
  const uv: number[] = [];
  const k: number[] = [];
  const idx: number[] = [];
  list.forEach((b, n) => {
    const base = p.length / 3;
    const cx = b.word % COLS;
    const cy = Math.floor(b.word / COLS);
    for (let j = 0; j <= NY; j++)
      for (let i = 0; i <= NX; i++) {
        const q = b.at(i / NX, j / NY);
        p.push(q.x, q.y, q.z);
        uv.push((cx + 0.002 + (0.996 * i) / NX) / COLS, 1 - (cy + 1 - (0.01 + (0.98 * j) / NY)) / ROWS);
        k.push(i / NX, b.held, n * 1.7);
      }
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const a = base + j * (NX + 1) + i;
        idx.push(a, a + 1, a + NX + 2, a, a + NX + 2, a + NX + 1);
      }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('k', new BufferAttribute(new Float32Array(k), 3));
  g.setIndex(idx);
  const m = new Mesh(g, new ShaderMaterial({
    side: DoubleSide,
    uniforms: { ...show, uTime: { value: 0 }, uHype: { value: 0 }, uMap: map },
    vertexShader: /* glsl */ `
      attribute vec3 k; uniform float uTime, uGust, uHype, uCloth; varying vec2 vUv; varying float vL, vOpen;
      ${LIT}
      void main(){
        // Açılışta soldan sağa açılır; her bez ayrı anda başlar
        vOpen = k.x - (uCloth * 1.6 - .6 * fract(k.z * .37)) * 1.02;
        vUv = uv; vec3 p = position;
        float a = k.x * 11. + k.z - uTime * 2. - uGust;
        float amp = mix(.03, .16, k.y);
        p.y += sin(a) * amp + k.y * abs(sin(uTime * 4.4 + k.z)) * .1;
        vL = 1. + cos(a) * mix(.05, .16, k.y); vL *= mix(.08, 1., lit(p.z));
        // Açılan ucun rulosu öne kıvrılır
        p.y += smoothstep(-.08, .0, vOpen) * .12;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; varying vec2 vUv; varying float vL, vOpen;
      void main(){
        if (vOpen > 0.) discard;
        gl_FragColor = vec4(texture2D(uMap, vUv).rgb * vL * .42, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  return { mesh: m, paint, change };
}

/**
 * Türk bayrağı, kanundaki ölçülerle. p.x uçkurdan 0..1.5, p.y ortadan yukarı -.5...5; birim bayrağın eni.
 * Ayın dış çapı 1/2, iç çapı 2/5, merkezleri arası 1/16; yıldız ucu iç çemberin kenarından 1/3 ötede, çapı 1/4.
 */
export const TURKISH = /* glsl */ `
  vec3 turkish(vec2 p){
    float w = max(fwidth(p.x), fwidth(p.y)) * .7;
    float moon = min(.25 - length(p - vec2(.5, 0.)), length(p - vec2(.5625, 0.)) - .2);
    // Beş kollu yıldız, bir ucu aya bakar
    vec2 q = vec2(.8208 - p.x, abs(p.y));
    float a = atan(q.y, q.x), step5 = 1.2566371;
    a = abs(mod(a + step5 * .5, step5) - step5 * .5);
    vec2 s = length(q) * vec2(cos(a), sin(a));
    float star = dot(vec2(.125, 0.) - s, vec2(.309017, .951057));
    return mix(vec3(.768, .003, .009), vec3(1.), smoothstep(-w, w, max(moon, star)));
  }`;

/** Üst katın önünden taraftarın üstüne açılan dev Türk bayrakları. at: u 0..1 uçkurdan uca, v 0..1 aşağıdan yukarı */
export function makeTurkish(list: Hanging['at'][]): Mesh<BufferGeometry, ShaderMaterial> {
  const NX = 24;
  const NY = 10;
  const p: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  list.forEach((at, n) => {
    const base = p.length / 3;
    for (let j = 0; j <= NY; j++)
      for (let i = 0; i <= NX; i++) {
        p.push(...at(i / NX, j / NY).toArray());
        uv.push(i / NX + n * 2, j / NY);
        if (i < NX && j < NY) {
          const a = base + j * (NX + 1) + i;
          idx.push(a, a + 1, a + NX + 2, a, a + NX + 2, a + NX + 1);
        }
      }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  return new Mesh(g, new ShaderMaterial({
    side: DoubleSide,
    uniforms: { ...show, uTime: { value: 0 }, uHype: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float uTime, uGust, uHype, uCloth; varying vec2 vP; varying float vL, vOpen;
      ${LIT}
      void main(){
        float n = floor(uv.x * .5); vec2 k = vec2(uv.x - n * 2., uv.y); vP = vec2(k.x * 1.5, k.y - .5);
        // Yukarıdan aşağı açılır; üst kenarı bağlıdır, dalga aşağı indikçe büyür
        vOpen = (1. - k.y) - uCloth * 1.02;
        float a = k.x * 9. + k.y * 3. + n * 2. - uTime * 1.6 - uGust, amp = (1. - k.y * .85) * (.16 + .1 * uHype);
        vec3 p = position; p.y += sin(a) * amp;
        vL = (1. + cos(a) * amp * .8) * mix(.08, 1., lit(p.z));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vP; varying float vL, vOpen; ${TURKISH}
      void main(){
        if (vOpen > 0.) discard;
        gl_FragColor = vec4(turkish(vP) * vL * .42, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
}

/** Tribünde yanan meşaleler: titreyen kor, üstünde kızıl duman */
export function makeFlares(spots: Vector3[], puffs: number): Mesh<InstancedBufferGeometry, ShaderMaterial> {
  const r = makeRng(77);
  const geo = new InstancedBufferGeometry();
  const quad = new PlaneGeometry(1, 1);
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  const at: number[] = [];
  const k: number[] = [];
  spots.forEach((s, i) => {
    // Önce duman, sonra kor çizilir
    for (let j = 1; j <= puffs; j++) {
      at.push(s.x, s.y, s.z);
      k.push(i, j / puffs, r(), 1);
    }
    at.push(s.x, s.y, s.z);
    k.push(i, 0, r(), 0);
  });
  geo.setAttribute('at', new InstancedBufferAttribute(new Float32Array(at), 3));
  geo.setAttribute('k', new InstancedBufferAttribute(new Float32Array(k), 4));
  geo.instanceCount = at.length / 3;
  const m = new Mesh(geo, new ShaderMaterial({
    transparent: true, depthWrite: false, premultipliedAlpha: true,
    uniforms: { uTime: { value: 0 }, uHype: { value: 0 }, uTint: { value: new Color(1, 0.13, 0.05) }, uCloth: show.uCloth },
    vertexShader: /* glsl */ `
      attribute vec3 at; attribute vec4 k; uniform float uTime, uHype, uCloth;
      varying vec2 vP; varying float vLife, vOn, vSmoke, vSeed;
      void main(){
        vP = position.xy * 2.; vSmoke = k.w; vSeed = k.z;
        // Her meşale sırayla yanıp söner; golde hepsi birden yanar
        float turn = uTime * .09 + k.x * .37;
        float own = smoothstep(.0, .06, fract(turn)) * smoothstep(.5, .4, fract(turn));
        vOn = max(own, smoothstep(.5, .8, uHype)) * smoothstep(.0, .12, uCloth - .5 * fract(k.x * .37));
        float life = fract(uTime * .13 + k.y); vLife = life;
        vec3 p = at;
        float size = 2.6 + .5 * sin(uTime * 31. + k.x * 9.) + .3 * sin(uTime * 53.);
        if (k.w > .5){
          p.y += life * 8.; p.x += (sin(k.z * 40. + uTime * .5) * .8 + 1.6) * life * life * 2.; size = 1.2 + 6. * life;
        }
        vec4 q = viewMatrix * vec4(p, 1.);
        q.xy += position.xy * size * step(.01, vOn);
        gl_Position = projectionMatrix * q;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint; uniform float uTime; varying vec2 vP; varying float vLife, vOn, vSmoke, vSeed;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main(){
        float d = length(vP);
        if (vSmoke > .5){
          float a = smoothstep(1., .1, d) * (.35 + .9 * n(vP * 2.2 + vSeed * 50. + uTime * .15)) * .3 * smoothstep(0., .08, vLife) * pow(1. - vLife, 1.4) * vOn;
          vec3 c = mix(uTint * .75, vec3(.10, .10, .13), smoothstep(.0, .75, vLife));
          gl_FragColor = vec4(c * a, a);
        } else {
          float core = smoothstep(.13, .02, d) * 14.; float halo = pow(max(0., 1. - d), 3.) * 1.5;
          gl_FragColor = vec4((uTint * (halo + core) + vec3(core * .5)) * vOn, 0.);
        }
      }`,
  }));
  m.frustumCulled = false;
  m.renderOrder = -1;
  return m;
}
