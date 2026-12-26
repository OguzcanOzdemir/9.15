import { DoubleSide, Group, MeshStandardMaterial, Vector2, type Material, type Mesh, type Object3D, type Texture } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Assets } from '../scene/assets';
import { paintKit, type Kit } from './kit';
import { Rig, type Clips } from './rig';

export type Look = 'a' | 'b' | 'c' | 'keeper';

const LOOKS: Record<Look, { model: string; skin: string; hair?: string; brow: string }> = {
  a: { model: 'player-a', skin: 'skin-light1', hair: 'hair-short04', brow: 'brow-006' },
  b: { model: 'player-b', skin: 'skin-dark', brow: 'brow-001' },
  c: { model: 'player-c', skin: 'skin-light2', hair: 'hair-short02', brow: 'brow-006' },
  keeper: { model: 'keeper', skin: 'skin-light1', hair: 'hair-short01', brow: 'brow-001' },
};

/** Ekrandaki bir oyuncu: model, malzemeler ve iskelet */
export class Character {
  readonly group = new Group();
  readonly rig: Rig;
  /** Karıştırma için ikinci duruş */
  readonly temp: Rig;
  /** Sevinç gibi iki aşamalı karışımlar için üçüncüsü */
  readonly spare: Rig;
  readonly clips: Clips;
  private readonly shirt: MeshStandardMaterial;

  /** size: forma dokusunun kenarı; uzaktan görünenlere küçüğü yeter */
  constructor(private readonly assets: Assets, look: Look, kit: Kit, private readonly size = 1024) {
    const L = LOOKS[look];
    const model: Object3D = clone(assets.model(L.model));
    const cache = assets.materials;
    const shared = (key: string, make: () => Material) => {
      let m = cache.get(key);
      if (!m) cache.set(key, (m = make()));
      return m;
    };
    const tex = (n: string): Texture => assets.texture(n);
    this.shirt = new MeshStandardMaterial({ map: this.sew(kit), normalMap: assets.folds, normalScale: new Vector2(0.4, 0.4), roughness: 0.82, side: DoubleSide, envMapIntensity: 0.7 });
    const materials: Record<string, Material> = {
      skin: shared(L.skin, () => new MeshStandardMaterial({ map: tex(L.skin), roughness: 0.58, envMapIntensity: 0.7 })),
      kit: this.shirt,
      eyes: shared('eye', () => new MeshStandardMaterial({ map: tex('eye'), roughness: 0.15 })),
      brows: shared(L.brow, () => new MeshStandardMaterial({ map: tex(L.brow), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: 0.9 })),
    };
    if (L.hair) materials.hair = shared(L.hair, () => new MeshStandardMaterial({ map: tex(L.hair!), alphaTest: 0.45, side: DoubleSide, roughness: 0.75 }));
    model.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      m.material = materials[m.name] ?? materials.skin!;
      m.frustumCulled = false;
      m.castShadow = m.name === 'skin' || m.name === 'kit' || m.name === 'hair';
      m.receiveShadow = m.name === 'skin' || m.name === 'kit';
    });
    this.group.add(model);
    this.rig = new Rig(model);
    this.temp = new Rig(model);
    this.spare = new Rig(model);
    this.clips = assets.clips;
  }

  /** Formanın dokusunu çizer ama giydirmez. */
  sew(kit: Kit): Texture {
    return paintKit(kit, this.assets.kitAo, this.size);
  }

  wear(t: Texture): void {
    if (this.shirt.map === t) return;
    this.shirt.map?.dispose();
    this.shirt.map = t;
  }

  place(x: number, z: number, yaw: number): void {
    this.group.position.set(x, 0, z);
    this.group.rotation.y = yaw;
  }
}
