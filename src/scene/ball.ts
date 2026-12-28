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

/** Kafes köşesinin son hesaplanan değerleri: komşu pikseller aynı köşeleri sorar, sinüs her seferinde alınmaz */
const seen = new Int32Array(1 << 16).fill(-1);
const known = new Float64Array(1 << 16);
/** Tam sayı köşenin sözde rastgele değeri, 0..1 */
function hash(x: number, y: number, z: number): number {
  const key = ((x + 512) << 20) | ((y + 512) << 10) | (z + 512);
  const i = Math.imul(key, 0x9e3779b1) >>> 16;
  if (seen[i] === key) return known[i]!;
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  seen[i] = key;
  return (known[i] = s - Math.floor(s));
}
const smooth = (t: number): number => t * t * (3 - 2 * t);
/** Yumuşak üç boyutlu gürültü, 0..1; kürede ek yeri görünmez */
function noise(x: number, y: number, z: number): number {
  const a = Math.floor(x);
  const b = Math.floor(y);
  const c = Math.floor(z);
  const u = smooth(x - a);
  const v = smooth(y - b);
  const w = smooth(z - c);
  let s = 0;
  for (let i = 0; i < 8; i++) {
    const p = i & 1;
    const q = (i >> 1) & 1;
    const r = i >> 2;
    s += hash(a + p, b + q, c + r) * (p ? u : 1 - u) * (q ? v : 1 - v) * (r ? w : 1 - w);
  }
  return s;
}
const cloud = (x: number, y: number, z: number): number => noise(x, y, z) * 0.55 + noise(x * 2.1, y * 2.1, z * 2.1) * 0.3 + noise(x * 4.3, y * 4.3, z * 4.3) * 0.15;
/** Son bakılan hücrenin çevresindeki 27 merkez; yan yana pikseller çoğunlukla aynı hücrededir */
const hubs = new Float64Array(81);
const home = [NaN, NaN, NaN];
/** En yakın hücre merkezine ve ikinciye uzaklık farkı; petek ve benek için */
function cells(x: number, y: number, z: number): [near: number, gap: number] {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  if (i !== home[0] || j !== home[1] || k !== home[2]) {
    home[0] = i;
    home[1] = j;
    home[2] = k;
    let n = 0;
    for (let c = i - 1; c <= i + 1; c++)
      for (let d = j - 1; d <= j + 1; d++)
        for (let e = k - 1; e <= k + 1; e++) {
          hubs[n++] = c + hash(c, d, e);
          hubs[n++] = d + hash(e, c, d);
          hubs[n++] = e + hash(d, e, c);
        }
  }
  let a = 81;
  let b = 81;
  for (let n = 0; n < 81; n += 3) {
    const [p, q, r] = [hubs[n]! - x, hubs[n + 1]! - y, hubs[n + 2]! - z];
    const l = p * p + q * q + r * r;
    if (l < a) {
      b = a;
      a = l;
    } else if (l < b) b = l;
  }
  a = Math.sqrt(a);
  return [a, Math.sqrt(b) - a];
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
  const hexes = Float64Array.from(list.filter((p) => !p.pent).flatMap((p) => p.c));
  const pents = Float64Array.from(list.filter((p) => p.pent).flatMap((p) => p.c));
  /** Yöne en yakın iki panelin açısının kosinüsü */
  const top = [0, 0] as [number, number];
  const nearest = (c: Float64Array, x: number, y: number, z: number): void => {
    let a = -2;
    let b = -2;
    for (let i = 0; i < c.length; i += 3) {
      const d = c[i]! * x + c[i + 1]! * y + c[i + 2]! * z;
      if (d > a) {
        b = a;
        a = d;
      } else if (d > b) b = d;
    }
    top[0] = Math.min(1, a);
    top[1] = Math.min(1, b);
  };
  /** Sütunların yönü */
  const cu = Float64Array.from({ length: W }, (_, x) => -Math.cos((x / W) * Math.PI * 2));
  const su = Float64Array.from({ length: W }, (_, x) => Math.sin((x / W) * Math.PI * 2));
  const height = new Float32Array(W * H);
  /** Piksel başına dikiş uzaklığı ve bölge (0 altıgen, 1 beşgen, 2 halka); renk giydirmede yeniden kullanılır */
  const edge = new Float32Array(W * H);
  const zone = new Uint8Array(W * H);
  const pentAt = new Float32Array(W * H);
  // Paneller karşılıklıdır: alt yarı, üst yarının yarım tur dönmüş halidir
  for (let y = 0; y <= H / 2; y++) {
    const th = (y / H) * Math.PI;
    const sy = Math.cos(th);
    const r = Math.sin(th);
    for (let x = 0; x < W; x++) {
      const vx = cu[x]! * r;
      const vz = su[x]! * r;
      nearest(hexes, vx, sy, vz);
      const h1 = Math.acos(top[0]);
      const h2 = Math.acos(top[1]);
      nearest(pents, vx, sy, vz);
      const far = Math.acos(top[0]);
      // Beşgenler küçük: kenarı altıgen lehine kaydırılır
      const p1 = far + 0.056;
      const p2 = Math.acos(top[1]) + 0.056;
      const pent = p1 < h1;
      const e = pent ? Math.min(h1, p2) - p1 : Math.min(h2, p1) - h1; // dikişe uzaklık
      const seam = Math.min(1, e / 0.035);
      const o = y * W + x;
      height[o] = Math.sqrt(seam) * 1;
      edge[o] = e;
      pentAt[o] = far;
      zone[o] = pent ? (e > 0.09 && e < 0.125 ? 2 : 1) : 0;
      if (!y || y === H / 2) continue;
      const across = (H - y) * W + ((x + W / 2) % W);
      height[across] = height[o]!;
      edge[across] = e;
      pentAt[across] = far;
      zone[across] = zone[o]!;
    }
  }
  const normal = document.createElement('canvas');
  normal.width = W;
  normal.height = H;
  const ng = normal.getContext('2d')!;
  const nm = ng.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const row = y * W;
    const up = Math.max(0, y - 1) * W;
    const down = Math.min(H - 1, y + 1) * W;
    for (let x = 0; x < W; x++) {
      const dx = (height[row + ((x + 1) % W)]! - height[row + ((x + W - 1) % W)]!) * 1.3;
      const dy = (height[down + x]! - height[up + x]!) * 1.3;
      const l = Math.sqrt(dx * dx + dy * dy + 1);
      const o = (row + x) * 4;
      nm.data[o] = 128 - (dx / l) * 127;
      nm.data[o + 1] = 128 + (dy / l) * 127;
      nm.data[o + 2] = 128 + 127 / l;
      nm.data[o + 3] = 255;
    }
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
      const spot: Spot = { v: [0, 0, 0], u: 0, w: 0, pent: 0 };
      for (let y = 0, o = 0; y < H; y++) {
        spot.w = y / H;
        const r = Math.sin(spot.w * Math.PI);
        spot.v[1] = Math.cos(spot.w * Math.PI);
        for (let x = 0; x < W; x++, o++) {
          const seam = Math.min(1, edge[o]! / 0.022);
          let c = colors[zone[o]!]!;
          let k = 0.42 + 0.58 * seam;
          let l = zone[o] === 1 ? 1 : 1 - seam;
          if (art) {
            spot.v[0] = cu[x]! * r;
            spot.v[2] = su[x]! * r;
            spot.u = x / W;
            spot.pent = pentAt[o]!;
            const p = art(spot);
            c = colors[p[0]]!;
            // Dikişler desenin altından hafifçe belli olur
            k = (p[1] ?? 1) * (0.8 + 0.2 * seam);
            l = p[2] ?? 0;
          }
          for (let i = 0, q = o * 4; i < 3; i++, q++) {
            img.data[q] = c[i]! * k;
            lit.data[q] = shine[i]! * l;
          }
          img.data[o * 4 + 3] = lit.data[o * 4 + 3] = 255;
        }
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
