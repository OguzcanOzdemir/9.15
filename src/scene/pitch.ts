import {
  BufferAttribute, BufferGeometry, Color, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshLambertMaterial,
  MeshStandardMaterial, PlaneGeometry, Vector4, type Material, type Texture,
} from 'three';
import { PITCH_L, PITCH_W, POST_R } from '../physics/constants';
import { makeRng } from '../physics/rng';
import type { Setup } from '../physics/setup';

/** Çizgi, biçme şeridi ve köpük hesabı; zemin ve çim yaprakları aynı fonksiyonu kullanır. */
const COMMON = /* glsl */ `
uniform vec4 uFoam;   // baraj köpüğü: iki uç (x,z)
uniform vec4 uSpot;   // topun yeri (x,z) ve kaleye yön
float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash21(i), hash21(i+vec2(1,0)), f.x), mix(hash21(i+vec2(0,1)), hash21(i+vec2(1,1)), f.x), f.y); }
float seg(vec2 p, vec2 a, vec2 b){ vec2 d = b - a; return length(p - a - d * clamp(dot(p-a, d)/dot(d,d), 0., 1.)); }
float boxLine(vec2 p, float hw, float depth){ // kale çizgisine yaslı dikdörtgen
  vec2 q = vec2(abs(p.x), p.y);
  return min(seg(q, vec2(hw, 0.), vec2(hw, depth)), seg(q, vec2(0., depth), vec2(hw, depth))); }
float lineDist(vec2 p){
  float L = ${PITCH_L.toFixed(1)}, W = ${(PITCH_W / 2).toFixed(1)};
  p.y = min(p.y, L - p.y);          // iki yarı saha simetrik
  vec2 q = vec2(abs(p.x), p.y);
  float d = seg(q, vec2(0.,0.), vec2(W, 0.));
  d = min(d, seg(q, vec2(W, 0.), vec2(W, L*.5)));
  d = min(d, seg(q, vec2(0., L*.5), vec2(W, L*.5)));
  d = min(d, boxLine(p, 20.16, 16.5));
  d = min(d, boxLine(p, 9.16, 5.5));
  d = min(d, length(q - vec2(0., 11.)) - .06);
  if (p.y > 16.5) d = min(d, abs(length(q - vec2(0., 11.)) - 9.15));
  d = min(d, abs(length(q - vec2(0., L*.5)) - 9.15));
  if (q.x < W && p.y > 0.) d = min(d, abs(length(q - vec2(W, 0.)) - 1.));
  return d; }
float paint(vec2 p, float aa){
  float d = lineDist(p + vec2(0., ${POST_R.toFixed(2)}));
  float w = .06;
  float edge = (vnoise(p * 60.) - .5) * .018;
  return (1. - smoothstep(w - aa, w + aa, d + edge)) * (.82 + .18 * vnoise(p * 34.)); }
float foam(vec2 p, float aa){
  float n = vnoise(p * 26.) * .045 + vnoise(p * 70.) * .02;
  float a = 1. - smoothstep(.05 - aa, .06 + aa, seg(p, uFoam.xy, uFoam.zw) + n - .02);
  vec2 r = p - uSpot.xy; float l = length(r);
  float front = dot(r / max(l, 1e-4), uSpot.zw);
  float b = (1. - smoothstep(.035 - aa, .05 + aa, abs(l - .235) + n - .02)) * smoothstep(.35, .5, front);
  return clamp(max(a, b), 0., 1.); }
float mow(vec2 p){ // 5,5 m'lik biçme şeritleri
  float s = sin(p.y * 3.14159265 / 5.5);
  return smoothstep(-.06, .06, s); }
`;

export interface Pitch {
  group: Group;
  setup: (s: Setup) => void;
  update: (time: number) => void;
  /** Yakından bakılınca yaprakların kıvrımı da çizilir */
  fine: (on: boolean) => void;
}

