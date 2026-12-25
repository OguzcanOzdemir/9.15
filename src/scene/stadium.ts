import {
  AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, ClampToEdgeWrapping, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, ShaderMaterial, SRGBColorSpace, Vector3, type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRng } from '../physics/rng';
import { makeCrowd, type Seat } from './crowd';

export interface Stadium {
  group: Group;
  update: (time: number, excitement: number) => void;
  board: (big: string, small: string) => void;
  /** Panolarda dönen kutlama ışığı, 0..1 */
  party: (level: number, color: string) => void;
}

interface Bank {
  /** Alt sıranın iki ucu; a'dan b'ye bakınca saha solda kalır */
  a: Vector3;
  b: Vector3;
  /** Yükselen sıraların yatay yönü */
  out: Vector3;
  rows: number;
  roof: boolean;
  side: Seat['side'];
  /** Koltukların doluluğu; kaleye uzak yerler cihaz gücüne göre seyrelir */
  near: boolean;
}

const RISE = 0.5;
const RUN = 0.82;
const FRONT_H = 1.5;
/** Koltuk bloğu: 0,95 m merdiven, ardından 20 koltuk */
const BLOCK = 12;
const AISLE = 0.95;
const SEATS = 20;
const PITCHSIDE = 43;

const TALL = '"Sofia Sans Extra Condensed Variable", "Arial Narrow", sans-serif';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function texture(c: HTMLCanvasElement): CanvasTexture {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Bir sıra: basamak, koltuk sırtları ve merdiven */
function seatTexture(color: string, dark: string): CanvasTexture {
  const W = 1024;
  const H = 64;
  const [c, g] = canvas(W, H);
  g.fillStyle = '#3a465c';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#232c3e';
  g.fillRect(0, H - 9, W, 9);
  const m = W / BLOCK;
  g.fillStyle = '#5a6880';
  g.fillRect(4, 0, AISLE * m - 8, H);
  g.fillStyle = '#2d384c';
  g.fillRect(4, H / 2 - 4, AISLE * m - 8, 6);
  g.fillRect(4, H - 7, AISLE * m - 8, 7);
  const w = ((BLOCK - AISLE) * m) / SEATS;
  for (let i = 0; i < SEATS; i++) {
    const x = AISLE * m + i * w;
    g.fillStyle = dark;
    g.fillRect(x + 3, H - 24, w - 6, 13);
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(x + 3, 14, w - 6, 30, 7);
    g.fill();
  }
  return texture(c);
}

/** Hareketsiz parçaları malzemeye göre tek çizimde toplar. */
function bake(root: Group): Group {
  root.updateMatrixWorld(true);
  const parts = new Map<Material, BufferGeometry[]>();
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const list = parts.get(o.material) ?? [];
    list.push((o.geometry as BufferGeometry).clone().applyMatrix4(o.matrixWorld));
    parts.set(o.material, list);
  });
  const out = new Group();
  for (const [m, list] of parts) out.add(new Mesh(mergeGeometries(list), m));
  return out;
}

