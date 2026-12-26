import {
  CanvasTexture, Color, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NoColorSpace, PlaneGeometry, ShaderMaterial, Sphere, UniformsLib, UniformsUtils, Vector3, type IUniform,
} from 'three';
import { makeRng } from '../physics/rng';
import { LIT, show } from './show';

export interface Seat {
  p: Vector3;
  /** Açılışta geldiği yol: sırasının merdiven başı (x, z) ve merdivenin yukarısı (x, z) */
  way: [number, number, number, number];
  /** Projektör ışığı 0..1 */
  sun: number;
  side: 'home' | 'away';
  /** Çanağın çevresindeki yeri 0..1; Meksika dalgası bununla ilerler */
  around: number;
  /** Kale arkasında hep ayakta zıplayan tribün */
  ultra: boolean;
}

const COLS = 8;
/** Oturan, kolları havada, atkı açan, yumruk ya da telefon kaldıran */
const ROWS = 4;
/** Bir hücrenin kapladığı yer, metre */
const CELL_W = 1.15;
const CELL_H = 2.3;
const CW = 160;
const CH = 320;

type Ch = 'shirt' | 'skin' | 'dark' | 'scarf';

/**
 * Seyirci çizimleri. Kanallar: kırmızı üst giysi, yeşil ten, mavi saç ve pantolon; kırmızıyla mavi birlikte atkı.
 * Renkleri gölgelendirici verir. Ölçüler metre, ayak y = 0.
 */