export function makePitch(grass: Texture, normal: Texture, tufts: number): Pitch {
  const group = new Group();
  const uniforms = { uFoam: { value: new Vector4() }, uSpot: { value: new Vector4() }, uTime: { value: 0 }, uPatch: { value: new Vector4() } };

  const mat = new MeshStandardMaterial({ map: grass, normalMap: normal, roughness: 0.92, envMapIntensity: 0.4 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPitch;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPitch = (modelMatrix * vec4(position,1.)).xz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vPitch;\n${COMMON}`)
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        float dist = length(vViewPosition);
        vec3 near = texture2D(map, vPitch / 1.7).rgb;
        vec3 far = texture2D(map, vPitch.yx / 7.3 + .37).rgb;
        vec3 tex = mix(near, far, smoothstep(3., 22., dist) * .75);
        float lum = dot(tex, vec3(.3, .59, .11));
        // Dokunun ayrıntısı korunur, rengi maç çimine çekilir
        vec3 turf = mix(vec3(.034, .100, .034), vec3(.060, .160, .048), mow(vPitch));
        turf *= mix(1., lum / .115, .85);
        float patchy = vnoise(vPitch * .22) * .5 + vnoise(vPitch * .9) * .3 + vnoise(vPitch * 3.1) * .2;
        turf *= .78 + .44 * patchy;
        turf = mix(turf, turf * vec3(1.35, 1.12, .8), smoothstep(.62, .85, patchy) * .35);
        // Kale ağzında aşınma
        float worn = smoothstep(3.4, .3, length(vec2(vPitch.x * .75, vPitch.y - .9)));
        turf = mix(turf, vec3(.20, .19, .08) * (.6 + lum * 3.), worn * .42 * vnoise(vPitch * 5.));
        // Işık havuzu: projektörler ceza sahasını parlatır, kenarlar karanlıkta kalır
        turf *= mix(.42, 1.12, smoothstep(40., 8., length((vPitch - vec2(0., 12.)) * vec2(1.15, 1.))));
        float aa = clamp(fwidth(vPitch.y) + fwidth(vPitch.x), .002, .3) * .6;
        float ln = paint(vPitch, aa);
        float out_ = step(${(PITCH_W / 2 + 4).toFixed(1)}, abs(vPitch.x)) + step(vPitch.y, -5.2);
        turf = mix(turf, vec3(.030, .040, .070) * (.8 + .25 * lum * 4.), clamp(out_, 0., 1.));
        diffuseColor.rgb = mix(turf, vec3(.92, .95, .9), ln * .92);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.95), foam(vPitch, aa));`,
      )
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        vec3 nm = texture2D(normalMap, vPitch / 1.7).xyz * 2. - 1.;
        float nk = .9 * (1. - smoothstep(4., 26., dist));
        normal = normalize(normal + (viewMatrix * vec4(nm.x * nk, 0., -nm.y * nk, 0.)).xyz);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.95, .8, mow(vPitch));');
  };
  const plane = new Mesh(new PlaneGeometry(190, 190).rotateX(-Math.PI / 2), mat);
  plane.position.z = 45;
  plane.receiveShadow = true;
  group.add(plane);

  const blades = makeBlades(tufts, uniforms);
  group.add(blades.mesh);

  return {
    group,
    setup(s) {
      const w = s.wall;
      const a = w[0]!;
      const b = w[w.length - 1]!;
      // Çizgi barajın top tarafında, 9,15 m'de; ayakların hemen önünde
      const dx = s.ball.x - a.x;
      const dz = s.ball.z - a.z;
      const l = Math.hypot(dx, dz);
      const ox = (dx / l) * 0.26;
      const oz = (dz / l) * 0.26;
      const ex = (b.x - a.x) / Math.max(1, w.length - 1);
      const ez = (b.z - a.z) / Math.max(1, w.length - 1);
      uniforms.uFoam.value.set(a.x + ox - ex * 0.9, a.z + oz - ez * 0.9, b.x + ox + ex * 0.9, b.z + oz + ez * 0.9);
      const d = Math.hypot(s.ball.x, s.ball.z);
      uniforms.uSpot.value.set(s.ball.x, s.ball.z, -s.ball.x / d, -s.ball.z / d);
      uniforms.uPatch.value.set(s.ball.x, s.ball.z, -s.ball.x / d, -s.ball.z / d);
    },
    update(time) {
      uniforms.uTime.value = time;
    },
    fine: blades.fine,
  };
}