export function makeStadium(crowd: number): Stadium {
  const group = new Group();
  const solid = new Group();
  const Z0 = -11;
  const X = PITCHSIDE;
  const v = (x: number, z: number) => new Vector3(x, 0, z);
  const banks: Bank[] = [
    { a: v(-X + 1, Z0), b: v(12, Z0), out: v(0, -1), rows: 15, roof: false, side: 'home', near: true },
    { a: v(12, Z0), b: v(X - 1, Z0), out: v(0, -1), rows: 15, roof: false, side: 'away', near: true },
    { a: v(-X, 101), b: v(-X, Z0 + 4), out: v(-1, 0), rows: 24, roof: true, side: 'home', near: false },
    { a: v(X, Z0 + 4), b: v(X, 101), out: v(1, 0), rows: 24, roof: true, side: 'home', near: false },
    { a: v(X - 1, 114), b: v(-X + 1, 114), out: v(0, 1), rows: 18, roof: true, side: 'home', near: false },
  ];

  const wall = new MeshStandardMaterial({ color: 0x27324a, roughness: 0.8, side: DoubleSide });
  const band = new MeshStandardMaterial({ color: 0x101a2e, roughness: 0.7, side: DoubleSide, emissive: 0x0f6f9c, emissiveIntensity: 0.5 });
  const seatMat = {
    home: new MeshStandardMaterial({ map: seatTexture('#1c6f8f', '#0c3346'), roughness: 0.75, side: DoubleSide }),
    away: new MeshStandardMaterial({ map: seatTexture('#a8412c', '#5a1d12'), roughness: 0.75, side: DoubleSide }),
  };
  const canopy = new MeshStandardMaterial({ color: 0x1a2438, roughness: 0.6, side: DoubleSide, emissive: 0x14233f, emissiveIntensity: 0.6 });
  const steel = new MeshStandardMaterial({ color: 0x5a6880, roughness: 0.5 });

  const seats: { seat: Seat; near: boolean }[] = [];
  const r = makeRng(90);
  for (const k of banks) {
    const dir = k.b.clone().sub(k.a);
    const L = dir.length();
    dir.normalize();
    const depth = k.rows * RUN;
    const top = FRONT_H + k.rows * RISE;
    const at = (s: number, o: number, y: number) => k.a.clone().addScaledVector(dir, s).addScaledVector(k.out, o).setY(y);
    const quad = (p: Vector3[], uv: number[], m: Material) => {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(p.flatMap((q) => [q.x, q.y, q.z])), 3));
      g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      g.computeVertexNormals();
      const mesh = new Mesh(g, m);
      solid.add(mesh);
    };
    const u = L / BLOCK;
    const flat = [0, 0, 1, 0, 1, 1, 0, 1];
    quad([at(0, 0, 0), at(L, 0, 0), at(L, 0, FRONT_H), at(0, 0, FRONT_H)], flat, wall);
    quad([at(0, 0, FRONT_H), at(L, 0, FRONT_H), at(L, depth, top), at(0, depth, top)], [0, 0, u, 0, u, k.rows, 0, k.rows], seatMat[k.side]);
    // Arka duvar ve renk kuşağı
    const back = k.roof ? 6.2 : 1.1;
    quad([at(0, depth, top), at(L, depth, top), at(L, depth, top + back), at(0, depth, top + back)], flat, k.roof ? wall : band);
    for (const s of [0, L]) quad([at(s, 0, 0), at(s, depth, 0), at(s, depth, top + back), at(s, 0, FRONT_H)], flat, wall);
    if (k.roof) {
      quad([at(-1, -1.5, top + 7.6), at(L + 1, -1.5, top + 7.6), at(L + 1, depth + 0.6, top + 6), at(-1, depth + 0.6, top + 6)], flat, canopy);
      quad([at(-1, -1.5, top + 7.1), at(L + 1, -1.5, top + 7.1), at(L + 1, -1.5, top + 8), at(-1, -1.5, top + 8)], flat, band);
      for (let s = 5; s < L; s += 12) {
        const p = new Mesh(new BoxGeometry(0.28, 0.5, depth + 2), steel);
        p.position.copy(at(s, depth / 2 - 0.5, top + 6.5));
        p.rotation.y = Math.atan2(k.out.x, k.out.z);
        p.rotateX(-Math.atan2(1.6, depth + 2));
        solid.add(p);
      }
    }
    for (let row = 0; row < k.rows; row++)
      for (let s = 0; s < L; s += BLOCK)
        for (let i = 0; i < SEATS; i++) {
          const x = s + AISLE + ((i + 0.5) * (BLOCK - AISLE)) / SEATS;
          if (x > L - 0.3 || r() < 0.05) continue;
          const p = at(x, (row + 0.45) * RUN, FRONT_H + row * RISE + 0.08);
          // Projektörler alt sıraları aydınlatır, üst sıralar karanlıkta kalır
          const sun = (k.roof ? 0.5 : 1) * (1 - (0.75 * row) / k.rows);
          seats.push({ seat: { p, sun, side: k.side }, near: k.near });
        }
  }
  // Kale arkası her cihazda dolu; kalan bütçe yan tribünlere eşit dağılır
  const near = seats.filter((s) => s.near);
  const far = seats.filter((s) => !s.near);
  const keep = Math.max(0, crowd - near.length) / far.length;
  const crowdMesh = makeCrowd([...near, ...far.filter(() => r() < keep)].map((s) => s.seat));
  solid.add(makeMasts());
  const boards = makeBoards();
  group.add(bake(solid), crowdMesh, boards.group, makeBackdrop(), makeBeams());
  const flags = makeFlags();
  group.add(flags);
  const screen = makeScreen();
  group.add(screen.group);

  const mat = crowdMesh.material as ShaderMaterial;
  const wave = (flags.getObjectByName('flags') as Mesh).material as ShaderMaterial;
  return {
    group,
    board: screen.show,
    update(time, excitement) {
      mat.uniforms.uTime!.value = time;
      mat.uniforms.uHype!.value = excitement;
      wave.uniforms.uTime!.value = time;
      wave.uniforms.uHype!.value = excitement;
      boards.uniforms.uTime.value = time;
    },
    party(level, color) {
      boards.uniforms.uParty.value = level;
      boards.uniforms.uTint.value.set(color);
    },
  };
}

