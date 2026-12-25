import { CanvasTexture, LinearSRGBColorSpace, Mesh, MeshPhysicalMaterial, SRGBColorSpace, SphereGeometry } from 'three';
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

export function makeBallMesh(size: number): Mesh {
  const W = size;
  const H = size / 2;
  const list = panels();
  const height = new Float32Array(W * H);
  const color = document.createElement('canvas');
  color.width = W;
  color.height = H;
  const cg = color.getContext('2d')!;
  const img = cg.createImageData(W, H);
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
      const ring = pent ? e > 0.09 && e < 0.125 : false;
      const base = pent ? (ring ? [235, 238, 236] : [22, 38, 52]) : [240, 241, 236];
      const k = 0.42 + 0.58 * Math.min(1, e / 0.022);
      img.data.set([base[0]! * k, base[1]! * k, base[2]! * k, 255], o * 4);
    }
  }
  cg.putImageData(img, 0, 0);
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
  const map = new CanvasTexture(color);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  const normalMap = new CanvasTexture(normal);
  normalMap.colorSpace = LinearSRGBColorSpace;
  const mesh = new Mesh(
    new SphereGeometry(BALL_R, 48, 32),
    new MeshPhysicalMaterial({ map, normalMap, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35 }),
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
