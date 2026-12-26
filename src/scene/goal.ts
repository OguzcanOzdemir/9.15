import {
  BufferAttribute, BufferGeometry, CanvasTexture, CylinderGeometry, DoubleSide, Group, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  RepeatWrapping, SRGBColorSpace,
} from 'three';
import { BALL_R, BAR_Y, GOAL_D, POST_R, POST_X } from '../physics/constants';
import type { Vec3 } from '../physics/vec';

const CELL = 0.244;
const H = 1 / 120;

/** Verlet ipleriyle dalgalanan file. Topu itmez; topun kayıtlı yolunu izler. */
class Net {
  readonly mesh: Mesh;
  private readonly p: Float32Array;
  private readonly o: Float32Array;
  private readonly rest: Float32Array;
  private readonly pin: Uint8Array;
  private readonly links: Uint16Array;
  private readonly len: Float32Array;
  private readonly geo = new BufferGeometry();
  /** Çizim köşesi -> düğüm; dikişlerde doku ayrı kalsın diye köşeler çoğaltılır */
  private readonly map: Uint16Array;
  private readonly view: Float32Array;
  private energy = 0;
  private acc = 0;

  constructor() {
    const pts: number[] = [];
    const uv: number[] = [];
    const pins: number[] = [];
    const idx: number[] = [];
    const links: number[] = [];
    const key = new Map<string, number>();
    const zf = -POST_R;
    const D = GOAL_D - POST_R;
    const map: number[] = [];
    const node = (x: number, y: number, z: number) => {
      const k = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
      let i = key.get(k);
      if (i === undefined) {
        i = pts.length / 3;
        key.set(k, i);
        pts.push(x, y, z);
        const front = z > zf - 1e-3;
        const floor = y < 1e-3;
        const back = z < zf - D + 1e-3;
        const stay = back && y > BAR_Y - 1e-3; // arka üst halat
        pins.push(front || floor || stay ? 1 : 0);
      }
      return i;
    };
    const nx = Math.round((2 * POST_X) / CELL);
    const ny = Math.round(BAR_Y / CELL);
    const nz = Math.round(D / CELL);
    const T = 2; // hücre başına göz
    const sheet = (nu: number, nv: number, at: (i: number, j: number) => [number, number, number]) => {
      const g: number[][] = [];
      const first = map.length;
      for (let j = 0; j <= nv; j++) {
        g.push([]);
        for (let i = 0; i <= nu; i++) {
          const k = node(...at(i, j));
          g[j]!.push(k);
          map.push(k);
          uv.push(i * T, j * T);
        }
      }
      const r = (i: number, j: number) => first + j * (nu + 1) + i;
      for (let j = 0; j <= nv; j++)
        for (let i = 0; i <= nu; i++) {
          if (i < nu) links.push(g[j]![i]!, g[j]![i + 1]!);
          if (j < nv) links.push(g[j]![i]!, g[j + 1]![i]!);
          if (i < nu && j < nv) idx.push(r(i, j), r(i + 1, j), r(i, j + 1), r(i + 1, j), r(i + 1, j + 1), r(i, j + 1));
        }
    };
    const X = (i: number) => -POST_X + (2 * POST_X * i) / nx;
    const Yy = (j: number) => (BAR_Y * j) / ny;
    const Z = (k: number) => zf - (D * k) / nz;
    // Arka + üst tek parça; dikişte uv sürer
    sheet(nx, ny + nz, (i, j) => (j <= ny ? [X(i), Yy(j), Z(nz)] : [X(i), BAR_Y, Z(nz - (j - ny))]));
    for (const s of [-1, 1]) sheet(nz, ny, (k, j) => [s * POST_X, Yy(j), Z(k)]);

    this.map = new Uint16Array(map);
    this.view = new Float32Array(map.length * 3);
    this.p = new Float32Array(pts);
    this.o = new Float32Array(pts);
    this.pin = new Uint8Array(pins);
    this.links = new Uint16Array(links);
    this.len = new Float32Array(links.length / 2);
    for (let l = 0; l < this.len.length; l++) {
      const a = links[l * 2]! * 3;
      const b = links[l * 2 + 1]! * 3;
      this.len[l] = Math.hypot(pts[a]! - pts[b]!, pts[a + 1]! - pts[b + 1]!, pts[a + 2]! - pts[b + 2]!) * 1.006;
    }
    this.geo.setAttribute('position', new BufferAttribute(this.view, 3));
    this.geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    this.geo.setIndex(idx);
    const mat = new MeshBasicMaterial({ map: netTexture(), color: 0xffffff, transparent: true, side: DoubleSide, depthWrite: false });
    this.mesh = new Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    // Kendi ağırlığıyla sarkmış başlangıç durumu
    for (let i = 0; i < 260; i++) this.step(null);
    this.rest = this.p.slice();
    this.reset();
  }

