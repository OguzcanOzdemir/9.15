import { Color, DoubleSide, Group, MeshDepthMaterial, MeshStandardMaterial, Skeleton, Sphere, Vector2, Vector3, type Bone, type Frustum, type Material, type Mesh, type Object3D, type SkinnedMesh, type Texture } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Hair, SkinTone } from '../core/locker';
import type { Assets } from '../scene/assets';
import { share, watchLevel, type Level } from '../scene/lod';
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

/**
 * Ten ve formanın gölgede kullandığı malzemeler. Kütüphanenin ortak malzemesi kemikli, kemiksiz ve gülümseyen parçalar
 * arasında her geçişte yeniden hazırlanır, yeni bir sıralama da maçın ortasında derleme başlatır.
 */
const DUSK = { plain: new MeshDepthMaterial(), smiling: new MeshDepthMaterial() };

/** Ekranda bu boydan (yarım ekran yüksekliğine oranı) küçük görünen oyuncu sade modelle, daha küçüğü en sadesiyle çizilir */
const SMALL = 0.62;
const TINY = 0.13;
/** Bundan küçük yüzde kaş ve göz seçilmez */
const FACE = 0.16;
const ball = new Sphere();
const up = new Vector3(0, 1, 0);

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
  private readonly bones: Skeleton;
  /** Seçilmiş saç; modelin kendi saçının yerine geçer */
  private wig: SkinnedMesh | null = null;
  private own: Material[] = [];
  private face: SkinnedMesh | null = null;
  private readonly lod: { level: Level; shadow: Level } = { level: 0, shadow: 2 };
  private readonly traits: Object3D[] = [];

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
      if (m.receiveShadow) m.customDepthMaterial = m.morphTargetInfluences?.length ? DUSK.smiling : DUSK.plain;
      if (m.name === 'eyes' || m.name === 'brows') this.traits.push(m);
      watchLevel(m, this.lod);
    });
    this.bones = (model.getObjectByName('skin') as SkinnedMesh).skeleton;
    model.traverse((o) => (o as SkinnedMesh).isSkinnedMesh && share(o as SkinnedMesh, this.bones));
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

  /** Formayı değiştirir, çıkanı silmez */
  swap(t: Texture): void {
    this.shirt.map = t;
  }

  get kit(): Texture {
    return this.shirt.map!;
  }

  /** Yalnızca bu oyuncuya ait olanları siler; model ve ortak malzemeler durur. */
  dispose(): void {
    this.shirt.map?.dispose();
    this.shirt.dispose();
    this.bones.dispose();
    for (const m of this.own) m.dispose();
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
    share(wig, this.bones);
    base.parent!.add(wig);
  }

  /** Gülümseme, 0..1; yalnızca golcünün modelinde var */
  smile(k: number): void {
    const m = (this.face ??= this.model.getObjectByName('skin') as SkinnedMesh).morphTargetInfluences;
    if (m?.length) m[0] = k;
  }

  /** Kadrajda değilse çizilmez, uzaktaysa sade modelle çizilir. zoom: yarım görüş açısının tanjantı */
  detail(view: Frustum, eye: Vector3, zoom: number): void {
    // Dev sevincinde oyuncu büyür
    const big = this.group.scale.x;
    const p = ball.center.copy(this.rig.root).multiplyScalar(big).applyAxisAngle(up, this.group.rotation.y).add(this.group.position);
    // Yarıçap, yana yatan gölgeyi ve uzanan kolları da kapsar
    ball.radius = 3.2 * big;
    this.model.visible = view.intersectsSphere(ball);
    const size = (0.9 * big) / (Math.max(0.1, p.distanceTo(eye) - 0.5) * zoom);
    this.lod.level = size > SMALL ? 0 : size > TINY ? 1 : 2;
    this.lod.shadow = size > 1.6 ? 1 : 2;
    for (const t of this.traits) t.visible = size > FACE;
  }

  place(x: number, z: number, yaw: number): void {
    this.group.position.set(x, 0, z);
    this.group.rotation.y = yaw;
  }
}