function atlas(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = COLS * CW;
  c.height = ROWS * CH;
  const g = c.getContext('2d')!;
  const r = makeRng(23);
  const tone = (ch: Ch, v: number) => {
    const k = Math.round(Math.min(1, v) * 255);
    return { shirt: `rgb(${k},0,0)`, skin: `rgb(0,${k},0)`, dark: `rgb(0,0,${k})`, scarf: `rgb(${k},0,${k})` }[ch];
  };
  const limb = (ch: Ch, v: number, w: number, ...p: number[]) => {
    g.strokeStyle = tone(ch, v);
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(p[0]!, -p[1]!);
    for (let i = 2; i < p.length; i += 2) g.lineTo(p[i]!, -p[i + 1]!);
    g.stroke();
  };
  const oval = (ch: Ch, v: number, x: number, y: number, a: number, b: number) => {
    g.fillStyle = tone(ch, v);
    g.beginPath();
    g.ellipse(x, -y, a, b, 0, 0, 7);
    g.fill();
  };
  /** Boyu eninden uzun atkı, enine çizgili */
  const scarf = (x0: number, y0: number, x1: number, y1: number, w: number) => {
    const n = 9;
    for (let i = 0; i < n; i++) {
      const at = (k: number): [number, number] => [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k - Math.sin(k * Math.PI) * 0.05];
      g.lineCap = 'butt';
      limb('scarf', i % 2 ? 1 : 0.4, w, ...at(i / n), ...at((i + 1.08) / n));
      g.lineCap = 'round';
    }
  };
  for (let row = 0; row < ROWS; row++)
    for (let i = 0; i < COLS; i++) {
      g.save();
      g.translate((i + 0.5) * CW, (row + 1) * CH - 3);
      g.scale(CW / CELL_W, CH / CELL_H);
      g.lineCap = g.lineJoin = 'round';
      const wide = 0.9 + r() * 0.24;
      const woman = i % 4 === 1 || i === 6;
      const sit = row === 0;
      const hip = sit ? 0.46 : 0.88;
      const neck = hip + 0.56;
      const s = 0.205 * wide * (woman ? 0.9 : 1);
      // Bacaklar
      if (sit)
        for (const d of [-1, 1]) {
          limb('dark', d < 0 ? 0.8 : 0.55, 0.13, d * 0.1, 0.42, d * 0.12, 0.1);
          oval('dark', d < 0 ? 0.95 : 0.7, d * 0.11, 0.45, 0.085, 0.09);
        }
      else for (const d of [-1, 1]) limb('dark', d < 0 ? 0.8 : 0.5, 0.15, d * 0.085, hip, d * (0.1 + r() * 0.04), 0.05);
      // Gövde: soldan ışık alır, bele daralır
      const body = g.createLinearGradient(-s, 0, s, 0);
      body.addColorStop(0, tone('shirt', 0.86));
      body.addColorStop(0.3, tone('shirt', 1));
      body.addColorStop(1, tone('shirt', 0.46));
      g.fillStyle = body;
      g.beginPath();
      g.moveTo(-0.07, -neck - 0.02);
      g.quadraticCurveTo(-s, -neck, -s - 0.02, -neck + 0.13);
      g.lineTo(-s * 0.86, -hip + 0.05);
      g.lineTo(s * 0.86, -hip + 0.05);
      g.lineTo(s + 0.02, -neck + 0.13);
      g.quadraticCurveTo(s, -neck, 0.07, -neck - 0.02);
      g.fill();
      g.save();
      g.clip();
      // Giysi ayrıntısı: açık mont, göğüs şeridi ya da kıvrım gölgeleri
      if (i % 4 === 2) for (const d of [-1, 1]) limb('dark', d < 0 ? 0.9 : 0.6, 0.17, d * 0.17, neck, d * 0.15, hip - 0.1);
      else if (i % 4 === 3) limb('shirt', 0.5, 0.09, -0.3, neck - 0.24, 0.3, neck - 0.24);
      for (let k = 0; k < 3; k++) limb('shirt', 0.62, 0.016, -s, hip + 0.1 + k * 0.1, s * (r() - 0.2), hip + 0.03 + k * 0.12);
      g.restore();
      // Kollar
      const sh = neck - 0.08;
      const hand = (d: number, ex: number, ey: number, hx: number, hy: number) => {
        const v = d < 0 ? 0.95 : 0.62;
        limb('shirt', v, 0.115, d * (s - 0.02), sh, d * ex, ey);
        // Yarısı kısa kollu
        limb(i % 2 ? 'skin' : 'shirt', v * 0.92, i % 2 ? 0.075 : 0.1, d * ex, ey, d * hx, hy);
        oval('skin', v, d * hx, hy + 0.02, 0.05, 0.06);
      };
      const top = neck + 0.6;
      if (sit) for (const d of [-1, 1]) hand(d, s + 0.05, neck - 0.33, i % 3 ? 0.1 : 0.05, i % 3 ? 0.55 : neck - 0.2);
      else if (row === 1) for (const d of [-1, 1]) hand(d, s + 0.1 + r() * 0.06, neck + 0.16 + r() * 0.08, s + 0.02 + r() * 0.14, top + r() * 0.1);
      else if (row === 2) for (const d of [-1, 1]) hand(d, s + 0.13, neck + 0.17, 0.4, neck + 0.47);
      else {
        const up = i % 2 ? 1 : -1;
        hand(up, s + 0.09, neck + 0.14, s - 0.02, top - 0.02);
        hand(-up, s + 0.06, neck - 0.32, i % 3 ? 0.08 : s + 0.02, i % 3 ? neck - 0.2 : hip);
        if (i % 4 === 0) limb('dark', 1, 0.09, up * (s - 0.02), top + 0.03, up * (s - 0.02), top + 0.12);
      }
      // Boyun, baş, saç
      limb('skin', 0.6, 0.1, 0, neck - 0.02, 0, neck + 0.08);
      const hy = neck + 0.2;
      const face = g.createRadialGradient(-0.045, -hy - 0.02, 0.01, 0, -hy, 0.15);
      face.addColorStop(0, tone('skin', 1));
      face.addColorStop(1, tone('skin', 0.66));
      g.fillStyle = face;
      g.beginPath();
      g.ellipse(0, -hy, 0.092, 0.122, 0, 0, 7);
      g.fill();
      const hat = i === 3 || i === 7;
      if (i !== 5) {
        g.fillStyle = tone(hat ? 'scarf' : 'dark', hat ? 0.4 : 1);
        g.beginPath();
        g.ellipse(0, -hy - 0.035, 0.107, 0.105, 0, Math.PI, 0);
        if (woman) {
          g.lineTo(0.12, -hy + 0.17);
          g.lineTo(0.066, -hy + 0.14);
          g.quadraticCurveTo(0.09, -hy - 0.02, 0, -hy - 0.06);
          g.quadraticCurveTo(-0.09, -hy - 0.02, -0.066, -hy + 0.14);
          g.lineTo(-0.12, -hy + 0.17);
        }
        g.fill();
        if (hat) limb('scarf', 1, 0.035, -0.1, hy + 0.045, 0.1, hy + 0.045);
      }
      for (const d of [-1, 1]) oval('skin', 0.2, d * 0.036, hy + 0.005, 0.013, 0.011);
      if (!sit && row !== 2) oval('skin', 0.12, 0, hy - 0.066, 0.028, 0.03);
      else limb('skin', 0.35, 0.012, -0.025, hy - 0.065, 0.025, hy - 0.065);
      // Atkı: kimi boynuna sarar, kimi başının üstünde açar
      if (row === 2) scarf(-0.47, neck + 0.5, 0.47, neck + 0.5, 0.17);
      else if (i % 3 !== 1) {
        scarf(-0.12, neck + 0.03, 0.12, neck + 0.03, 0.085);
        scarf(0.07, neck, 0.09, neck - 0.32, 0.08);
      }
      g.restore();
    }
  const t = new CanvasTexture(c);
  t.colorSpace = NoColorSpace;
  t.premultiplyAlpha = true;
  t.anisotropy = 2;
  return t;
}

