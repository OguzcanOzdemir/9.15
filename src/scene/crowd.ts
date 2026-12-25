import {
  CanvasTexture, Color, InstancedBufferAttribute, Group, InstancedBufferGeometry, Mesh, NoColorSpace, PlaneGeometry, ShaderMaterial, Sphere, UniformsLib, UniformsUtils, Vector3, type IUniform,
} from 'three';
import { makeRng } from '../physics/rng';

export interface Seat {
  p: Vector3;
  /** Projektör ışığı 0..1 */
  sun: number;
  side: 'home' | 'away';
  /** Çanağın çevresindeki yeri 0..1; Meksika dalgası bununla ilerler */
  around: number;
  /** Kale arkasında hep ayakta zıplayan tribün */
  ultra: boolean;
}

const COLS = 8;
const CW = 128;
const CH = 192;

/**
 * Seyirci çizimleri: üst sırada oturanlar, altta kollarını kaldıranlar.
 * Kanallar: kırmızı forma, yeşil ten, mavi saç; renk gölgelendiricide verilir.
 */
function atlas(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = COLS * CW;
  c.height = 2 * CH;
  const g = c.getContext('2d')!;
  const shade = (ch: 0 | 1 | 2, v: number) => `rgb(${[0, 1, 2].map((i) => (i === ch ? Math.round(v * 255) : 0)).join()})`;
  for (let row = 0; row < 2; row++)
    for (let i = 0; i < COLS; i++) {
      const up = row === 1;
      const wide = [1, 0.9, 1.08, 0.86, 1, 0.94, 1.12, 0.88][i]!;
      g.save();
      g.translate(i * CW + CW / 2, row * CH);
      g.lineCap = 'round';
      g.lineJoin = 'round';
      const body = g.createLinearGradient(-30, 0, 32, 0);
      body.addColorStop(0, shade(0, 1));
      body.addColorStop(0.55, shade(0, 0.86));
      body.addColorStop(1, shade(0, 0.58));
      const limb = (ch: 0 | 1, v: number, w: number, pts: number[]) => {
        g.strokeStyle = shade(ch, v);
        g.lineWidth = w;
        g.beginPath();
        g.moveTo(pts[0]!, pts[1]!);
        for (let k = 2; k < pts.length; k += 2) g.lineTo(pts[k]!, pts[k + 1]!);
        g.stroke();
      };
      const s = 27 * wide;
      const neck = 72;
      // Gövde: omuzdan bele daralan yuvarlak hatlar
      g.fillStyle = body;
      g.beginPath();
      g.moveTo(-9, neck - 3);
      g.quadraticCurveTo(-s, neck, -s - 2, neck + 20);
      g.lineTo(-s * 0.82, CH);
      g.lineTo(s * 0.82, CH);
      g.lineTo(s + 2, neck + 20);
      g.quadraticCurveTo(s, neck, 9, neck - 3);
      g.fill();
      if (i % 4 === 1) {
        // Çubuklu forma
        g.save();
        g.clip();
        g.fillStyle = shade(0, 0.42);
        for (let x = -40; x < 40; x += 16) g.fillRect(x, 60, 7, CH);
        g.restore();
      }
      for (const d of [-1, 1]) {
        const v = d < 0 ? 0.92 : 0.6;
        if (up) {
          const lean = [6, 14, 2, 18, 10, 4, 16, 8][(i + (d > 0 ? 3 : 0)) % 8]!;
          limb(0, v, 17, [d * (s - 5), neck + 13, d * (s + 9 + lean * 0.4), neck - 14]);
          limb(1, d < 0 ? 0.98 : 0.8, 11, [d * (s + 9 + lean * 0.4), neck - 14, d * (s + 4 + lean), 18]);
        } else {
          limb(0, v * 0.86, 17, [d * (s - 2), neck + 18, d * (s + 5), neck + 52]);
          limb(1, d < 0 ? 0.92 : 0.74, 12, i % 3 ? [d * (s + 5), neck + 56, d * (s - 12), neck + 82] : [d * (s + 5), neck + 56, d * 7, neck + 48]);
        }
      }
      // Boyun, baş, saç
      g.fillStyle = shade(1, 0.66);
      g.fillRect(-7, neck - 14, 14, 17);
      const face = g.createRadialGradient(-7, 40, 3, 0, 44, 25);
      face.addColorStop(0, shade(1, 1));
      face.addColorStop(1, shade(1, 0.74));
      g.fillStyle = face;
      g.beginPath();
      g.ellipse(0, 44, 15.5, 19.5, 0, 0, 7);
      g.fill();
      const hat = i === 2 || i === 7;
      g.fillStyle = hat ? shade(0, 0.95) : shade(2, 1);
      if (i !== 5) {
        g.beginPath();
        g.ellipse(0, 36, 17.5, 16.5, 0, Math.PI, 0);
        if (i === 1 || i === 3) {
          g.lineTo(19, 70);
          g.lineTo(11, 66);
          g.lineTo(12, 36);
          g.lineTo(-12, 36);
          g.lineTo(-11, 66);
          g.lineTo(-19, 70);
        }
        g.fill();
        if (hat) g.fillRect(-19, 33, 38, 5);
      }
      g.fillStyle = shade(1, 0.3);
      g.fillRect(-8, 42, 4, 3);
      g.fillRect(4, 42, 4, 3);
      if (up) {
        g.beginPath();
        g.ellipse(0, 54, 4.5, 4, 0, 0, 7);
        g.fill();
      } else g.fillRect(-4, 54, 8, 2);
      g.restore();
    }
  const t = new CanvasTexture(c);
  t.colorSpace = NoColorSpace;
  t.premultiplyAlpha = true;
  t.anisotropy = 2;
  return t;
}

