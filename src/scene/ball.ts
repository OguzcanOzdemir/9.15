import { CanvasTexture, Color, LinearSRGBColorSpace, Mesh, MeshPhysicalMaterial, SRGBColorSpace, SphereGeometry } from 'three';
import type { BallSkin } from '../core/progress';
import { BALL_R } from '../physics/constants';

/** 32 panelli top: 12 beşgen ve 20 altıgenin merkez yönleri */
function panels(): { c: [number, number, number]; pent: boolean }[] {
  const g = (1 + Math.sqrt(5)) / 2;
  const out: { c: [number, number, number]; pent: boolean }[] = [];
  const add = (v: [number, number, number], pent: boolean) => {
    const l = Math.hypot(...v);
    out.push({ c: [v[0] / l, v[1] / l, v[2] / l], pent });
  };
  for (const a of [-1, 1])
    for (const b of [-g, g]) {
      add([0, a, b], true);
      add([a, b, 0], true);
      add([b, 0, a], true);
    }
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) add([a, b, c], false);
  for (const a of [-1 / g, 1 / g])
    for (const b of [-g, g]) {
      add([0, a, b], false);
      add([a, b, 0], false);
      add([b, 0, a], false);
    }
  return out;
}

export interface BallView {
  mesh: Mesh;
  dress: (skin: BallSkin) => void;
}

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

const hash = (x: number, y: number, z: number): number => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
/** Yumuşak üç boyutlu gürültü, 0..1; kürede ek yeri görünmez */
function noise(x: number, y: number, z: number): number {
  const [a, b, c] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const f = (t: number) => t * t * (3 - 2 * t);
  const [u, v, w] = [f(x - a), f(y - b), f(z - c)];
  let s = 0;
  for (let i = 0; i < 8; i++) {
    const [p, q, r] = [i & 1, (i >> 1) & 1, i >> 2];
    s += hash(a + p, b + q, c + r) * (p ? u : 1 - u) * (q ? v : 1 - v) * (r ? w : 1 - w);
  }
  return s;
}
const cloud = (x: number, y: number, z: number): number => noise(x, y, z) * 0.55 + noise(x * 2.1, y * 2.1, z * 2.1) * 0.3 + noise(x * 4.3, y * 4.3, z * 4.3) * 0.15;
/** En yakın hücre merkezine ve ikinciye uzaklık farkı; petek ve benek için */
function cells(x: number, y: number, z: number): [near: number, gap: number] {
  let a = 9;
  let b = 9;
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  for (let p = -1; p <= 1; p++)
    for (let q = -1; q <= 1; q++)
      for (let r = -1; r <= 1; r++) {
        const [c, d, e] = [i + p, j + q, k + r];
        const l = Math.hypot(c + hash(c, d, e) - x, d + hash(e, c, d) - y, e + hash(d, e, c) - z);
        if (l < a) {
          b = a;
          a = l;
        } else if (l < b) b = l;
      }
  return [a, b - a];
}

