import { Color, InstancedMesh, Matrix4, MeshBasicMaterial, SphereGeometry } from 'three';
import { SHOTS_PER_GAME } from '../physics/setup';
import type { Preview } from '../physics/predict';

const DOTS = 34;
const GAP = 0.62;
const OK = new Color(0xffffff);
const AIM = new Color(0xe6f24b);
const OUT = new Color(0xffa51f);
const BAD = new Color(0xff3b22);

/** Nişan alırken topun yolunu gösteren noktalar. Oyun ilerledikçe kısalır. */
export class ShotGuide {
  readonly mesh = new InstancedMesh(new SphereGeometry(1, 10, 8), new MeshBasicMaterial({ transparent: true, opacity: 0.92, fog: false, toneMapped: false }), DOTS);
  private shown: Preview | null = null;

  constructor() {
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.count = 0;
  }

  update(p: Preview | null, index: number): void {
    this.mesh.visible = !!p;
    if (!p || p === this.shown) return;
    this.shown = p;
    // İlk üç atışta yolun tamamı, son atışta yarısı görünür
    const show = 1 - 0.5 * Math.max(0, (index - 2) / (SHOTS_PER_GAME - 3));
    const tone = p.end === 'wall' ? BAD : p.end === 'miss' ? OUT : OK;
    const z0 = p.path[0]!.z;
    const m = new Matrix4();
    let n = 0;
    let left = 0.5;
    for (let i = 1; i < p.path.length && n < DOTS - 1; i++) {
      const a = p.path[i - 1]!;
      const b = p.path[i]!;
      const l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      const done = 1 - b.z / z0;
      if (p.end !== 'wall' && done > show) break;
      left -= l;
      if (left > 0) continue;
      left += GAP + done * 0.35;
      // Uzaktaki noktalar ekranda kaybolmasın diye hafifçe büyür
      const s = 0.042 + 0.05 * done;
      this.mesh.setMatrixAt(n, m.makeScale(s, s, s).setPosition(b.x, b.y, b.z));
      this.mesh.setColorAt(n++, tone);
    }
    const last = p.path[p.path.length - 1]!;
    if (p.end === 'wall' || show === 1) {
      this.mesh.setMatrixAt(n, m.makeScale(0.15, 0.15, 0.15).setPosition(last.x, last.y, last.z));
      this.mesh.setColorAt(n++, p.end === 'goal' ? AIM : tone);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
