import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, ConeGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, ShaderMaterial, SRGBColorSpace, Vector3, type Material, type WebGLRenderer,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRng } from '../physics/rng';
import { makeCrowd, type Seat } from './crowd';
import { blow, dim, LIT, show } from './show';
import { makeBanners, makeFlares, makeTurkish, RATIO, SLOTS, TURKISH, type Hanging } from './ultras';
import { LED, RING, Shuffle } from './words';

export interface Stadium {
  group: Group;
  update: (time: number, excitement: number) => void;
  board: (big: string, small: string) => void;
  /** Taraftar pankartlarını yenileriyle değiştirir */
  change: () => void;
  /** Panolarda dönen kutlama ışığı, 0..1 */
  party: (level: number, color: string) => void;
  /** Deplasman tribününün rengi */
  away: (color: string) => void;
}

/** Çanağın planı: köşeleri yuvarlak dikdörtgen. Her halka bu çizginin o metre dışındadır. */
const HX = 41;
const Z0 = -10.5;
const Z1 = 115.5;
const ROUND = 13;

/** Bir kat tribün: başladığı uzaklık ve yükseklik, sıra sayısı, basamak ölçüsü, alt ve üst sıranın ışığı */
interface Tier {
  o: number;
  y: number;
  rows: number;
  run: number;
  rise: number;
  sun: [number, number];
}

const TIERS: Tier[] = [
  { o: 0, y: 2.3, rows: 16, run: 0.8, rise: 0.42, sun: [1, 0.7] },
  { o: 11.6, y: 11.4, rows: 12, run: 0.78, rise: 0.56, sun: [0.88, 0.62] },
  { o: 18.8, y: 21.2, rows: 14, run: 0.76, rise: 0.66, sun: [0.74, 0.45] },
];
const ROOF = { from: -2, to: 31.5, y: 35, rise: 3.5 };
const AISLE = 1;
/** İki koltuk arası */
const GAP = 0.55;
/** Koltuk dokusu bir bloğa 20 koltuk, 4 sıra çizer */
const SEATS = 20;
const TEX_ROWS = 4;
/** Seyircinin çizim dilimi */
const SECTORS = 16;

/** Çanağın iki merdiven arasındaki dilimi. k 0..1 dilim boyunca, o dışarı doğru uzaklık */
interface Block {
  curved: boolean;
  at: (k: number, o: number, y: number) => Vector3;
  /** Dışarı bakan yön */
  out: (k: number) => Vector3;
  len: (o: number) => number;
}

/** Bir tam tur: kale arkası, sağ, uzak kale, sol */
function ring(): Block[] {
  const list: Block[] = [];
  const line = (x: number, z: number, dx: number, dz: number, L: number, n: number) => {
    for (let i = 0; i < n; i++)
      list.push({
        curved: false,
        out: () => new Vector3(dz, 0, -dx),
        len: () => L / n,
        at: (k, o, y) => new Vector3(x + (dx * (i + k) * L) / n + dz * o, y, z + (dz * (i + k) * L) / n - dx * o),
      });
  };
  const arc = (cx: number, cz: number, from: number, n: number) => {
    const step = Math.PI / 2 / n;
    for (let i = 0; i < n; i++)
      list.push({
        curved: true,
        out: (k) => new Vector3(Math.cos(from + (i + k) * step), 0, Math.sin(from + (i + k) * step)),
        len: (o) => (ROUND + o) * step,
        at: (k, o, y) => new Vector3(cx + Math.cos(from + (i + k) * step) * (ROUND + o), y, cz + Math.sin(from + (i + k) * step) * (ROUND + o)),
      });
  };
  const w = HX - ROUND;
  const l = Z1 - Z0 - 2 * ROUND;
  line(-w, Z0, 1, 0, 2 * w, 5);
  arc(w, Z0 + ROUND, -Math.PI / 2, 3);
  line(HX, Z0 + ROUND, 0, 1, l, 9);
  arc(w, Z1 - ROUND, 0, 3);
  line(w, Z1, -1, 0, 2 * w, 5);
  arc(-w, Z1 - ROUND, Math.PI / 2, 3);
  line(-HX, Z1 - ROUND, 0, -1, l, 9);
  arc(-w, Z0 + ROUND, Math.PI, 3);
  return list;
}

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