interface Spot {
  v: [number, number, number];
  /** Küre üstünde boylam ve enlem, 0..1 */
  u: number;
  w: number;
  /** En yakın beşgenin merkezine açı */
  pent: number;
}
/** Desenin o noktadaki rengi: hex 0, pent 1, ring 2, more 3+. İkinci sayı gölge, üçüncü parıltı payı */
type Paint = (s: Spot) => [color: number, shade?: number, glow?: number];
const ART: Record<NonNullable<BallSkin['art']>, Paint> = {
  plaj: ({ u, w }) => (w < 0.045 || w > 0.955 ? [0] : [[0, 1, 0, 3, 0, 4, 0, 5][Math.floor(u * 8) % 8]!, Math.abs(((u * 8) % 1) - 0.5) > 0.47 ? 0.8 : 1]),
  basket: ({ v: [x, y, z] }) => {
    const line = Math.min(Math.abs(y), Math.abs(x), Math.abs(Math.hypot(x - Math.sign(x) * 1.05, y * 0.9) - 0.62), 1) < 0.022;
    return line ? [1] : [0, 0.86 + 0.2 * noise(x * 60, y * 60, z * 60)];
  },
  tenis: ({ v: [x, y, z] }) => {
    // Topun çevresini dolanan tek dalgalı dikiş
    const d = Math.abs(y - 0.52 * Math.sin(2 * Math.atan2(z, x)) * Math.sqrt(Math.max(0, 1 - y * y)) * 1.35);
    return d < 0.07 ? [1] : [0, 0.8 + 0.3 * noise(x * 45, y * 45, z * 45)];
  },
  benek: ({ v: [x, y, z], pent }) => (Math.abs(x) < 0.03 || pent < 0.27 ? [1] : [0, 0.92 + 0.08 * y + 0.04 * z]),
  goz: ({ pent }) => (pent < 0.1 ? [1] : pent < 0.2 ? [2] : pent < 0.31 ? [3] : [0]),
  mermer: ({ v: [x, y, z] }) => {
    const n = cloud(x * 2 + 3, y * 2 + 7, z * 2);
    const vein = Math.abs(Math.sin((x + y * 1.4 + n * 2.6) * 3.4));
    return vein < 0.09 ? [1, 1, 1] : vein < 0.2 ? [2, 1, 0.25] : [0, 0.9 + 0.2 * n];
  },
  petek: ({ v: [x, y, z] }) => {
    const [near, gap] = cells(x * 4.2, y * 4.2, z * 4.2);
    return gap < 0.1 ? [1] : near < 0.24 ? [2] : [0];
  },
  dunya: ({ v: [x, y, z] }) => {
    const n = cloud(x * 1.7 + 11, y * 1.7 + 4, z * 1.7 + 8);
    return Math.abs(y) > 0.93 - 0.1 * n ? [3] : n > 0.53 ? [n > 0.63 ? 2 : 1] : [0, 0.85 + 0.3 * n];
  },
  disko: ({ u, w }) => {
    const row = Math.floor(w * 16);
    const n = Math.max(3, Math.round(32 * Math.sin(((row + 0.5) / 16) * Math.PI)));
    const [a, b] = [(u * n) % 1, (w * 16) % 1];
    if (Math.min(a, b, 1 - a, 1 - b) < 0.07) return [2, 0.3];
    const h = hash(Math.floor(u * n), row, 3);
    return [h > 0.9 ? 1 : h > 0.82 ? 3 : h > 0.75 ? 4 : 0, 0.55 + 0.6 * hash(row, Math.floor(u * n), 8)];
  },
  susam: ({ v: [x, y, z] }) => {
    const [near] = cells(x * 9, y * 6, z * 9);
    return near < 0.27 ? [1] : [cloud(x * 3, y * 3, z * 3) > 0.55 ? 2 : 0, 0.95];
  },
  gozenek: ({ v: [x, y, z] }) => (y > 0.975 ? [2] : [0, 1 - 0.22 * Math.max(0, 1 - cells(x * 13, y * 13, z * 13)[0] * 2.6)]),
};

