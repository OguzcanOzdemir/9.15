import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Points, PointsMaterial, RepeatWrapping, ShaderMaterial, SRGBColorSpace, UniformsLib, UniformsUtils, Vector3,
} from 'three';
import { makeRng } from '../physics/rng';

/** Projektör direkleri: ışık yönleri de buradan gelir. */
export const TOWERS = [new Vector3(-46, 34, -26), new Vector3(46, 34, -26), new Vector3(-50, 34, 62), new Vector3(50, 34, 62)];

export interface Stadium {
  group: Group;
  update: (time: number, excitement: number) => void;
}

interface Bank {
  /** Alt sıranın iki ucu */
  a: Vector3;
  b: Vector3;
  /** Yükselen sıraların yatay yönü */
  out: Vector3;
}

const ROWS = 24;
const RISE = 0.52;
const RUN = 0.82;
const FRONT_H = 1.7;

export function makeStadium(crowd: number): Stadium {
  const group = new Group();
  const Z0 = -11;
  const X0 = 43;
  const banks: Bank[] = [
    { a: new Vector3(-X0 + 4, 0, Z0), b: new Vector3(X0 - 4, 0, Z0), out: new Vector3(0, 0, -1) },
    { a: new Vector3(-X0, 0, 100), b: new Vector3(-X0, 0, Z0 + 4), out: new Vector3(-1, 0, 0) },
    { a: new Vector3(X0, 0, Z0 + 4), b: new Vector3(X0, 0, 100), out: new Vector3(1, 0, 0) },
    { a: new Vector3(X0 - 4, 0, 116), b: new Vector3(-X0 + 4, 0, 116), out: new Vector3(0, 0, 1) },
  ];
  // Köşeleri kapatan çapraz bloklar
  const d = Math.SQRT1_2;
  banks.push({ a: new Vector3(-X0, 0, Z0 + 4), b: new Vector3(-X0 + 4, 0, Z0), out: new Vector3(-d, 0, -d) });
  banks.push({ a: new Vector3(X0 - 4, 0, Z0), b: new Vector3(X0, 0, Z0 + 4), out: new Vector3(d, 0, -d) });

  const pos: number[] = [];
  const top = FRONT_H + ROWS * RISE;
  const depth = ROWS * RUN;
  for (const k of banks) {
    const flare = k.out.x !== 0 && k.out.z !== 0 ? depth * 1.05 : 0;
    const dir = k.b.clone().sub(k.a).normalize();
    const at = (p: Vector3, o: number, y: number, s: number) => p.clone().addScaledVector(k.out, o).addScaledVector(dir, (s * flare * o) / depth).setY(y);
    const quad = (p: Vector3[]) => [0, 1, 2, 0, 2, 3].forEach((i) => pos.push(p[i]!.x, p[i]!.y, p[i]!.z));
    quad([at(k.a, 0, 0, -1), at(k.b, 0, 0, 1), at(k.b, 0, FRONT_H, 1), at(k.a, 0, FRONT_H, -1)]);
    quad([at(k.a, 0, FRONT_H, -1), at(k.b, 0, FRONT_H, 1), at(k.b, depth, top, 1), at(k.a, depth, top, -1)]);
    quad([at(k.a, depth, top, -1), at(k.b, depth, top, 1), at(k.b, depth, top + 9, 1), at(k.a, depth, top + 9, -1)]);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  group.add(new Mesh(g, new MeshStandardMaterial({ color: 0x1b2430, roughness: 0.95, side: DoubleSide, envMapIntensity: 0.4 })));

  // Çatı saçağı ve altındaki ışık şeridi
  const roof = new MeshStandardMaterial({ color: 0x10161e, roughness: 0.8, side: DoubleSide });
  const strip = new MeshBasicMaterial({ color: new Color(2.4, 2.6, 2.9) });
  for (const k of banks.slice(0, 4)) {
    const l = k.a.distanceTo(k.b) + depth;
    const c = k.a.clone().add(k.b).multiplyScalar(0.5).addScaledVector(k.out, depth * 0.62);
    const m = new Mesh(new BoxGeometry(l, 0.7, depth * 0.95), roof);
    m.position.copy(c).setY(top + 8.5);
    m.rotation.y = Math.atan2(k.out.x, k.out.z);
    group.add(m);
    const s = new Mesh(new BoxGeometry(l * 0.94, 0.12, 0.25), strip);
    s.position.copy(c).addScaledVector(k.out, -depth * 0.46).setY(top + 8.05);
    s.rotation.y = m.rotation.y;
    group.add(s);
  }

  const crowdMesh = makeCrowd(banks, crowd);
  group.add(crowdMesh);
  group.add(makeBoards());
  const lamps = makeLamps();
  group.add(lamps);
  const mat = crowdMesh.material as ShaderMaterial;
  return {
    group,
    update(time, excitement) {
      mat.uniforms.uTime!.value = time;
      mat.uniforms.uHype!.value = excitement;
      const t = boardTexture;
      if (t) t.offset.x = Math.floor(time / 6) * 0.25;
    },
  };
}

/** Seyirciler: tek çizimde binlerce küçük siluet */
function makeCrowd(banks: Bank[], count: number): Mesh {
  const r = makeRng(1905);
  const geo = new InstancedBufferGeometry();
  const quad = new PlaneGeometry(0.62, 1.05).translate(0, 0.52, 0);
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setAttribute('uv', quad.getAttribute('uv'));
  const lengths = banks.map((b, i) => b.a.distanceTo(b.b) * (i === 3 ? 0.35 : i === 0 ? 1.5 : 0.8) + (i > 3 ? 10 : 0));
  const sum = lengths.reduce((a, b) => a + b, 0);
  const at = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const rnd = new Float32Array(count * 2);
  const c = new Color();
  // Ev sahibi tribünü turkuaz, karşı taraf kiremit ağırlıklı
  const home = ['#19b8ae', '#0f7f86', '#e9efee', '#d5dcdc'];
  const away = ['#d9512f', '#8f2f22', '#23262b', '#e4dcd2'];
  const plain = ['#2a3340', '#3c4656', '#59606b', '#7b5a48', '#8b8f94', '#20262e'];
  const depth = ROWS * RUN;
  for (let i = 0; i < count; i++) {
    let x = r() * sum;
    let b = 0;
    while (b < banks.length - 1 && x > lengths[b]!) x -= lengths[b++]!;
    const k = banks[b]!;
    const row = Math.floor(r() * ROWS);
    const flare = b > 3 ? (depth * 1.05 * row) / ROWS : 0;
    const dir = k.b.clone().sub(k.a);
    const L = dir.length() + 2 * flare;
    dir.normalize();
    // Koltuk aralığına oturt, merdiven boşluğu bırak
    let s = Math.round((r() * L) / 0.56) * 0.56;
    if (s % 13 < 1.2) s += 1.3;
    const p = k.a.clone().addScaledVector(dir, s - flare).addScaledVector(k.out, (row + 0.35) * RUN);
    at.set([p.x, FRONT_H + row * RISE + 0.05, p.z], i * 3);
    const pal = r() < 0.38 ? plain : p.x > 14 && b === 0 ? away : home;
    c.set(pal[Math.floor(r() * pal.length)]!).multiplyScalar(0.55 + r() * 0.5);
    col.set([c.r, c.g, c.b], i * 3);
    rnd.set([r(), r()], i * 2);
  }
  geo.setAttribute('seat', new InstancedBufferAttribute(at, 3));
  geo.setAttribute('tint', new InstancedBufferAttribute(col, 3));
  geo.setAttribute('rnd', new InstancedBufferAttribute(rnd, 2));
  geo.instanceCount = count;
  const mat = new ShaderMaterial({
    uniforms: UniformsUtils.merge([UniformsLib.fog, { uTime: { value: 0 }, uHype: { value: 0 } }]),
    fog: true,
    vertexShader: /* glsl */ `
      attribute vec3 seat; attribute vec3 tint; attribute vec2 rnd;
      uniform float uTime, uHype; varying vec2 vUv; varying vec3 vTint; varying vec2 vRnd; varying float vUp;
      #include <fog_pars_vertex>
      void main(){
        vUv = uv; vTint = tint; vRnd = rnd;
        float up = step(rnd.y, .25 + uHype * .75);
        vUp = up * smoothstep(.35, .9, uHype) * step(.35, rnd.x);
        float hop = abs(sin(uTime * (5. + rnd.x * 2.5) + rnd.y * 40.)) * .24 * uHype * up;
        vec3 wp = seat; wp.y += hop + up * .22 * uHype;
        vec4 mvPosition = viewMatrix * vec4(wp, 1.);
        mvPosition.x += position.x * (.92 + rnd.x * .2) + sin(uTime * .8 + rnd.x * 30.) * .02;
        mvPosition.y += position.y * (.9 + rnd.y * .22);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uHype; varying vec2 vUv; varying vec3 vTint; varying vec2 vRnd; varying float vUp;
      #include <common>
      #include <fog_pars_fragment>
      void main(){
        vec2 p = vec2((vUv.x - .5) * .62, vUv.y * 1.05);
        float head = length((p - vec2(0., .84)) * vec2(1.12, 1.)) - .102;
        vec2 q = abs(p) - vec2(.0, 0.);
        float body = max(q.x - (.225 - smoothstep(.5, .72, p.y) * .13), p.y - .72);
        float arms = max(abs(abs(p.x) - (.17 + (p.y - .6) * .16)) - .04, max(.5 - p.y, p.y - 1.03));
        float d = min(head, body); if (vUp > .5) d = min(d, arms);
        if (d > 0.) discard;
        vec3 skin = mix(vec3(.30,.17,.11), vec3(.62,.42,.31), fract(vRnd.x * 9.7));
        vec3 hair = 1.6 * mix(vec3(.03,.025,.02), vec3(.18,.12,.07), fract(vRnd.y * 5.3));
        vec3 c = vTint;
        if (head < 0.) c = p.y > .84 + .08 * fract(vRnd.y * 3.7) ? hair : skin;
        else if (vUp > .5 && arms < 0. && p.y > .74) c = skin;
        float g = dot(c, vec3(.3, .59, .11));
        c = mix(vec3(g), c, .72);
        // Omuz ve kol gölgesi silueti yuvarlatır; tribün sahadan karanlıktır
        c *= .10 + .20 * smoothstep(.15, .8, p.y);
        c *= 1. - .55 * smoothstep(.08, .24, abs(p.x)) * step(0., head);
        c *= .75 + .5 * fract(vRnd.x * 17.3);
        // Arada parlayan telefon ışıkları
        float fl = step(.9965, fract(sin(dot(vRnd, vec2(91.7, 37.3)) + floor(uTime * 2.2)) * 4375.5));
        c += fl * vec3(1.6, 1.7, 1.9) * smoothstep(.06, .0, length(p - vec2(.08, .55)));
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const m = new Mesh(geo, mat);
  m.frustumCulled = false;
  return m;
}

let boardTexture: CanvasTexture | null = null;

/** Kale arkası ve kenarlardaki ışıklı panolar. Yazılar oyuna özgüdür, sponsor adı yoktur. */
function makeBoards(): Group {
  const W = 2048;
  const H = 64;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const items: [string, string, string][] = [
    ['9.15', '#0b1420', '#e6f24b'],
    ['ON FRİKİK · TEK REKOR', '#0f7f86', '#ffffff'],
    ['BARAJ 9,15 METRE', '#e9efee', '#0b1420'],
    ['DOKSANA VUR', '#c9432a', '#ffffff'],
  ];
  items.forEach(([t, bg, fg], i) => {
    const x = (i * W) / 4;
    g.fillStyle = bg;
    g.fillRect(x, 0, W / 4, H);
    g.fillStyle = fg;
    g.font = '800 50px "Sofia Sans Extra Condensed Variable", "Arial Narrow", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(t, x + W / 8, H / 2 + 3);
  });
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  t.anisotropy = 4;
  boardTexture = t;
  const front = new MeshBasicMaterial({ map: t, color: new Color(0.85, 0.85, 0.85) });
  const group = new Group();
  const add = (len: number, x: number, z: number, ry: number) => {
    const p = new PlaneGeometry(len, 0.9);
    const uv = p.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * len) / 32);
    const m = new Mesh(p, front);
    m.position.set(x, 0.5, z);
    m.rotation.y = ry;
    group.add(m);
  };
  add(72, 0, -6.2, 0);
  add(110, -39, 49, Math.PI / 2);
  add(110, 39, 49, -Math.PI / 2);
  return group;
}

function makeLamps(): Group {
  const group = new Group();
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  rg.addColorStop(0, 'rgba(255,255,255,1)');
  rg.addColorStop(0.12, 'rgba(235,244,255,.55)');
  rg.addColorStop(0.4, 'rgba(190,215,255,.1)');
  rg.addColorStop(1, 'rgba(180,210,255,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, 128, 128);
  const glow = new CanvasTexture(c);
  const pos: number[] = [];
  const steel = new MeshStandardMaterial({ color: 0x222a33, roughness: 0.7 });
  const lamp = new MeshBasicMaterial({ color: new Color(6, 6.3, 6.8) });
  for (const t of TOWERS) {
    const head = new Group();
    const frame = new Mesh(new BoxGeometry(9, 4.6, 0.3), steel);
    head.add(frame);
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 3; j++) {
        const l = new Mesh(new PlaneGeometry(1.05, 1.05), lamp);
        l.position.set(-3.6 + i * 1.44, -1.45 + j * 1.45, 0.2);
        head.add(l);
      }
    head.position.copy(t);
    head.lookAt(0, 0, 18);
    group.add(head);
    const fwd = new Vector3(0, 0, 0.6).applyQuaternion(head.quaternion);
    pos.push(t.x + fwd.x, t.y + fwd.y, t.z + fwd.z);
    const mast = new Mesh(new BoxGeometry(0.8, t.y, 0.8), steel);
    mast.position.set(t.x - fwd.x * 1.5, t.y / 2, t.z - fwd.z * 1.5);
    group.add(mast);
  }
  const pg = new BufferGeometry();
  pg.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  group.add(new Points(pg, new PointsMaterial({ map: glow, size: 30, transparent: true, depthWrite: false, blending: AdditiveBlending, color: new Color(0.9, 0.95, 1), fog: false })));
  return group;
}