/** Bir dilim, dört sıra: basamaklar, mavi koltuklar, merdiven ve (full) uzaktan dolu görünsün diye oturanlar */
function seatTexture(full: boolean): CanvasTexture {
  const W = 1024;
  const R = 64;
  const [c, g] = canvas(W, R * TEX_ROWS);
  const r = makeRng(7);
  const people = ['#8f98a8', '#a4acba', '#6f7889', '#23386f', '#2b303b', '#4a5263', '#7b8494', '#8a6a2c'];
  const skin = ['#8a5a3e', '#c98f6b', '#e0ae8a', '#5c3a28'];
  const m = W / 11.5;
  const w = (W - AISLE * m) / SEATS;
  for (let row = 0; row < TEX_ROWS; row++) {
    const y = row * R;
    g.fillStyle = '#2a344a';
    g.fillRect(0, y, W, R);
    g.fillStyle = '#1b2436';
    g.fillRect(0, y + R - 9, W, 9);
    g.fillStyle = '#566379';
    g.fillRect(4, y, AISLE * m - 8, R);
    g.fillStyle = '#3a465c';
    g.fillRect(4, y + R / 2 - 4, AISLE * m - 8, 6);
    g.fillRect(4, y + R - 7, AISLE * m - 8, 7);
    for (let i = 0; i < SEATS; i++) {
      const x = AISLE * m + i * w;
      g.fillStyle = '#0f2660';
      g.fillRect(x + 3, y + R - 24, w - 6, 13);
      g.fillStyle = '#1a3f94';
      g.beginPath();
      g.roundRect(x + 3, y + 14, w - 6, 30, 7);
      g.fill();
      if (!full || r() < 0.12) continue;
      g.globalAlpha = 0.8;
      g.fillStyle = people[Math.floor(r() * people.length)]!;
      g.beginPath();
      g.roundRect(x + 5, y + 20, w - 10, 34, 9);
      g.fill();
      g.fillStyle = skin[Math.floor(r() * skin.length)]!;
      g.beginPath();
      g.arc(x + w / 2, y + 13, 9, 0, 7);
      g.fill();
      g.globalAlpha = 1;
    }
  }
  return texture(c);
}

/** Katların arasındaki ışıklı localar */
function boxTexture(): CanvasTexture {
  const [c, g] = canvas(1024, 256);
  const r = makeRng(18);
  g.fillStyle = '#0a0f1c';
  g.fillRect(0, 0, 1024, 256);
  for (let i = 0; i < 8; i++) {
    const x = i * 128;
    const l = g.createLinearGradient(0, 30, 0, 220);
    const warm = r() < 0.7;
    l.addColorStop(0, warm ? '#ffe2ad' : '#cfe4ff');
    l.addColorStop(0.5, warm ? '#b9803f' : '#5d7fb4');
    l.addColorStop(1, '#2a2430');
    g.fillStyle = l;
    g.fillRect(x + 5, 34, 118, 178);
    g.fillStyle = '#0d1220';
    g.fillRect(x + 62, 34, 4, 178);
    // Camın arkasında duranlar
    for (let k = 0; k < 4; k++) {
      if (r() < 0.25) continue;
      const px = x + 20 + k * 27 + r() * 8;
      const h = 78 + r() * 18;
      g.fillStyle = '#141726';
      g.beginPath();
      g.arc(px, 212 - h, 9, 0, 7);
      g.fill();
      g.beginPath();
      g.roundRect(px - 13, 212 - h + 10, 26, h, 9);
      g.fill();
    }
  }
  g.fillStyle = '#e8eef6';
  g.fillRect(0, 222, 1024, 7);
  return texture(c);
}

/** Çatının altı: ışınsal kirişler, paneller ve ışık çizgileri. v içeriden dışarıya */
function roofTexture(): CanvasTexture {
  const [c, g] = canvas(256, 512);
  const l = g.createLinearGradient(0, 0, 0, 512);
  l.addColorStop(0, '#0b1120');
  l.addColorStop(1, '#33415f');
  g.fillStyle = l;
  g.fillRect(0, 0, 256, 512);
  g.fillStyle = '#0a0f1b';
  for (let y = 0; y < 512; y += 64) g.fillRect(0, y, 256, 5);
  for (let x = 0; x < 256; x += 64) g.fillRect(x, 0, 4, 512);
  g.fillStyle = '#7f90b2';
  g.fillRect(0, 0, 14, 512);
  g.fillStyle = '#dbe9ff';
  g.fillRect(126, 0, 6, 512);
  return texture(c);
}

/** Üst katın arkasını saran çelik panjurlar, aralarından ışık sızar */
function louverTexture(): CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#0a101e';
  g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    const l = g.createLinearGradient(0, y, 0, y + 24);
    l.addColorStop(0, '#8fa3c7');
    l.addColorStop(1, '#222d45');
    g.fillStyle = l;
    // Şeritler hafifçe dalgalanır
    g.beginPath();
    g.moveTo(0, y + 4);
    g.bezierCurveTo(85, y - 5, 170, y + 13, 256, y + 4);
    g.lineTo(256, y + 20);
    g.bezierCurveTo(170, y + 27, 85, y + 13, 0, y + 20);
    g.fill();
  }
  return texture(c);
}