/** Topun çevresindeki tek tek çim yaprakları */
function makeBlades(count: number, uniforms: Record<string, { value: unknown }>): { mesh: Mesh; fine: (on: boolean) => void } {
  const r = makeRng(915);
  const per = 9;
  const pos: number[] = [];
  const tip: number[] = [];
  const idx: number[] = [];
  /** Oyun kamerasından bir pikselden ince görünen yaprağa tek üçgen yeter */
  const thin: number[] = [];
  for (let i = 0; i < per; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * 0.055;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    const h = 0.022 + r() * 0.016;
    const w = 0.0017 + r() * 0.0012;
    const f = r() * Math.PI * 2;
    const lean = 0.004 + r() * 0.014;
    const wx = Math.cos(f) * w;
    const wz = Math.sin(f) * w;
    const lx = -Math.sin(f) * lean;
    const lz = Math.cos(f) * lean;
    const o = pos.length / 3;
    const k = 1.35;
    pos.push(x - wx, 0, z - wz, x + wx, 0, z + wz, x - wx * 0.8 + lx * 0.35, h * 0.6, z - wz * 0.8 + lz * 0.35, x + wx * 0.8 + lx * 0.35, h * 0.6, z + wz * 0.8 + lz * 0.35, x + lx, h, z + lz, x - wx * k, 0, z - wz * k, x + wx * k, 0, z + wz * k);
    tip.push(0, 0, 0.6, 0.6, 1, 0, 0);
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4);
    thin.push(o + 5, o + 6, o + 4);
  }
  const g = new InstancedBufferGeometry();
  const base = new BufferGeometry();
  base.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('position', base.getAttribute('position'));
  g.setAttribute('tip', new BufferAttribute(new Float32Array(tip), 1));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3));
  g.setIndex([...idx, ...thin]);
  g.setDrawRange(idx.length, thin.length);
  // Yama: vuranın arkasından ileri doğru, yakına yoğunlaşan dağılım
  const inst = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const f = r() ** 1.45;
    const along = -3.6 + f * 11;
    const wide = 1.5 + f * 4.2;
    inst.set([along, (r() * 2 - 1) * wide, r() * Math.PI * 2, 0.75 + r() * 0.5], i * 4);
  }
  g.setAttribute('inst', new InstancedBufferAttribute(inst, 4));
  g.instanceCount = count;
  const m: Material = new MeshLambertMaterial({ color: new Color(1, 1, 1) });
  m.side = 2;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 inst; attribute float tip; uniform vec4 uPatch; uniform float uTime; varying vec2 vPitch; varying float vTip; varying float vRnd;`)
      .replace('#include <begin_vertex>', /* glsl */ `
        vec2 fw = uPatch.zw; vec2 rt = vec2(-fw.y, fw.x);
        vec2 c = uPatch.xy + fw * inst.x + rt * inst.y;
        float cs = cos(inst.z), sn = sin(inst.z);
        vec3 transformed = position * inst.w;
        transformed.xz = mat2(cs, sn, -sn, cs) * transformed.xz;
        float edge = smoothstep(7.4, 4.5, inst.x) * smoothstep(-3.6, -3.1, inst.x) * smoothstep(1., .72, abs(inst.y) / (1.5 + max(0., inst.x + 3.6) * .39));
        transformed.y *= edge;
        // Top ve ayak altında ezilen çim
        float crush = smoothstep(.05, .13, length(c - uPatch.xy));
        transformed.y *= mix(.25, 1., crush);
        float wind = sin(uTime * 1.7 + c.x * 1.3 + c.y * .9) * .003 + sin(uTime * 3.1 + c.x * 4.) * .0015;
        transformed.xz += wind * tip * tip + c;
        vPitch = transformed.xz; vTip = tip; vRnd = fract(inst.z * 7.13);`);
    s.fragmentShader = s.fragmentShader
      // İki yüzde de yukarı bakan normal: yapraklar zeminle aynı ışığı alır
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <common>', `#include <common>\nvarying vec2 vPitch; varying float vTip; varying float vRnd;\n${COMMON}`)
      .replace('#include <map_fragment>', /* glsl */ `
        vec3 turf = mix(vec3(.038, .115, .037), vec3(.066, .180, .052), mow(vPitch));
        // Bir pikselden ince yaprakta ara değer 0..1'in çok dışına taşar, renk eksiye düşerdi
        float tipK = clamp(vTip, 0., 1.);
        turf *= mix(.45, 1.45, tipK) * (.75 + .5 * vRnd);
        turf = mix(turf, vec3(.12, .14, .04), step(.93, vRnd) * .5);
        diffuseColor.rgb = mix(turf, vec3(.92, .95, .9), paint(vPitch, .004) * .85 * tipK);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.95), foam(vPitch, .004) * smoothstep(.1, .5, tipK));`);
  };
  const mesh = new Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  return { mesh, fine: (on) => (on ? g.setDrawRange(0, idx.length) : g.setDrawRange(idx.length, thin.length)) };
}