/** Ev sahibi beyaz, lacivert ve altın giyer; araya sivil giysiler karışır. */
const HOME = ['#ffffff', '#f1f4f9', '#e6ebf3', '#ffffff', '#f6f7fa', '#1c3a8f', '#17306f', '#d9a42a'];
const PLAIN = ['#2b303b', '#4a5263', '#6d7687', '#8a4a3c', '#3d5a45', '#9a8f7c', '#2f4a78', '#b9c0cb'];

/** Seyirciler, görünmeyen bölümü çizilmesin diye dilim dilim */
export function makeCrowd(sectors: Seat[][]): { group: Group; uniforms: Record<string, IUniform> } {
  const r = makeRng(1905);
  const mat = material();
  const group = new Group();
  for (const s of sectors) if (s.length) group.add(sector(s, r, mat));
  return { group, uniforms: mat.uniforms };
}

function sector(seats: Seat[], r: () => number, mat: ShaderMaterial): Mesh {
  const n = seats.length;
  const geo = new InstancedBufferGeometry();
  const quad = new PlaneGeometry(1, 1);
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setAttribute('uv', quad.getAttribute('uv'));
  const at = new Float32Array(n * 4);
  const col = new Float32Array(n * 4);
  const rnd = new Float32Array(n * 4);
  const way = new Float32Array(n * 4);
  const c = new Color();
  seats.forEach((s, i) => {
    at.set([s.p.x, s.p.y, s.p.z, s.sun], i * 4);
    way.set(s.way, i * 4);
    const plain = r() < (s.ultra ? 0.06 : 0.24);
    const pal = plain ? PLAIN : HOME;
    c.set(pal[Math.floor(r() * pal.length)]!).multiplyScalar(0.78 + r() * 0.24);
    // Deplasman taraftarının rengi rakiple birlikte değişir
    const away = s.side === 'away' ? (plain || r() < 0.18 ? 0.5 : 1) : 0;
    col.set([c.r, c.g, c.b, away], i * 4);
    rnd.set([r(), r(), s.around, s.ultra ? 1 : 0], i * 4);
  });
  geo.setAttribute('seat', new InstancedBufferAttribute(at, 4));
  geo.setAttribute('tint', new InstancedBufferAttribute(col, 4));
  geo.setAttribute('way', new InstancedBufferAttribute(way, 4));
  geo.setAttribute('rnd', new InstancedBufferAttribute(rnd, 4));
  geo.instanceCount = n;
  geo.boundingSphere = new Sphere().setFromPoints(seats.map((s) => s.p));
  geo.boundingSphere.radius += 3;
  return new Mesh(geo, mat);
}