/** Saha kenarındaki LED panolar: kayan yazı, golde ışık dalgası. Yazılar oyuna özgüdür, sponsor adı yoktur. */
function makeBoards() {
  const W = 2048;
  const H = 64;
  const [c, g] = canvas(W, H);
  const items: [string, string, string][] = [
    ['9.15', '#d8ff3e', '#0a0f1a'],
    ['ÇİZ · BÜK · DOKSANA AS', '#0a1326', '#6fe3ff'],
    ['BARAJ 9,15 METRE', '#0a0f1a', '#ffffff'],
    ['ZAMANI YAVAŞLAT', '#ff4d2e', '#ffffff'],
  ];
  items.forEach(([t, bg, fg], i) => {
    const x = (i * W) / 4;
    g.fillStyle = bg;
    g.fillRect(x, 0, W / 4, H);
    g.fillStyle = fg;
    g.font = `850 48px ${TALL}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(t, x + W / 8, H / 2 + 3);
  });
  const uniforms = { uMap: { value: texture(c) }, uTime: { value: 0 }, uParty: { value: 0 }, uTint: { value: new Color('#d8ff3e') } };
  const mat = new ShaderMaterial({
    uniforms,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform float uTime, uParty; uniform vec3 uTint; varying vec2 vUv;
      void main(){
        vec3 c = texture2D(uMap, vec2(vUv.x + uTime * .018, vUv.y)).rgb;
        float wave = smoothstep(.35, 1., sin(vUv.x * 26. - uTime * 15.) * .5 + .5);
        c = mix(c, uTint * (.08 + 1.5 * wave), uParty);
        // LED noktaları yakından seçilir
        vec2 px = fract(vec2(vUv.x * 1600., vUv.y * 44.)) - .5;
        float fw = fwidth(vUv.y * 44.);
        c *= mix(.62 + .5 * smoothstep(.5, .2, length(px)), .86, smoothstep(.25, .8, fw));
        gl_FragColor = vec4(c * .95, 1.);
      }`,
  });
  const steel = new MeshStandardMaterial({ color: 0x0c111c, roughness: 0.6 });
  const group = new Group();
  const add = (len: number, x: number, z: number, ry: number) => {
    const p = new PlaneGeometry(len, 0.9);
    const uv = p.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * len) / 32);
    const m = new Mesh(p, mat);
    m.position.set(x, 0.52, z);
    m.rotation.y = ry;
    const f = new Mesh(new BoxGeometry(len, 1, 0.12), steel);
    f.position.set(x - Math.sin(ry) * 0.08, 0.5, z - Math.cos(ry) * 0.08);
    f.rotation.y = ry;
    group.add(m, f);
  };
  add(72, 0, -6.2, 0);
  add(110, -39, 49, Math.PI / 2);
  add(110, 39, 49, -Math.PI / 2);
  return { group, uniforms };
}

const MASTS = [[-50, -20], [50, -20], [-54, 114], [54, 114]] as const;
const MAST_Y = 27;

/** Projektörlerden sahaya inen, tozda görünen ışık huzmeleri */
function makeBeams(): Group {
  const group = new Group();
  const mat = new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
    vertexShader: 'varying vec2 vUv; varying vec3 vN, vV; void main(){ vUv = uv; vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
    fragmentShader: /* glsl */ `varying vec2 vUv; varying vec3 vN, vV;
      void main(){ float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.2); float a = pow(vUv.y, 2.6) * edge * .20;
        gl_FragColor = vec4(vec3(.62, .78, 1.) * a, a); }`,
  });
  const flare = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    // Her zaman kameraya bakan ışık halesi
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; vec4 p = modelViewMatrix * vec4(0., 0., 0., 1.); p.xy += position.xy; gl_Position = projectionMatrix * p; }',
    fragmentShader: /* glsl */ `varying vec2 vUv;
      void main(){ vec2 p = (vUv - .5) * 2.; float r = length(p);
        float a = pow(max(0., 1. - r), 3.) * .75 + pow(max(0., 1. - abs(p.y) * 7.), 2.) * pow(max(0., 1. - abs(p.x)), 2.) * .4;
        gl_FragColor = vec4(vec3(.75, .87, 1.) * a, a); }`,
  });
  for (const [x, z] of MASTS) {
    const from = new Vector3(x, MAST_Y, z);
    const to = new Vector3(x * -0.1, 0, z < 0 ? 20 : 60);
    const l = from.distanceTo(to);
    const cone = new Mesh(new ConeGeometry(11, l, 24, 1, true), mat);
    cone.position.copy(from).add(to).multiplyScalar(0.5);
    cone.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), from.clone().sub(to).normalize());
    const f = new Mesh(new PlaneGeometry(26, 26), flare);
    f.position.copy(from).addScaledVector(to.clone().sub(from).normalize(), 1);
    f.frustumCulled = false;
    cone.renderOrder = f.renderOrder = 4;
    group.add(cone, f);
  }
  return group;
}