  reset(): void {
    this.p.set(this.rest);
    this.o.set(this.rest);
    this.energy = 0.2;
    this.upload();
  }

  private upload(): void {
    const { map, view, p } = this;
    for (let i = 0; i < map.length; i++) {
      const a = map[i]! * 3;
      view[i * 3] = p[a]!;
      view[i * 3 + 1] = p[a + 1]!;
      view[i * 3 + 2] = p[a + 2]!;
    }
    this.geo.getAttribute('position').needsUpdate = true;
  }

  update(dt: number, ball: Vec3): void {
    const close = ball.z < 0.4 && ball.z > -4 && Math.abs(ball.x) < POST_X + 1.2 && ball.y < BAR_Y + 1.2;
    if (close) this.energy = 1;
    else this.energy *= Math.exp(-dt * 0.9);
    if (this.energy < 0.04) return;
    this.acc = Math.min(this.acc + dt, 0.05);
    let moved = false;
    while (this.acc >= H) {
      this.acc -= H;
      this.step(close ? ball : null);
      moved = true;
    }
    if (moved) this.upload();
  }

  private step(ball: Vec3 | null): void {
    const { p, o, pin, links, len } = this;
    const n = pin.length;
    for (let i = 0; i < n; i++) {
      if (pin[i]) continue;
      const a = i * 3;
      for (let k = 0; k < 3; k++) {
        const c = p[a + k]!;
        p[a + k] = c + (c - o[a + k]!) * 0.982 - (k === 1 ? 9.81 * H * H : 0);
        o[a + k] = c;
      }
    }
    if (ball) this.push(ball);
    for (let it = 0; it < 5; it++) {
      for (let l = 0; l < len.length; l++) {
        const i = links[l * 2]!;
        const j = links[l * 2 + 1]!;
        const a = i * 3;
        const b = j * 3;
        const dx = p[b]! - p[a]!;
        const dy = p[b + 1]! - p[a + 1]!;
        const dz = p[b + 2]! - p[a + 2]!;
        const d2 = dx * dx + dy * dy + dz * dz;
        const L = len[l]!;
        if (d2 <= L * L) continue; // ip yalnızca çekilir
        const d = Math.sqrt(d2);
        const wa = pin[i] ? 0 : 1;
        const wb = pin[j] ? 0 : 1;
        if (!(wa + wb)) continue;
        const f = (d - L) / d / (wa + wb);
        p[a]! += dx * f * wa;
        p[a + 1]! += dy * f * wa;
        p[a + 2]! += dz * f * wa;
        p[b]! -= dx * f * wb;
        p[b + 1]! -= dy * f * wb;
        p[b + 2]! -= dz * f * wb;
      }
    }
    if (ball) this.push(ball);
  }