const HOME = ['#ffffff', '#f3f6fa', '#e4eaf2', '#ffffff', '#1f55c4', '#d8ff3e'];
const AWAY = ['#ff6a3d', '#f2502b', '#ff8a5c', '#ffffff', '#fbeee6', '#3a3f4a'];
const PLAIN = ['#5b8fd6', '#f2c14b', '#e8eef2', '#d8637a', '#7fb069', '#38507a', '#f7a072', '#b9c6d3', '#ffffff', '#8d6cab'];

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
  const quad = new PlaneGeometry(0.74, 1.11).translate(0, 0.52, 0);
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setAttribute('uv', quad.getAttribute('uv'));
  const at = new Float32Array(n * 4);
  const col = new Float32Array(n * 3);
  const rnd = new Float32Array(n * 4);
  const c = new Color();
  seats.forEach((s, i) => {
    at.set([s.p.x, s.p.y, s.p.z, s.sun], i * 4);
    const pal = r() < 0.36 ? PLAIN : s.side === 'home' ? HOME : AWAY;
    c.set(pal[Math.floor(r() * pal.length)]!).multiplyScalar(0.86 + r() * 0.18);
    col.set([c.r, c.g, c.b], i * 3);
    rnd.set([r(), r(), s.around, s.ultra ? 1 : 0], i * 4);
  });
  geo.setAttribute('seat', new InstancedBufferAttribute(at, 4));
  geo.setAttribute('tint', new InstancedBufferAttribute(col, 3));
  geo.setAttribute('rnd', new InstancedBufferAttribute(rnd, 4));
  geo.instanceCount = n;
  geo.boundingSphere = new Sphere().setFromPoints(seats.map((s) => s.p));
  geo.boundingSphere.radius += 2;
  return new Mesh(geo, mat);
}