/** Köşelerdeki projektör direkleri */
function makeMasts(): Group {
  const group = new Group();
  const steel = new MeshStandardMaterial({ color: 0x39455c, roughness: 0.5 });
  const lamp = new MeshBasicMaterial({ color: new Color(9, 9.4, 10), fog: false });
  for (const [x, z] of MASTS) {
    const y = MAST_Y;
    const mast = new Mesh(new CylinderGeometry(0.35, 0.7, y, 8), steel);
    mast.position.set(x, y / 2, z);
    const head = new Group();
    head.add(new Mesh(new BoxGeometry(8, 4.4, 0.3), steel));
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 3; j++) {
        const l = new Mesh(new CylinderGeometry(0.5, 0.42, 0.3, 12).rotateX(Math.PI / 2), lamp);
        l.position.set(-3.2 + i * 1.28, -1.4 + j * 1.4, 0.25);
        head.add(l);
      }
    head.position.set(x, y, z);
    head.lookAt(0, 0, 18);
    group.add(mast, head);
  }
  return group;
}

/** Ufuk: puslu tepeler ve ağaç sırası */
function makeBackdrop(): Mesh {
  const W = 2048;
  const H = 128;
  const [c, g] = canvas(W, H);
  const r = makeRng(34);
  const ridge = (base: number, amp: number, color: string, seed: number) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) {
      const a = (x / W) * Math.PI * 2;
      g.lineTo(x, base - amp * (0.5 * Math.sin(a * 3 + seed) + 0.3 * Math.sin(a * 7 + seed * 2) + 0.2 * Math.sin(a * 17 + seed)));
    }
    g.lineTo(W, H);
    g.fill();
  };
  ridge(52, 26, '#0d1830', 1);
  ridge(74, 20, '#0a1326', 4);
  for (let i = 0; i < 900; i++) {
    const x = r() * W;
    const s = 6 + r() * 11;
    g.fillStyle = ['#070d1a', '#091122', '#060b16', '#0a1424'][Math.floor(r() * 4)]!;
    g.beginPath();
    g.ellipse(x, 104 - r() * 8, s * 0.8, s, 0, 0, 7);
    g.fill();
  }
  g.fillRect(0, 104, W, H);
  // Uzakta şehrin pencereleri
  for (let i = 0; i < 420; i++) {
    g.fillStyle = ['#ffcf8a', '#ffe9c4', '#9fd0ff'][Math.floor(r() * 3)]!;
    g.globalAlpha = 0.25 + r() * 0.6;
    g.fillRect(r() * W, 74 + r() * 26, 2, 2);
  }
  g.globalAlpha = 1;
  const t = texture(c);
  t.wrapT = ClampToEdgeWrapping;
  const m = new Mesh(new CylinderGeometry(190, 190, 42, 48, 1, true), new MeshBasicMaterial({ map: t, transparent: true, side: BackSide, fog: false, depthWrite: false }));
  m.position.set(0, 15, 45);
  m.renderOrder = -9;
  return m;
}