export function makeBallMesh(size: number): BallView {
  const W = size;
  const H = size / 2;
  const list = panels();
  const height = new Float32Array(W * H);
  /** Piksel başına dikiş uzaklığı ve bölge (0 altıgen, 1 beşgen, 2 halka); renk giydirmede yeniden kullanılır */
  const edge = new Float32Array(W * H);
  const zone = new Uint8Array(W * H);
  const pentAt = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const th = (y / H) * Math.PI;
    const sy = Math.cos(th);
    const r = Math.sin(th);
    for (let x = 0; x < W; x++) {
      const ph = (x / W) * Math.PI * 2;
      const vx = -Math.cos(ph) * r;
      const vz = Math.sin(ph) * r;
      let b1 = -2;
      let b2 = -2;
      let pent = false;
      let far = 9;
      for (const p of list) {
        // Beşgenler küçük: kenarı altıgen lehine kaydırılır
        const d = Math.acos(Math.min(1, p.c[0] * vx + p.c[1] * sy + p.c[2] * vz));
        if (p.pent && d < far) far = d;
        const s = p.pent ? -d - 0.056 : -d;
        if (s > b1) {
          b2 = b1;
          b1 = s;
          pent = p.pent;
        } else if (s > b2) b2 = s;
      }
      const e = b1 - b2; // dikişe uzaklık
      const seam = Math.min(1, e / 0.035);
      const o = y * W + x;
      height[o] = Math.sqrt(seam) * 1;
      edge[o] = e;
      pentAt[o] = far;
      zone[o] = pent ? (e > 0.09 && e < 0.125 ? 2 : 1) : 0;
    }
  }
  const normal = document.createElement('canvas');
  normal.width = W;
  normal.height = H;
  const ng = normal.getContext('2d')!;
  const nm = ng.createImageData(W, H);
  const at = (x: number, y: number) => height[Math.min(H - 1, Math.max(0, y)) * W + ((x + W) % W)]!;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 1.3;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 1.3;
      const l = Math.hypot(dx, dy, 1);
      nm.data.set([128 - (dx / l) * 127, 128 + (dy / l) * 127, 128 + 127 / l, 255], (y * W + x) * 4);
    }
  ng.putImageData(nm, 0, 0);
  const layer = () => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    return { t, g: c.getContext('2d')! };
  };
  const map = layer();
  const glow = layer();
  const normalMap = new CanvasTexture(normal);
  normalMap.colorSpace = LinearSRGBColorSpace;
  const mat = new MeshPhysicalMaterial({ map: map.t, normalMap, emissiveMap: glow.t, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25 });
  const mesh = new Mesh(new SphereGeometry(BALL_R, 48, 32), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return {
    mesh,
    dress(skin) {
      const colors = [skin.hex, skin.pent, skin.ring, ...(skin.more ?? [])].map(rgb);
      const art = skin.art && ART[skin.art];
      const shine = rgb(skin.glow ?? '#000000');
      const img = map.g.createImageData(W, H);
      const lit = glow.g.createImageData(W, H);
      for (let o = 0; o < W * H; o++) {
        const seam = Math.min(1, edge[o]! / 0.022);
        let c = colors[zone[o]!]!;
        let k = 0.42 + 0.58 * seam;
        let l = zone[o] === 1 ? 1 : 1 - seam;
        if (art) {
          const u = (o % W) / W;
          const w = Math.floor(o / W) / H;
          const r = Math.sin(w * Math.PI);
          const [n, shade = 1, glow = 0] = art({ v: [-Math.cos(u * Math.PI * 2) * r, Math.cos(w * Math.PI), Math.sin(u * Math.PI * 2) * r], u, w, pent: pentAt[o]! });
          c = colors[n]!;
          // Dikişler desenin altından hafifçe belli olur
          k = shade * (0.8 + 0.2 * seam);
          l = glow;
        }
        for (let i = 0; i < 3; i++) {
          img.data[o * 4 + i] = c[i]! * k;
          lit.data[o * 4 + i] = shine[i]! * l;
        }
        img.data[o * 4 + 3] = lit.data[o * 4 + 3] = 255;
      }
      map.g.putImageData(img, 0, 0);
      glow.g.putImageData(lit, 0, 0);
      map.t.needsUpdate = glow.t.needsUpdate = true;
      mat.emissive = new Color(skin.glow ? 0xffffff : 0x000000);
      mat.emissiveIntensity = skin.glow ? 2.2 : 0;
      mat.metalness = skin.metal ?? 0;
      mat.roughness = skin.metal ? 0.2 : 0.38;
    },
  };
}
