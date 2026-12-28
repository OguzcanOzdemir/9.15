import { Color, CylinderGeometry, InstancedMesh, Matrix4, MeshDepthMaterial, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { clamp, lerp } from '../physics/vec';
import { rod } from './party';

const ROD = 9;
const LINE = 14;
const LONG = 1.45;
const UP = new Vector3(0, 1, 0);
const m = new Matrix4();
const q = new Quaternion();
const size = new Vector3();
const mid = new Vector3();
const dir = new Vector3();

/** Balık avının oltası: bükülen kamış, makara, misina ve şamandıra; tek çizimde */
export class Olta {
  readonly mesh = new InstancedMesh(new CylinderGeometry(1, 1, 1, 8), new MeshStandardMaterial({ roughness: 0.45, emissive: '#fff', emissiveIntensity: 0.12 }), ROD + LINE + 2);
  private readonly hand = new Vector3();
  private readonly path = Array.from({ length: ROD + 1 }, () => new Vector3());

  constructor() {
    const { mesh } = this;
    for (let i = 0; i < mesh.count; i++) mesh.setColorAt(i, new Color(i < ROD ? (i < 2 ? '#1b1b1f' : i % 3 === 2 ? '#ff4a1f' : '#ffe14a') : i < ROD + LINE ? '#f4f8ff' : i === mesh.count - 1 ? '#ff3b22' : '#30343c'));
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.customDepthMaterial = new MeshDepthMaterial();
    mesh.visible = false;
  }

  /** i. çubuğu a ile b arasına koyar; r: kalınlığı */
  private bar(i: number, a: Vector3, b: Vector3, r: number): void {
    dir.subVectors(b, a);
    const long = dir.length() || 1e-5;
    q.setFromUnitVectors(UP, dir.divideScalar(long));
    this.mesh.setMatrixAt(i, m.compose(mid.addVectors(a, b).multiplyScalar(0.5), q, size.set(r, long, r)));
  }

  /** s: golden beri geçen süre; yaw: golcünün koşu yönü; hand: sağ eli; mouth: balığın ağzı. s null ise olta yoktur */
  update(s: number | null, yaw: number, hand: Vector3, mouth: Vector3): void {
    const now = s === null ? null : rod(s);
    this.mesh.visible = !!now;
    if (!now) return;
    const { path } = this;
    // Elinden bırakınca çime düşer
    if (!now.drop) this.hand.copy(hand);
    const flat = new Vector3(Math.sin(yaw + now.yaw), 0, Math.cos(yaw + now.yaw));
    const base = this.hand.clone();
    base.y = lerp(base.y, 0.03, now.drop * now.drop);
    let rise = now.rise;
    path[0]!.copy(base).addScaledVector(flat, -0.18 * Math.cos(rise)).add(size.set(0, -0.18 * Math.sin(rise), 0));
    if (path[0]!.y < 0.02) path[0]!.y = 0.02;
    for (let i = 1; i <= ROD; i++) {
      // Kamış uca doğru daha çok bükülür
      rise -= (now.bend * 2.4 * i) / ((ROD * (ROD + 1)) / 2);
      path[i]!.copy(path[i - 1]!).addScaledVector(flat, (LONG / ROD) * Math.cos(rise));
      path[i]!.y += (LONG / ROD) * Math.sin(rise);
      this.bar(i - 1, path[i - 1]!, path[i]!, lerp(0.026, 0.01, i / ROD));
    }
    const tip = path[ROD]!;
    // Misina önce kısa sarkar, atılınca balığın önündeki çime uçar, sonra ağzına takılır
    const end = tip.clone().add(size.set(0, -0.3, 0));
    const water = mouth.clone().addScaledVector(flat, -0.35).setY(0.05);
    const fly = now.out;
    end.lerp(water, fly);
    end.y += 0.9 * fly * (1 - fly) * 2;
    end.lerp(mouth, now.bite * (1 - now.drop));
    if (now.drop) end.lerp(water, now.drop);
    const slack = 0.16 * fly * (1 - clamp(now.bend * 5, 0, 1)) * (1 - now.drop);
    const at = (k: number, out: Vector3) => {
      out.lerpVectors(tip, end, k);
      out.y = Math.max(0.012, out.y - 4 * slack * k * (1 - k));
      return out;
    };
    const [a, b] = [new Vector3(), new Vector3()];
    for (let i = 0; i < LINE; i++) this.bar(ROD + i, at(i / LINE, a), at((i + 1) / LINE, b), 0.0075);
    // Makara elin önünde, kamışın altında; şamandıra misinanın ucunda
    const across = new Vector3(flat.z, 0, -flat.x);
    a.lerpVectors(path[1]!, path[2]!, 0.6).y -= 0.05 * (1 - now.drop);
    this.bar(ROD + LINE, b.copy(a).addScaledVector(across, 0.03), a.addScaledVector(across, -0.03), 0.042);
    const float = at(now.bite > 0 ? 0.86 : 1, new Vector3());
    this.bar(ROD + LINE + 1, a.copy(float).add(size.set(0, 0.035, 0)), b.copy(float).add(size.set(0, -0.035, 0)), 0.034);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