function material(): ShaderMaterial {
  const mat = new ShaderMaterial({
    uniforms: UniformsUtils.merge([UniformsLib.fog, { uTime: { value: 0 }, uHype: { value: 0 }, uMap: { value: null } }]),
    fog: true,
    alphaToCoverage: true,
    vertexShader: /* glsl */ `
      attribute vec4 seat; attribute vec3 tint; attribute vec4 rnd;
      uniform float uTime, uHype;
      varying vec2 vUv, vCell; varying vec3 vTint; varying vec2 vRnd; varying float vSun; varying float vY;
      #include <fog_pars_vertex>
      void main(){ vCell = uv;
        vTint = tint; vRnd = rnd.xy; vSun = seat.w; vY = uv.y;
        // Coşku arttıkça daha çok kişi ayağa kalkar; kale arkası hep ayaktadır ve birlikte zıplar
        float fan = rnd.w * step(fract(rnd.x * 3.1), .8);
        float up = max(step(rnd.y, uHype * 1.05), fan);
        float hop = mix(abs(sin(uTime * (5. + rnd.x * 2.5) + rnd.y * 40.)) * (.3 + uHype), abs(sin(uTime * 4.4 + rnd.x * .5)), fan);
        // Çanağı dolaşan Meksika dalgası
        float d = fract(rnd.z - uTime * .05 + (rnd.x - .5) * .006);
        float wave = smoothstep(0., .022, d) * smoothstep(.075, .03, d) * (1. - fan);
        up = max(up, step(.35, wave));
        // Ayağa kalkanın yalnızca üstü yükselir, beli sırada kalır
        vec3 wp = seat.xyz; wp.y += max(up * (.2 + .22 * hop), wave * .42) * step(.3, uv.y) - .16;
        vec4 mvPosition = viewMatrix * vec4(wp, 1.);
        float flip = fract(rnd.y * 31.7) < .5 ? -1. : 1.;
        mvPosition.x += position.x * (.93 + rnd.x * .16) + sin(uTime * (.9 + rnd.y) + rnd.x * 30.) * .05 * uv.y;
        mvPosition.y += position.y * (.9 + fract(rnd.y * 7.9) * .18);
        float cell = floor(fract(rnd.x * 13.7) * ${COLS}.);
        vec2 q = vec2(flip < 0. ? 1. - uv.x : uv.x, uv.y);
        vUv = vec2((cell + clamp(q.x, .02, .98)) / ${COLS}., (q.y * .985 + (up > .5 ? .005 : 1.005)) * .5);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform float uTime, uHype; varying vec2 vCell; varying vec2 vUv; varying vec3 vTint; varying vec2 vRnd; varying float vSun; varying float vY;
      #include <common>
      #include <fog_pars_fragment>
      void main(){
        vec4 t = texture2D(uMap, vUv);
        float a = clamp((t.a - .5) / max(fwidth(t.a), .08) + .5, 0., 1.);
        if (a < .06) discard;
        vec3 m = t.rgb / max(t.a, .05);
        float tone = fract(vRnd.x * 9.7);
        vec3 skin = mix(vec3(.24,.12,.07), vec3(.86,.55,.40), smoothstep(.05, .5, tone));
        vec3 hair = mix(vec3(.025,.02,.018), vec3(.30,.17,.07), pow(fract(vRnd.y * 5.3), 2.5));
        vec3 c = vTint * m.r + skin * m.g + hair * m.b;
        // Projektör ışığı aşağıda güçlü, yukarıda sönük; alt taraf öndeki sıranın gölgesinde kalır
        vec3 light = mix(vec3(.03,.045,.09), vec3(.31,.345,.43), vSun * vSun);
        c *= light * (.45 + .55 * smoothstep(.12, .6, vY));
        // Telefon flaşları: coşkuyla çoğalır
        float beat = floor(uTime * 7. + vRnd.x * 91.);
        float pop = step(1. - .0012 - .012 * uHype, fract(sin(beat * 12.9 + vRnd.y * 4711.) * 43758.5));
        c += vec3(5.5, 6., 7.) * pop * smoothstep(.22, .0, length(vCell - vec2(.5, .62)));
        // Bazıları maç boyunca telefon ışığını açık tutar
        c += vec3(1.6, 1.8, 2.2) * step(.965, fract(vRnd.y * 91.7)) * smoothstep(.09, .0, length(vCell - vec2(.62, .5)));
        gl_FragColor = vec4(c, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  mat.uniforms.uMap!.value = atlas();
  return mat;
}
