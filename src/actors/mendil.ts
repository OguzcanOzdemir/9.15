import { BufferAttribute, CanvasTexture, DoubleSide, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Vector3 } from 'three';

const N = 7;
const SIZE = 0.36;
const GAP = SIZE / (N - 1);
const TICK = 1 / 120;

/** Halay başının mendili: bir köşesinden tutulan bez. Her düğüm kendi ağırlığıyla savrulur, komşularına bağlıdır. */
export class Mendil {
  readonly mesh: Mesh<PlaneGeometry, MeshStandardMaterial>;
  private readonly at = Array.from({ length: N * N }, () => new Vector3());
  private readonly was = Array.from({ length: N * N }, () => new Vector3());
  private readonly ties: [number, number, number][] = [];
  private readonly from = new Vector3();
  private left = 0;

  constructor() {
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const a = j * N + i;
        if (i + 1 < N) this.ties.push([a, a + 1, GAP]);
        if (j + 1 < N) this.ties.push([a, a + N, GAP]);
        if (i + 1 < N && j + 1 < N) this.ties.push([a, a + N + 1, GAP * Math.SQRT2], [a + 1, a + N, GAP * Math.SQRT2]);
      }
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = '#d81e34';
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = g.fillStyle = '#fff4dc';
    g.lineWidth = 5;
    g.strokeRect(9, 9, 110, 110);
    for (let y = 32; y < 110; y += 32) for (let x = 32; x < 110; x += 32) g.fillRect(x - 4, y - 4, 8, 8);
    const map = new CanvasTexture(c);
    map.colorSpace = SRGBColorSpace;
    this.mesh = new Mesh(new PlaneGeometry(1, 1, N - 1, N - 1), new MeshStandardMaterial({ map, side: DoubleSide, roughness: 0.85, emissive: '#fff', emissiveMap: map, emissiveIntensity: 0.35 }));
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.visible = false;
  }

  /** hand: parmak uçlarının dünyadaki yeri; null ise mendil cebindedir */
  update(hand: Vector3 | null, dt: number): void {
    const { at, was, mesh, from } = this;
    if (!hand) {
      mesh.visible = false;
      return;
    }
    if (!mesh.visible || hand.distanceTo(from) > 0.6) {
      // Cebinden çıkan bez aşağı sarkar
      at.forEach((p, a) => was[a]!.copy(p.set(((a % N) - Math.floor(a / N)) * GAP * 0.3, -((a % N) + Math.floor(a / N)) * GAP * 0.65, (a % 3) * 0.004).add(hand)));
      from.copy(hand);
      this.left = 0;
      mesh.visible = true;
    }
    this.left = Math.min(0.1, this.left + dt);
    const n = Math.floor(this.left / TICK);
    this.left -= n * TICK;
    const start = from.clone();
    for (let k = 1; k <= n; k++) {
      from.lerpVectors(start, hand, k / n);
      at.forEach((p, a) => {
        const o = was[a]!;
        const [x, y, z] = [p.x, p.y, p.z];
        p.set(x + (x - o.x) * 0.975, y + (y - o.y) * 0.975 - 9.8 * TICK * TICK, z + (z - o.z) * 0.975);
        o.set(x, y, z);
      });
      for (let pass = 0; pass < 6; pass++) {
        at[0]!.copy(from);
        for (const [a, b, rest] of this.ties) {
          const [p, r] = [at[a]!, at[b]!];
          const [dx, dy, dz] = [r.x - p.x, r.y - p.y, r.z - p.z];
          const len = Math.hypot(dx, dy, dz) || 1e-6;
          const f = ((len - rest) / len) * 0.5;
          p.set(p.x + dx * f, p.y + dy * f, p.z + dz * f);
          r.set(r.x - dx * f, r.y - dy * f, r.z - dz * f);
        }
      }
      at[0]!.copy(from);
    }
    const pos = mesh.geometry.getAttribute('position') as BufferAttribute;
    at.forEach((p, a) => pos.setXYZ(a, p.x, p.y, p.z));
    pos.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  }
}