  /** Topun dışarı ittiği düğümleri topun önüne taşır. */
  private push(b: Vec3): void {
    const { p, pin } = this;
    const R = BALL_R + 0.02;
    const inside = Math.abs(b.x) < POST_X + 0.5 && b.y < BAR_Y + 0.5;
    if (!inside) return;
    const W = 0.3;
    for (let i = 0; i < pin.length; i++) {
      if (pin[i]) continue;
      const a = i * 3;
      const dx = p[a]! - b.x;
      const dy = p[a + 1]! - b.y;
      const dz = p[a + 2]! - b.z;
      const rx = this.rest?.[a] ?? p[a]!;
      const ry = this.rest?.[a + 1] ?? p[a + 1]!;
      const rz = this.rest?.[a + 2] ?? p[a + 2]!;
      const cap = (r2: number) => (r2 < W * W ? R * Math.sqrt(1 - r2 / (W * W)) : -9);
      if (rz < -GOAL_D + 0.1 && ry < BAR_Y - 0.05) {
        const c = cap(dx * dx + dy * dy);
        if (c > -9 && dz > -c) p[a + 2] = b.z - c;
      } else if (Math.abs(rx) > POST_X - 0.05) {
        const s = Math.sign(rx);
        const c = cap(dy * dy + dz * dz);
        const outside = (b.x * s - POST_X) > 0 && b.z > -GOAL_D && this.fromOutside(b);
        if (c > -9) {
          if (outside) {
            if (dx * s > -c) p[a] = b.x - s * c;
          } else if (dx * s < c && b.x * s < POST_X + 0.8) p[a] = b.x + s * c;
        }
      } else if (ry > BAR_Y - 0.05) {
        const c = cap(dx * dx + dz * dz);
        if (c > -9) {
          if (b.y > BAR_Y) {
            if (dy > -c) p[a + 1] = b.y - c;
          } else if (dy < c) p[a + 1] = b.y + c;
        }
      }
    }
  }

  private last = 0;
  private outer = false;
  /** Yan fileye dıştan mı içten mi geldiğini, topun çizgiyi nereden geçtiğine bakarak hatırlar. */
  private fromOutside(b: Vec3): boolean {
    return this.outer && b.z < 0.2;
  }
  track(b: Vec3): void {
    if (b.z > 0 || this.last > 0) this.outer = Math.abs(b.x) > POST_X;
    this.last = b.z;
  }
}

function netTexture(): CanvasTexture {
  const n = 64;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!;
  // Saydam bölge de beyaz: uzak mip düzeylerinde ipler kararmaz
  g.fillStyle = 'rgba(255,255,255,0.012)';
  g.fillRect(0, 0, n, n);
  g.fillStyle = '#fff';
  const w = 2.6;
  g.fillRect(0, 0, n, w);
  g.fillRect(0, n - w, n, w);
  g.fillRect(0, 0, w, n);
  g.fillRect(n - w, 0, w, n);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = 8;
  return t;
}

export interface Goal {
  /** Filenin parlaklığı 0..1; ip ışıktan bağımsız çizilir */
  light: (k: number) => void;
  group: Group;
  net: { update: (dt: number, ball: Vec3) => void; reset: () => void };
}

export function makeGoal(): Goal {
  const group = new Group();
  const white = new MeshStandardMaterial({ color: 0xf4f6f5, roughness: 0.32 });
  const steel = new MeshStandardMaterial({ color: 0x9aa4ab, roughness: 0.45, metalness: 0.6 });
  const tube = (r: number, a: [number, number, number], b: [number, number, number], m: MeshStandardMaterial) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
    const l = Math.hypot(...d);
    const mesh = new Mesh(new CylinderGeometry(r, r, l, 20), m);
    mesh.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    if (Math.abs(d[0]) > 0.5 * l) mesh.rotation.z = Math.PI / 2;
    else if (Math.abs(d[2]) > 0.5 * l) mesh.rotation.x = Math.PI / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  for (const s of [-1, 1]) {
    tube(POST_R, [s * POST_X, 0, -POST_R], [s * POST_X, BAR_Y + POST_R, -POST_R], white);
    tube(0.03, [s * POST_X, 0, -GOAL_D - 0.06], [s * POST_X, BAR_Y, -GOAL_D - 0.06], steel);
    tube(0.03, [s * POST_X, 0.03, -GOAL_D], [s * POST_X, 0.03, -POST_R], steel);
  }
  tube(POST_R, [-POST_X - POST_R, BAR_Y, -POST_R], [POST_X + POST_R, BAR_Y, -POST_R], white);
  tube(0.03, [-POST_X, 0.03, -GOAL_D], [POST_X, 0.03, -GOAL_D], steel);
  const net = new Net();
  group.add(net.mesh);
  return {
    group,
    light: (k) => (net.mesh.material as MeshBasicMaterial).color.setScalar(k),
    net: {
      update: (dt, b) => {
        net.track(b);
        net.update(dt, b);
      },
      reset: () => net.reset(),
    },
  };
}
