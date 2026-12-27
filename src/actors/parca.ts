import {
  AdditiveBlending, BoxGeometry, CanvasTexture, Color, DoubleSide, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Vector3, type BufferGeometry, type Group, type Material, type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const TAU = Math.PI * 2;
/** Oyuncunun bir kemiğinin dünyadaki yeri; off: kemiğin kendi eksenlerinde kayma */
export type Bone = (name: string, off?: Vector3) => Vector3;
export interface Actors {
  star: Bone;
  mate: Bone | null;
  /** Arkadaşları, diziliş sırasıyla; guest: sahneye katılan kaleci ya da yan hakem */
  mates: Bone[];
  guest: Bone | null;
  /** Golcünün forması ve kramponunun rengi */
  shirt: string;
  boot: string;
  eye: Vector3;
}
/** d: sahnenin saniyesi (START'tan sonra) */
export type Prop = { root: Group; update: (d: number, clock: number, who: Actors) => void };

const paints = new Map<string, MeshStandardMaterial>();
export const paint = (color: string, rough = 0.6, metal = 0, glow = 0): MeshStandardMaterial => {
  const key = `${color}${rough}${metal}${glow}`;
  let m = paints.get(key);
  if (!m) paints.set(key, (m = new MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive: color, emissiveIntensity: glow })));
  return m;
};
export function add(to: Object3D, g: BufferGeometry, m: Material, x = 0, y = 0, z = 0, shadow = true): Mesh {
  const o = new Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = shadow;
  to.add(o);
  return o;
}
export const box = (to: Object3D, w: number, h: number, d: number, color: string, x: number, y: number, z: number, rough = 0.6): Mesh => add(to, new BoxGeometry(w, h, d), paint(color, rough), x, y, z);
/** İçinde hareket eden parça olmayan eşyayı renk başına tek parçaya indirir: telefonda çizim yükü düşer */
export function fuse<T extends Object3D>(root: T): T {
  root.updateMatrixWorld(true);
  const back = root.matrixWorld.clone().invert();
  const heaps = new Map<string, Mesh[]>();
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || o === root || ![...paints.values()].includes(m.material as MeshStandardMaterial)) return;
    const key = `${(m.material as Material).uuid}${m.castShadow}`;
    heaps.set(key, [...(heaps.get(key) ?? []), m]);
  });
  for (const heap of heaps.values()) {
    if (heap.length < 2) continue;
    const parts = heap.map((m) => (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(back.clone().multiply(m.matrixWorld)));
    add(root, mergeGeometries(parts), heap[0]!.material as Material, 0, 0, 0, heap[0]!.castShadow);
    for (const m of heap) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    for (const p of parts) p.dispose();
  }
  return root;
}
export const light = (color: string, opacity: number): MeshBasicMaterial => new MeshBasicMaterial({ color: new Color(color).multiplyScalar(1.6), transparent: true, opacity, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false });

const FONT = '"Sofia Sans Extra Condensed Variable", "Arial Narrow", sans-serif';
/** Üstüne çizilen yüzey; draw her çağrıldığında yeniden boyanır */
export function screen(w: number, h: number, px: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, glow = 0.55): Mesh<PlaneGeometry, MeshStandardMaterial> & { redraw: () => void } {
  const c = document.createElement('canvas');
  c.width = Math.round(w * px);
  c.height = Math.round(h * px);
  const g = c.getContext('2d')!;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  const o = new Mesh(new PlaneGeometry(w, h), new MeshStandardMaterial({ map, roughness: 0.7, emissive: '#fff', emissiveMap: map, emissiveIntensity: glow }));
  const redraw = () => {
    draw(g, c.width, c.height);
    map.needsUpdate = true;
  };
  redraw();
  return Object.assign(o, { redraw });
}
/** Yazıyı kutuya sığdırır */
export function write(g: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, max: number, color: string): void {
  g.font = `900 ${px}px ${FONT}`;
  const w = g.measureText(text).width;
  if (w > max) g.font = `900 ${(px * max) / w}px ${FONT}`;
  g.fillStyle = color;
  g.fillText(text, x, y);
}
export const faceEye = (o: Object3D, root: Object3D, eye: Vector3) => {
  const at = root.worldToLocal(eye.clone()).sub(o.position);
  o.rotation.y = Math.atan2(at.x, at.z);
};

/** Kenarı yumuşak, lekeli duman topu */
export function puff(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 9; i++) {
    const [x, y, r] = [32 + 13 * Math.cos(i * 2.4) * (i ? 1 : 0), 32 + 13 * Math.sin(i * 2.4) * (i ? 1 : 0), i ? 13 : 20];
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, 'rgba(255,255,255,.4)');
    f.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = f;
    g.fillRect(0, 0, 64, 64);
  }
  return new CanvasTexture(c);
}