/** Tribün giriş tüneli: içeriden gelen sıcak ışık */
function doorTexture(): CanvasTexture {
  const [c, g] = canvas(64, 64);
  g.fillStyle = '#121726';
  g.fillRect(0, 0, 64, 64);
  const l = g.createLinearGradient(0, 8, 0, 64);
  l.addColorStop(0, '#ffe4b0');
  l.addColorStop(0.35, '#8a6238');
  l.addColorStop(1, '#2b2220');
  g.fillStyle = l;
  g.fillRect(9, 9, 46, 55);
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

/** Dörtgenleri biriktirip tek geometri yapar. */
class Quads {
  private readonly p: number[] = [];
  private readonly uv: number[] = [];
  private readonly i: number[] = [];

  add(a: Vector3, b: Vector3, c: Vector3, d: Vector3, u0: number, u1: number, v0 = 0, v1 = 1): void {
    const n = this.p.length / 3;
    for (const q of [a, b, c, d]) this.p.push(q.x, q.y, q.z);
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    this.i.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }

  mesh(m: Material): Mesh {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setIndex(this.i);
    g.computeVertexNormals();
    return new Mesh(g, m);
  }
}

export function makeStadium(puffs: number, renderer: WebGLRenderer): Stadium {
  const group = new Group();
  const solid = new Group();
  const all = ring();
  const boards = makeBoards();

  /** Çanağı saran yüzey: (o0, y0) çizgisinden (o1, y1) çizgisine. per: dokunun bir tekrarının metresi, 0 ise dilim başına bir */
  const wrap = (m: Material, o0: number, y0: number, o1: number, y1: number, per = 0, v0 = 0, v1 = 1) => {
    const q = new Quads();
    const total = all.reduce((a, b) => a + b.len(o0), 0);
    const reps = per ? Math.max(1, Math.round(total / per)) : 0;
    let s = 0;
    all.forEach((b, i) => {
      const n = b.curved ? 5 : 1;
      for (let j = 0; j < n; j++) {
        const k0 = j / n;
        const k1 = (j + 1) / n;
        const u = (k: number) => (per ? ((s + k * b.len(o0)) / total) * reps : i + k);
        q.add(b.at(k0, o0, y0), b.at(k1, o0, y0), b.at(k1, o1, y1), b.at(k0, o1, y1), u(k0), u(k1), v0, v1);
      }
      s += b.len(o0);
    });
    const mesh = q.mesh(m);
    solid.add(mesh);
  };

  const wall = new MeshStandardMaterial({ color: 0x1d273c, roughness: 0.8, side: DoubleSide });
  const seat = new MeshStandardMaterial({ map: seatTexture(true), roughness: 0.75, side: DoubleSide });
  const bare = { value: seatTexture(false) };
  seat.onBeforeCompile = (s) => {
    // Açılışta koltuklar boş başlar, taraftar geldikçe tek tek dolar
    Object.assign(s.uniforms, { uFill: show.uFill, uBare: bare });
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uFill; uniform sampler2D uBare;')
      .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
        if (uFill < 1.) {
          vec2 id = floor(vec2((fract(vMapUv.x) * 11.5 - 1.) / 10.5 * ${SEATS}., vMapUv.y * ${TEX_ROWS}.)) + floor(vMapUv.x) * 37.;
          float at = .24 + .74 * fract(sin(dot(id, vec2(12.99, 78.23))) * 43758.5);
          if (uFill < at) diffuseColor.rgb = texture2D(uBare, vMapUv).rgb;
        }`);
  };
  const glow = (map: CanvasTexture, k: number, rest: number) => dim(new MeshBasicMaterial({ map, color: new Color(k, k, k), side: DoubleSide }), rest);
  const box = glow(boxTexture(), 0.95, 0.22);
  const roof = glow(roofTexture(), 0.55, 0.04);
  const louver = glow(louverTexture(), 0.45, 0.08);
  const door = glow(doorTexture(), 0.9, 0.6);
  const steel = new MeshStandardMaterial({ color: 0x8090ac, roughness: 0.45, metalness: 0.3 });

  wrap(wall, 0, 0, 0, TIERS[0]!.y);
  TIERS.forEach((t, i) => {
    const top = t.y + t.rows * t.rise;
    const back = t.o + t.rows * t.run;
    wrap(seat, t.o, t.y, back, top, 0, 0, t.rows / TEX_ROWS);
    const up = TIERS[i + 1];
    if (up) {
      // Üst kat alttakinin üstüne taşar: altı loca, önü LED kuşak
      wrap(box, back, top, back, up.y - 0.9, 14);
      wrap(wall, up.o, up.y - 1.15, back + 0.4, up.y - 0.85);
      wrap(boards.ribbon, up.o, up.y - 1.15, up.o, up.y + 0.05, 38);
      wrap(wall, up.o, up.y + 0.05, up.o, up.y + 0.75);
    } else wrap(louver, back, top, back, ROOF.y + ROOF.rise, 9, 0, 1);
  });
  wrap(roof, ROOF.from, ROOF.y, ROOF.to, ROOF.y + ROOF.rise, 11);
  // Çatının iç kenarını dolanan dev ekran halkası
  wrap(boards.ribbon, ROOF.from, ROOF.y - 0.3, ROOF.from - 0.4, ROOF.y + 2.7, 96);

  const r = makeRng(90);
  /** Bütün koltuklar dolu; dilim dilim durur ki görünmeyen tribün çizilmesin */
  const seats: Seat[][] = Array.from({ length: SECTORS }, () => []);
  const lamp = dim(new MeshBasicMaterial({ color: new Color(7, 7.4, 8), fog: false }), 0.004);
  const flags: Flag[] = [];
  all.forEach((b, i) => {
    const mid = b.at(0.5, 0, 0);
    const side: Seat['side'] = mid.x > 18 && mid.z < 3 ? 'away' : 'home';
    TIERS.forEach((t, ti) => {
      // Her ikinci dilimde bir giriş tüneli
      const gate = ti < 2 && i % 2 === 0 && !(ti === 0 && i === 2) ? 5 : -1;
      const L = (row: number) => b.len(t.o + row * t.run);
      if (gate > 0) {
        const o = t.o + gate * t.run;
        const y = t.y + gate * t.rise;
        const h = 1.9;
        const deep = (h / t.rise) * t.run;
        const e = 0.85 / b.len(o);
        const q = new Quads();
        q.add(b.at(0.5 - e, o, y), b.at(0.5 + e, o, y), b.at(0.5 + e, o, y + h), b.at(0.5 - e, o, y + h), 0, 1);
        solid.add(q.mesh(door));
        const s = new Quads();
        s.add(b.at(0.5 - e, o, y + h), b.at(0.5 + e, o, y + h), b.at(0.5 + e, o + deep, y + h), b.at(0.5 - e, o + deep, y + h), 0, 1);
        for (const k of [0.5 - e, 0.5 + e]) s.add(b.at(k, o, y), b.at(k, o + deep, y + h), b.at(k, o, y + h), b.at(k, o, y + h), 0, 1);
        solid.add(s.mesh(wall));
      }
      for (let row = 0; row < t.rows; row++) {
        const len = L(row + 0.45);
        const n = Math.floor((len - AISLE) / GAP);
        for (let j = 0; j < n; j++) {
          const m = AISLE + (j + 0.5) * ((len - AISLE) / n);
          if (r() < 0.035) continue;
          if (gate > 0 && row >= gate && row < gate + 5 && Math.abs(m - len / 2) < 1.4) continue;
          const p = b.at(m / len, t.o + (row + 0.2) * t.run, t.y + row * t.rise + 0.04);
          const ultra = ti === 0 && Math.abs(mid.x) < 14 && mid.z < 0;
          const foot = b.at(0.5 / len, t.o + (row + 0.2) * t.run, 0);
          const top = b.at(0.5 / len, t.o + (row + 7.2) * t.run, 0);
          const sun = t.sun[0] + ((t.sun[1] - t.sun[0]) * row) / t.rows;
          seats[Math.floor((i / all.length) * SECTORS)]!.push({ p, way: [foot.x, foot.z, top.x, top.z], sun, side, around: (i + m / len) / all.length, ultra });
        }
      }
    });
    // Çatı kenarındaki projektörler ve taşıyıcı kirişler
    const n = Math.round(b.len(0) / 1.9);
    for (let j = 0; j < n; j++) {
      if (j % 5 === 4) continue;
      const l = new Mesh(new BoxGeometry(1.1, 0.55, 0.5), lamp);
      l.position.copy(b.at((j + 0.5) / n, ROOF.from + 1, ROOF.y - 0.55));
      l.lookAt(0, 0, Math.min(80, Math.max(20, l.position.z)));
      solid.add(l);
    }
    const a = b.at(0, ROOF.from, ROOF.y - 0.5);
    const z = b.at(0, ROOF.to, ROOF.y + ROOF.rise - 1.2);
    const beam = new Mesh(new BoxGeometry(0.4, 1, a.distanceTo(z)), steel);
    beam.position.copy(a).add(z).multiplyScalar(0.5);
    beam.lookAt(z);
    solid.add(beam);
    // Taraftarın elindeki bayraklar: kale arkasında çok, yanlarda seyrek
    if (mid.z < 75)
      for (let j = 0; j < (mid.z < 3 ? 4 : 3); j++) {
        const t = TIERS[r() < 0.72 ? 0 : 1]!;
        const row = 1 + Math.floor(r() * (t.rows - 3));
        flags.push({ p: b.at(0.1 + 0.8 * r(), t.o + row * t.run, t.y + row * t.rise + 2.5), w: 1.1 + r() * 0.9, side });
      }
  });
  wrap(steel, -0.1, TIERS[0]!.y + 0.62, -0.1, TIERS[0]!.y + 0.7);
  // Bezler: g çanak boyunca dilim numarası; köşede dilimler kısa olduğu için bir pankart iki dilime yayılır
  const spot = (g: number, o: number, y: number) => {
    const k = (g + all.length) % all.length;
    return all[Math.floor(k)]!.at(k % 1, o, y);
  };
  const hung: Hanging[] = [];
  const hang = (from: number, to: number, o: number, y: number, h: number, held: number) =>
    hung.push({ word: hung.length % SLOTS, held, at: (u, v) => spot(from + (to - from) * u, o, y + h * v) });
  /** Ortası c diliminde, h boyunda pankart; eni oranından çıkar; tight onu daraltır */
  const span = (c: number, o: number, y: number, h: number, held: number, tight: number) => {
    const half = (h * RATIO * tight) / 2 / all[Math.floor(c)]!.len(o);
    hang(c - half, c + half, o, y, h, held);
  };
  const far = (g: number) => spot(g, 0, 0).z > 78;
  for (let i = 0; i < all.length; i++) {
    if (all[i]!.curved) {
      // Üç dilimlik köşeye iki pankart
      if (all[i - 1]?.curved || far(i + 1.5)) continue;
      hang(i + 0.06, i + 1.46, -0.08, 0.72, 1.46, 0);
      hang(i + 1.54, i + 2.94, -0.08, 0.72, 1.46, 0);
    } else if (!far(i + 0.5)) hang(i + 0.04, i + 0.96, -0.08, 0.72, 1.46, 0);
  }
  // Tribünün içinde açılan büyük pankartlar
  const big: number[] = [];
  const inside = (c: number, tier: number, row: number, h: number, tight = 1) => {
    const t = TIERS[tier]!;
    big.push(hung.length % SLOTS);
    span(c, t.o + row * t.run, t.y + row * t.rise + 1.5, h, 1, tight);
  };
  // Kalenin tam arkasındaki, dik telefon ekranına sığacak kadar dardır
  inside(2.56, 0, 8.6, 2.1, 0.62);
  inside(0.62, 0, 8, 1.5);
  inside(4.3, 0, 8, 1.5);
  inside(2.5, 1, 4, 1.8);
  for (const c of [9.5, 12.5, 15.5]) for (const g of [c, 45 - c]) inside(g, 0, 7, 1.9);
  for (const c of [0.4, 4.6, 10.8, 14, 34.2, 31]) inside(c, 1, 5, 1.7);
  const banners = makeBanners(hung, big, renderer);
  // Elde sallanan Türk bayrakları, yüzleri sahaya dönük. Büyüklerin direğini bir taraftar iki eliyle savurur
  const wave = (g: number, row: number, w: number) => {
    const [a, b] = [spot(g, 0, 0), spot(g + 0.02, 0, 0)];
    const p = spot(g, row * TIERS[0]!.run, TIERS[0]!.y + row * TIERS[0]!.rise + (w > 3 ? 1.55 : 1.2) + w * 0.8);
    flags.push({ p, w, side: 'turkish', yaw: Math.atan2(a.z - b.z, b.x - a.x) });
  };
  for (const [g, row] of [[0.95, 1], [1.85, 3], [3.15, 1], [4.4, 2], [6.5, 3], [11.4, 3], [38.6, 3], [33.6, 3]] as const) wave(g, row, 1.9);
  for (const [g, row] of [[0.15, 4], [1.4, 1], [3.45, 2], [3.7, 10], [4.85, 5], [7.4, 4], [9, 2], [10.9, 5], [13.8, 3], [37.4, 4], [35.8, 2], [33.9, 5], [31.2, 3]] as const) wave(g, row, 4.2);
  // Kalenin arkasındaki ikisi, üstlerindeki pankartı kapatmayacak boydadır
  wave(2.1, 0, 3.6);
  wave(2.58, 0, 3.6);
  // Dev bayraklar üst katın önünden ikinci katın üstüne iner
  const turkish = makeTurkish([1.44, 3.56, 12.4, 32.6].map((c) => {
    const half = 3.53 / all[Math.floor(c)]!.len(17);
    return (u, v) => spot(c + (u * 2 - 1) * half, 17.3 + 0.8 * v, 16.4 + 4.64 * v);
  }));
  const flares = makeFlares(
    ([[1.3, 3], [1.75, 9], [2.2, 4], [2.85, 6], [3.3, 3], [3.7, 10], [0.4, 9], [6.5, 5], [10.2, 5], [38.6, 6], [34.5, 5], [12.8, 9]] as const).map(([g, row]) => spot(g, (row + 0.4) * TIERS[0]!.run, TIERS[0]!.y + row * TIERS[0]!.rise + 2.3)),
    puffs,
  );
  const people = makeCrowd(seats);
  const cloth = makeFlags(flags);
  const screen = makeScreen(all);
  group.add(bake(solid), people.group, banners.mesh, turkish, flares, boards.group, makeBeams(), cloth, screen.group);

  const waving = cloth.material as ShaderMaterial;
  return {
    group,
    board: screen.show,
    change: banners.change,
    update(time, excitement) {
      blow(time, excitement);
      people.uniforms.uTime!.value = time;
      people.uniforms.uHype!.value = excitement;
      waving.uniforms.uTime!.value = time;
      waving.uniforms.uHype!.value = excitement;
      for (const m of [banners.mesh.material, turkish.material, flares.material]) {
        m.uniforms.uTime!.value = time;
        m.uniforms.uHype!.value = excitement;
      }
      banners.paint();
      boards.update(time);
    },
    party(level, color) {
      boards.uniforms.uParty.value = level;
      boards.uniforms.uTint.value.set(color);
    },
    away(color) {
      people.uniforms.uAway!.value.set(color);
    },
  };
}

/** Panodaki yazılar bu kadar saniyede bir döner; dönüşün kendisi TURN sürer */
const HOLD = 7;
const TURN = 0.7;

/** Saha kenarındaki ve katların önündeki LED'ler: kayan ve sık sık yenisiyle değişen yazı, golde ışık dalgası. */
function makeBoards() {
  const W = 2048;
  const H = 64;
  type Look = [bg: string, ink: string];
  const own: Look = ['#d8ff3e', '#0a0f1a'];
  const cell = (g: CanvasRenderingContext2D, text: string, [bg, ink]: Look, x: number, y: number) => {
    g.fillStyle = bg;
    g.fillRect(x, y, W / 4, H);
    g.fillStyle = ink;
    g.font = `850 48px ${TALL}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, x + W / 8, y + H / 2 + 3, W / 4 - 24);
  };
  /** İki satırlık doku: biri görünürken öteki yeni yazılarla boyanır. looks'un null olanı oyunun adıdır */
  const strip = (from: readonly string[], looks: (Look | null)[]) => {
    const [c, g] = canvas(W, H * 2);
    const bag = new Shuffle(from);
    const t = texture(c);
    const paint = (row: number) => {
      const words = bag.take(looks.filter(Boolean).length);
      looks.forEach((look, i) => {
        // Doku alttan başlar: 0. satır altta
        cell(g, look ? words.pop()! : '9.15', look ?? own, (i * W) / 4, H * (1 - row));
      });
      t.needsUpdate = true;
    };
    paint(0);
    paint(1);
    return { map: t, paint };
  };
  const uniforms = { uTime: { value: 0 }, uRoll: { value: 0 }, uParty: { value: 0 }, uTint: { value: new Color('#d8ff3e') } };
  const led = (map: CanvasTexture, gain: number) => new ShaderMaterial({
    uniforms: { ...uniforms, uLit: show.uLit, uMap: { value: map }, uGain: { value: gain } },
    side: DoubleSide,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform float uTime, uRoll, uParty, uGain, uLit; uniform vec3 uTint; varying vec2 vUv;
      void main(){
        // Yazı aşağı kayar, üstünden yenisi gelir. Türevler satır sınırında sıçramasın diye elle verilir
        vec2 q = vec2(vUv.x + uTime * .018, clamp(vUv.y, .02, .98) + uRoll);
        vec2 d = vec2(1., .5);
        vec3 c = textureGrad(uMap, vec2(q.x, (mod(floor(q.y), 2.) + clamp(fract(q.y), .02, .98)) * .5), dFdx(vUv) * d, dFdy(vUv) * d).rgb;
        float wave = smoothstep(.35, 1., sin(vUv.x * 26. - uTime * 15.) * .5 + .5);
        c = mix(c, uTint * (.08 + 1.5 * wave), uParty);
        // LED noktaları yakından seçilir
        vec2 px = fract(vec2(vUv.x * 1600., vUv.y * 44.)) - .5;
        float fw = fwidth(vUv.y * 44.);
        c *= mix(.62 + .5 * smoothstep(.5, .2, length(px)), .86, smoothstep(.25, .8, fw));
        // Açılışta panolar şerit boyunca akarak yanar
        gl_FragColor = vec4(c * uGain * step(fract(vUv.x * .5), uLit * 1.6 - .5), 1.);
      }`,
  });
  const low = strip(LED, [null, ['#0a1326', '#6fe3ff'], ['#0a0f1a', '#ffffff'], ['#ff4d2e', '#ffffff']]);
  const high = strip(RING, [['#12307c', '#ffffff'], null, ['#1b4cc0', '#ffffff'], ['#0d2460', '#d8ff3e']]);
  const mat = led(low.map, 0.95);
  const ribbon = led(high.map, 0.9);
  let turned = 0;
  const update = (time: number) => {
    const n = Math.floor(time / HOLD);
    uniforms.uTime.value = time;
    uniforms.uRoll.value = (n % 2) + Math.min(1, (time % HOLD) / TURN);
    // Dönüş bitince arkada kalan satır yeniden yazılır
    if (n === turned || time % HOLD < TURN) return;
    turned = n;
    for (const s of [low, high]) s.paint(n % 2);
  };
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
  return { group, uniforms, ribbon, update };
}

/** Çatı kenarında huzmesi görünen projektör kümeleri */
const LIGHTS = [[-31, -5], [31, -5], [-39.5, 34], [39.5, 34], [-36, 108], [36, 108]] as const;

/** Projektörlerden sahaya inen, tozda görünen ışık huzmeleri */
function makeBeams(): Group {
  const group = new Group();
  const mat = new ShaderMaterial({
    uniforms: { uLit: show.uLit, uZ: { value: 0 } },
    transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
    vertexShader: 'varying vec2 vUv; varying vec3 vN, vV; void main(){ vUv = uv; vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
    fragmentShader: /* glsl */ `varying vec2 vUv; varying vec3 vN, vV; uniform float uZ; ${LIT}
      void main(){ float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.2); float a = pow(max(vUv.y, 0.), 2.6) * edge * .13 * lit(uZ);
        gl_FragColor = vec4(vec3(.62, .78, 1.) * a, a); }`,
  });
  const flare = new ShaderMaterial({
    uniforms: { uLit: show.uLit, uZ: { value: 0 } },
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    // Her zaman kameraya bakan ışık halesi
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; vec4 p = modelViewMatrix * vec4(0., 0., 0., 1.); p.xy += position.xy; gl_Position = projectionMatrix * p; }',
    fragmentShader: /* glsl */ `varying vec2 vUv; uniform float uZ; ${LIT}
      void main(){ vec2 p = (vUv - .5) * 2.; float r = length(p);
        float a = pow(max(0., 1. - r), 3.) * .75 + pow(max(0., 1. - abs(p.y) * 7.), 2.) * pow(max(0., 1. - abs(p.x)), 2.) * .4; a *= lit(uZ);
        gl_FragColor = vec4(vec3(.75, .87, 1.) * a, a); }`,
  });
  /** Aynı gölgelendirici, kendi kümesiyle yanan kopya */
  const at = (m: ShaderMaterial, z: number) => {
    const c = m.clone();
    c.uniforms = { uLit: show.uLit, uZ: { value: z } };
    return c;
  };
  for (const [x, z] of LIGHTS) {
    const from = new Vector3(x, ROOF.y - 0.6, z);
    const to = new Vector3(x * -0.1, 0, z < 0 ? 20 : 60);
    const l = from.distanceTo(to);
    const cone = new Mesh(new ConeGeometry(12, l, 24, 1, true), at(mat, z));
    cone.position.copy(from).add(to).multiplyScalar(0.5);
    cone.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), from.clone().sub(to).normalize());
    const f = new Mesh(new PlaneGeometry(20, 20), at(flare, z));
    f.position.copy(from).addScaledVector(to.clone().sub(from).normalize(), 1);
    f.frustumCulled = false;
    cone.renderOrder = f.renderOrder = 4;
    group.add(cone, f);
  }
  return group;
}

interface Flag {
  p: Vector3;
  w: number;
  side: Seat['side'] | 'turkish';
  /** Bezin baktığı yön; verilmezse kaleden sahaya */
  yaw?: number;
}

/** Taraftarın içinde sallanan bayraklar: takımların renkleri ve Türk bayrağı */
function makeFlags(spots: Flag[]): Mesh {
  const r = makeRng(61);
  const geo = new InstancedBufferGeometry();
  const quad = new PlaneGeometry(1, 1, 16, 5).translate(0.5, -0.5, 0);
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  const at: number[] = [];
  const size: number[] = [];
  const a: number[] = [];
  const b: number[] = [];
  const kind: number[] = [];
  const colors = { home: ['#ffffff', '#16307c', '#e0ab2b'], away: ['#c9ced8', '#ffffff', '#20242e'] };
  const add = (x: number, y: number, z: number, w: number, live: number, side: Flag['side'], yaw = 0) => {
    const tr = side === 'turkish';
    const p = colors[tr ? 'home' : side];
    const i = Math.floor(r() * 3);
    const phase = r() * 6.3;
    // Önce bez, sonra direği; ikisi aynı sallanır
    for (const pole of [0, 1]) {
      at.push(x, y, z);
      size.push(w, w * (tr ? 2 / 3 : 0.64), phase, live);
      kind.push(pole ? 2 : tr ? 1 : 0, yaw);
      for (const [out, n] of [[a, i], [b, i + 1]] as const) out.push(...new Color(p[n % 3]!).toArray());
    }
  };
  for (const f of spots) add(f.p.x, f.p.y, f.p.z, f.w, 1, f.side, f.yaw);
  geo.setAttribute('at', new InstancedBufferAttribute(new Float32Array(at), 3));
  geo.setAttribute('size', new InstancedBufferAttribute(new Float32Array(size), 4));
  geo.setAttribute('ca', new InstancedBufferAttribute(new Float32Array(a), 3));
  geo.setAttribute('cb', new InstancedBufferAttribute(new Float32Array(b), 3));
  geo.setAttribute('kind', new InstancedBufferAttribute(new Float32Array(kind), 2));
  geo.instanceCount = at.length / 3;
  const m = new Mesh(geo, new ShaderMaterial({
    side: DoubleSide,
    uniforms: { ...show, uTime: { value: 0 }, uHype: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec3 at; attribute vec4 size; attribute vec3 ca, cb; attribute vec2 kind; uniform float uTime, uGust, uHype, uCloth; ${LIT}
      varying vec2 vP; varying vec3 vA, vB; varying float vL, vS, vKind;
      void main(){
        vS = floor(fract(size.z * 3.7) * 4.); vA = ca; vB = cb; vKind = kind.x; vP = vec2(position.x, -position.y);
        float t = uTime * 3.1 + size.z; float k = position.x;
        // Taraftarın elindeki bayrak, coşkuyla sağa sola sallanır
        float large = smoothstep(2.5, 4., size.x);
        float turn = mix(uTime * 1.3 + uGust * 1.2, uTime * 1.25 + uGust * .4, large) + size.z;
        float sw = size.w * sin(turn) * mix(.25 + .5 * uHype, .5 + .25 * uHype, large);
        vec3 p = vec3(position.xy * size.xy, 0.);
        if (kind.x > 1.5) {
          // Direk: bezin üstünden elin altına
          p = vec3((position.x - 1.) * .05 * (1. + large), .06 + position.y * size.y * 1.45, 0.);
          k = 0.;
        }
        // Büyük bez rüzgârla dolar: uca doğru büyüyen dalga, savrulduğu yönün gerisinde kalan uç
        p.y += large * k * (sin(k * 7. - t * 1.5 + position.y) * .1 - cos(turn) * .1 * k) * size.y;
        p.x -= large * k * k * .06 * size.x * (1. + sin(t));
        p.z += sin(k * 6. - t) * .16 * k * size.x; p.y -= k * k * .1 * size.y + sin(k * 5. - t) * .05 * k;
        vL = .86 + mix(.22 * cos(k * 6. - t), .24 * cos(k * 7. - t * 1.5 + position.y), large) * min(1., k * 3.); vL *= mix(.08, 1., lit(at.z));
        p *= smoothstep(0., .3, uCloth - .7 * fract(size.z * 1.7));
        float c = cos(sw), s = sin(sw); vec2 q = vec2(p.x, p.y + size.y * 1.2 * size.w);
        p.xy = mix(p.xy, mat2(c, -s, s, c) * q - vec2(0., size.y * 1.2), size.w);
        p.xz = vec2(cos(kind.y) * p.x + sin(kind.y) * p.z, cos(kind.y) * p.z - sin(kind.y) * p.x);
        gl_Position = projectionMatrix * viewMatrix * vec4(at + p, 1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vP; varying vec3 vA, vB; varying float vL, vS, vKind; ${TURKISH}
      void main(){
        // Dört desen: orta bant, dikey bant, dama, çapraz
        vec2 q = step(.5, vP);
        float k = vS < .5 ? step(.34, vP.y) * step(vP.y, .66) : vS < 1.5 ? step(.36, vP.x) * step(vP.x, .64) : vS < 2.5 ? abs(q.x - q.y) : step(vP.x, vP.y);
        vec3 c = mix(mix(vA, vB, k), turkish(vec2(vP.x * 1.5, .5 - vP.y)), step(.5, vKind));
        if (vKind > 1.5) c = vec3(.55, .57, .6);
        gl_FragColor = vec4(c * vL * .34, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  m.frustumCulled = false;
  return m;
}

/** Skor ekranları: biri kale arkasında ikinci katın önünde, ikisi köşelerde */
function makeScreen(all: Block[]): { group: Group; show: Stadium['board'] } {
  const [c, g] = canvas(512, 192);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  const group = new Group();
  const steel = new MeshStandardMaterial({ color: 0x141c2c, roughness: 0.5 });
  const face = new MeshBasicMaterial({ map: t, color: new Color(1.4, 1.4, 1.4) });
  const add = (p: Vector3, w: number, look: Vector3) => {
    const h = w * 0.375;
    const s = new Group();
    const plane = new Mesh(new PlaneGeometry(w, h), face);
    plane.position.z = 0.27;
    s.add(new Mesh(new BoxGeometry(w + 0.6, h + 0.6, 0.5), steel), plane);
    s.position.copy(p);
    s.lookAt(look);
    group.add(s);
  };
  add(new Vector3(0, 13.6, Z0 - 11), 13, new Vector3(0, 11, 40));
  for (const [i, k] of [[6, 0.5], [all.length - 2, 0.5]] as const) add(all[i]!.at(k, 17.4, 21.4), 13, new Vector3(0, 6, 30));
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
