import { Color, DoubleSide, Group, MeshStandardMaterial, Skeleton, Vector2, type Bone, type Material, type Mesh, type Object3D, type SkinnedMesh, type Texture } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Hair, SkinTone } from '../core/locker';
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

/** Dokunun yalnızca parlaklığını alır, rengi oyuncunun seçtiği renkten gelir. */
function dyed(map: Texture, color: string, gain: number, o: object): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ map, color: new Color(color), ...o });
  m.onBeforeCompile = (s) => {
    s.uniforms.gain = { value: gain };
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float gain;')
      .replace('#include <map_fragment>', 'vec4 dye = texture2D( map, vMapUv );\ndiffuseColor *= vec4( vec3( 0.25 + 3.4 * min( 1.0, gain * dot( dye.rgb, vec3( 0.21, 0.72, 0.07 ) ) ) ), dye.a );');
  };
  m.customProgramCacheKey = () => 'boya';
  return m;
}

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
  private readonly model: Object3D;
  /** Seçilmiş saç; modelin kendi saçının yerine geçer */
  private wig: SkinnedMesh | null = null;
  private own: Material[] = [];
  private face: SkinnedMesh | null = null;

  /** size: forma dokusunun kenarı; uzaktan görünenlere küçüğü yeter */
  constructor(private readonly assets: Assets, look: Look, kit: Kit, private readonly size = 1024) {
    const L = LOOKS[look];
    const model: Object3D = (this.model = clone(assets.model(L.model)));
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

  /** Oyuncunun seçtiği ten, saç ve saç rengi. Saç modeli yüklenmemişse kendi saçı kalır. */
  style(tone: SkinTone, hair: Hair, color: string): void {
    const part = (n: string) => this.model.getObjectByName(n) as SkinnedMesh | undefined;
    for (const m of this.own) m.dispose();
    this.own = [];
    this.wig?.removeFromParent();
    this.wig = null;
    const keep = <T extends Material>(m: T): T => (this.own.push(m), m);
    const tex = (n: string) => this.assets.texture(n);
    part('skin')!.material = keep(new MeshStandardMaterial({ map: tex(tone.map), color: new Color(...tone.mul), roughness: 0.58, envMapIntensity: 0.7 }));
    part('brows')!.material = keep(new MeshStandardMaterial({ map: tex('brow-006'), color: new Color(color).multiplyScalar(0.7), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: 0.9 }));
    const base = part('hair')!;
    base.visible = false;
    if (!hair.model) return;
    const map = tex(`hair-${hair.model}`);
    const from = this.assets.model('hair')?.getObjectByName(hair.model) as SkinnedMesh | undefined;
    const mat = map && keep(dyed(map, color, hair.gain, { alphaTest: 0.45, side: DoubleSide, roughness: 0.62 }));
    if (!from || !map) {
      base.visible = true;
      if (hair.model === 'short02') base.material = mat;
      return;
    }
    const wig = (this.wig = from.clone());
    wig.material = mat;
    wig.frustumCulled = false;
    wig.castShadow = true;
    wig.bind(new Skeleton(from.skeleton.bones.map((b) => this.model.getObjectByName(b.name) as Bone), from.skeleton.boneInverses), from.bindMatrix);
    base.parent!.add(wig);
  }

  /** Gülümseme, 0..1; yalnızca golcünün modelinde var */
  smile(k: number): void {
    const m = (this.face ??= this.model.getObjectByName('skin') as SkinnedMesh).morphTargetInfluences;
    if (m?.length) m[0] = k;
  }

  place(x: number, z: number, yaw: number): void {
    this.group.position.set(x, 0, z);
    this.group.rotation.y = yaw;
  }
}
