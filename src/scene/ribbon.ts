import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, Vector3, type IUniform } from 'three';

const T = new Vector3();
const V = new Vector3();

/** Kameraya bakan şerit: top izi ve nişan yolu bunu kullanır. uv.x baştan sona 0..1, uv.y enine 0..1. */
export class Ribbon {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly pos: Float32Array;

  constructor(private readonly n: number, uniforms: Record<string, IUniform>, fragment: string, additive: boolean) {
    this.pos = new Float32Array(n * 6);
    const uv = new Float32Array(n * 4);
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      uv.set([i / (n - 1), 0, i / (n - 1), 1], i * 4);
      if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setIndex(idx);
    const mat = new ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, side: DoubleSide, fragmentShader: fragment,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    });
    if (additive) mat.blending = 2;
    this.mesh = new Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 5;
  }

  /** at: i. noktayı yazar; width: i. noktadaki yarı genişlik */
  shape(eye: Vector3, at: (i: number, out: Vector3) => void, width: (k: number) => number): void {
    const { n, pos } = this;
    const pts: Vector3[] = [];
    for (let i = 0; i < n; i++) {
      const p = new Vector3();
      at(i, p);
      pts.push(p);
    }
    for (let i = 0; i < n; i++) {
      const p = pts[i]!;
      T.copy(pts[Math.min(n - 1, i + 1)]!).sub(pts[Math.max(0, i - 1)]!);
      V.copy(eye).sub(p);
      T.cross(V);
      const l = T.length();
      T.multiplyScalar(l > 1e-6 ? width(i / (n - 1)) / l : 0);
      pos.set([p.x - T.x, p.y - T.y, p.z - T.z, p.x + T.x, p.y + T.y, p.z + T.z], i * 6);
    }
    this.mesh.geometry.getAttribute('position').needsUpdate = true;
  }
}