/** Kale arkası tribünün üstünde ve taraftarın içinde dalgalanan bayraklar */
function makeFlags(): Group {
  const r = makeRng(61);
  const geo = new InstancedBufferGeometry();
  const quad = new PlaneGeometry(1, 1, 10, 3).translate(0.5, -0.5, 0);
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  const at: number[] = [];
  const size: number[] = [];
  const a: number[] = [];
  const b: number[] = [];
  const colors = { home: ['#1796b8', '#ffffff', '#d8ff3e'], away: ['#ff4d2e', '#ffffff', '#20242e'] };
  const add = (x: number, y: number, z: number, w: number, live: number, side: 'home' | 'away') => {
    const p = colors[side];
    const i = Math.floor(r() * 3);
    at.push(x, y, z);
    size.push(w, w * 0.64, r() * 6.3, live);
    for (const [out, n] of [[a, i], [b, i + 1]] as const) out.push(...new Color(p[n % 3]!).toArray());
  };
  const group = new Group();
  const pole = new MeshStandardMaterial({ color: 0x8794ab, roughness: 0.4 });
  for (let x = -40; x <= 40; x += 5) {
    if (Math.abs(x) < 8) continue; // skor tabelasının önü açık kalır
    add(x, 13.4, -23.5, 1.9, 0, x > 12 ? 'away' : 'home');
    const p = new Mesh(new CylinderGeometry(0.05, 0.05, 4.6, 6), pole);
    p.position.set(x, 11.3, -23.5);
    group.add(p);
  }
  for (let i = 0; i < 16; i++) {
    const row = 1 + Math.floor(r() * 12);
    const x = -36 + r() * 72;
    add(x, FRONT_H + row * RISE + 2.5, -11 - row * RUN, 1.5 + r() * 0.7, 1, x > 12 ? 'away' : 'home');
  }
  geo.setAttribute('at', new InstancedBufferAttribute(new Float32Array(at), 3));
  geo.setAttribute('size', new InstancedBufferAttribute(new Float32Array(size), 4));
  geo.setAttribute('ca', new InstancedBufferAttribute(new Float32Array(a), 3));
  geo.setAttribute('cb', new InstancedBufferAttribute(new Float32Array(b), 3));
  geo.instanceCount = at.length / 3;
  const m = new Mesh(geo, new ShaderMaterial({
    side: DoubleSide,
    uniforms: { uTime: { value: 0 }, uHype: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec3 at; attribute vec4 size; attribute vec3 ca, cb; uniform float uTime, uHype;
      varying vec2 vP; varying vec3 vA, vB; varying float vL;
      void main(){
        vA = ca; vB = cb; vP = vec2(position.x, -position.y);
        float t = uTime * 3.1 + size.z; float k = position.x;
        // Taraftarın elindeki bayrak, coşkuyla sağa sola sallanır
        float sw = size.w * sin(uTime * (1.4 + uHype * 1.6) + size.z) * (.25 + .5 * uHype);
        vec3 p = vec3(position.xy * size.xy, 0.);
        p.z += sin(k * 6. - t) * .16 * k * size.x; p.y -= k * k * .1 * size.y + sin(k * 5. - t) * .05 * k;
        vL = .86 + .22 * cos(k * 6. - t) * min(1., k * 3.);
        float c = cos(sw), s = sin(sw); vec2 q = vec2(p.x, p.y + size.y * 1.2 * size.w);
        p.xy = mix(p.xy, mat2(c, -s, s, c) * q - vec2(0., size.y * 1.2), size.w);
        gl_Position = projectionMatrix * viewMatrix * vec4(at + p, 1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vP; varying vec3 vA, vB; varying float vL;
      void main(){
        vec3 c = mix(vA, vB, step(.36, vP.y) * step(vP.y, .64));
        gl_FragColor = vec4(c * vL * .34, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  m.frustumCulled = false;
  m.name = 'flags';
  return bake(group).add(m);
}

/** Kale arkasındaki skor tabelası */
function makeScreen(): { group: Group; show: Stadium['board'] } {
  const [c, g] = canvas(512, 192);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  const group = new Group();
  const steel = new MeshStandardMaterial({ color: 0x141c2c, roughness: 0.5 });
  const z = -25.5;
  const y = 13.6;
  const frame = new Mesh(new BoxGeometry(12.6, 5.1, 0.5), steel);
  frame.position.set(0, y, z);
  const face = new Mesh(new PlaneGeometry(12, 4.5), new MeshBasicMaterial({ map: t, color: new Color(1.5, 1.5, 1.5) }));
  face.position.set(0, y, z + 0.27);
  for (const x of [-4, 4]) {
    const p = new Mesh(new BoxGeometry(0.5, y - 2.5, 0.5), steel);
    p.position.set(x, (y - 2.5) / 2, z);
    group.add(p);
  }
  group.add(frame, face);
  let last = '';
  const show = (big: string, small: string) => {
    if (last === big + small) return;
    last = big + small;
    g.fillStyle = '#060b18';
    g.fillRect(0, 0, 512, 192);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#d8ff3e';
    g.font = `850 122px ${TALL}`;
    g.fillText(big, 256, 74);
    g.fillStyle = '#ffffff';
    g.font = `700 46px ${TALL}`;
    g.fillText(small, 256, 158);
    t.needsUpdate = true;
  };
  show('9.15', 'FRİKİK GECESİ');
  return { group, show };
}
