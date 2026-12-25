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

export function makeBallMesh(size: number): BallView {
  const W = size;
  const H = size / 2;
  const list = panels();
  const height = new Float32Array(W * H);
  /** Piksel başına dikiş uzaklığı ve bölge (0 altıgen, 1 beşgen, 2 halka); renk giydirmede yeniden kullanılır */
  const edge = new Float32Array(W * H);
  const zone = new Uint8Array(W * H);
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
      for (const p of list) {
        // Beşgenler küçük: kenarı altıgen lehine kaydırılır
        const d = Math.acos(Math.min(1, p.c[0] * vx + p.c[1] * sy + p.c[2] * vz));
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
      const colors = [rgb(skin.hex), rgb(skin.pent), rgb(skin.ring)];
      const shine = rgb(skin.glow ?? '#000000');
      const img = map.g.createImageData(W, H);
      const lit = glow.g.createImageData(W, H);
      for (let o = 0; o < W * H; o++) {
        const c = colors[zone[o]!]!;
        const seam = Math.min(1, edge[o]! / 0.022);
        const k = 0.42 + 0.58 * seam;
        const l = zone[o] === 1 ? 1 : 1 - seam;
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