function material(): ShaderMaterial {
  const mat = new ShaderMaterial({
    uniforms: UniformsUtils.merge([UniformsLib.fog, { uTime: { value: 0 }, uHype: { value: 0 }, uMap: { value: null }, uAway: { value: new Color('#c4122f') } }]),
    fog: true,
    alphaToCoverage: true,
    vertexShader: /* glsl */ `
      attribute vec4 seat, tint, rnd, way;
      uniform float uTime, uHype, uFill; uniform vec3 uAway;
      varying vec2 vUv, vM; varying vec3 vTint, vScarf; varying vec2 vRnd; varying float vSun, vHead, vLit;
      ${LIT}
      #include <fog_pars_vertex>
      void main(){
        vRnd = rnd.xy; vSun = seat.w; vLit = mix(.1, 1., lit(seat.z));
        vTint = tint.w > .9 ? uAway * (.65 + .5 * fract(rnd.x * 17.)) : tint.rgb;
        vScarf = tint.w > 0. ? uAway * .9 : vec3(.012, .035, .20);
        // Coşku arttıkça daha çok kişi ayağa kalkar; kale arkası hep ayaktadır ve birlikte zıplar
        float fan = rnd.w * step(fract(rnd.x * 3.1), .9);
        float up = max(step(rnd.y, uHype * 1.05), fan);
        float hop = mix(abs(sin(uTime * (5. + rnd.x * 2.5) + rnd.y * 40.)) * uHype, abs(sin(uTime * 4.4 + rnd.x * .5)), fan);
        // Çanağı dolaşan Meksika dalgası
        float d = fract(rnd.z - uTime * .05 + (rnd.x - .5) * .006);
        float wave = smoothstep(0., .022, d) * smoothstep(.075, .03, d) * (1. - fan);
        float pose = fract(rnd.x * 41.3);
        float row = up < .5 ? 0. : pose < .42 ? 1. : pose < .7 ? 2. : 3.;
        if (wave > .35){ up = 1.; row = 1.; }
        // Açılışta tribün boştur: herkes merdivenden iner, sırasına girer, yerine oturur
        float go = clamp((uFill - .74 * fract(rnd.x * 7.3 + rnd.y * 3.1)) / .26, 0., 1.);
        bool walk = go < 1.;
        if (walk){ up = 1.; row = 3.; hop = abs(sin(uTime * 13. + rnd.x * 40.)) * .4; }
        // Oturanın dörtgeni küçüktür: boşuna piksel boyanmaz
        vec2 size = up > .5 ? vec2(1.04, 2.24) : vec2(.66, 1.42);
        vM = vec2((uv.x - .5) * size.x, uv.y * size.y);
        vHead = up > .5 ? 1.64 : 1.22;
        vec3 wp = seat.xyz;
        if (walk){
          size *= step(.001, go);
          float slope = seat.y < 10. ? .525 : seat.y < 20. ? .718 : .868;
          wp.xz = go < .5 ? mix(way.zw, way.xy, go * 2.) : mix(way.xy, seat.xz, go * 2. - 1.);
          wp.y += slope * distance(way.xy, way.zw) * max(0., 1. - go * 2.);
          vM = vec2((uv.x - .5) * size.x, uv.y * size.y);
        }
        wp.y += up * hop * .2 - .06;
        vec4 mvPosition = viewMatrix * vec4(wp, 1.);
        float tall = .92 + fract(rnd.y * 7.9) * .16;
        float sway = sin(uTime * (.9 + rnd.y) + rnd.x * 30.) * .03 + fan * sin(uTime * 2.2) * .05;
        mvPosition.x += vM.x * (.95 + rnd.x * .12) + sway * vM.y;
        mvPosition.y += vM.y * tall;
        float cell = floor(fract(rnd.x * 13.7) * ${COLS}.);
        float flip = fract(rnd.y * 31.7) < .5 ? -1. : 1.;
        vUv = vec2((cell + .5 + flip * vM.x / ${CELL_W}) / ${COLS}., 1. - (row + 1. - vM.y / ${CELL_H}) / ${ROWS}.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform float uTime, uHype;
      varying vec2 vUv, vM; varying vec3 vTint, vScarf; varying vec2 vRnd; varying float vSun, vHead, vLit;
      #include <common>
      #include <fog_pars_fragment>
      void main(){
        vec4 t = texture2D(uMap, vUv);
        float a = clamp((t.a - .5) / max(fwidth(t.a), .08) + .5, 0., 1.);
        if (a < .06) discard;
        vec3 m = t.rgb / max(t.a, .05);
        float tone = fract(vRnd.x * 9.7);
        vec3 skin = mix(vec3(.20,.10,.06), vec3(.80,.50,.36), smoothstep(.05, .5, tone));
        vec3 hair = mix(vec3(.022,.020,.022), vec3(.20,.11,.05), pow(fract(vRnd.y * 5.3), 3.) * step(vHead - .2, vM.y));
        float sc = min(m.r, m.b);
        vec3 c = vTint * (m.r - sc) + skin * m.g + hair * (m.b - sc) + mix(vScarf, vec3(.82), smoothstep(.55, .85, sc)) * smoothstep(.1, .35, sc);
        // Projektör yukarıdan vurur: baş ve omuz parlak, bacaklar öndeki sıranın gölgesinde
        vec3 light = mix(vec3(.028,.04,.08), vec3(.33,.355,.42), vSun * vSun);
        c *= vLit * light * (.22 + .9 * smoothstep(.25, 1., vM.y / vHead));
        // Telefon flaşları: coşkuyla çoğalır
        float beat = floor(uTime * 7. + vRnd.x * 91.);
        float pop = step(1. - .0012 - .012 * uHype, fract(sin(beat * 12.9 + vRnd.y * 4711.) * 43758.5));
        c += vec3(5.5, 6., 7.) * pop * smoothstep(.17, .0, length(vM - vec2(0., vHead - .12)));
        // Bazıları maç boyunca telefon ışığını açık tutar
        c += vec3(1.6, 1.8, 2.2) * step(.975, fract(vRnd.y * 91.7)) * smoothstep(.07, .0, length(vM - vec2(.12, vHead - .3)));
        gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  mat.uniforms.uMap!.value = atlas();
  Object.assign(mat.uniforms, { uLit: show.uLit, uFill: show.uFill });
  return mat;
}
