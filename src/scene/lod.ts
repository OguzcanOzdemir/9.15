import { BufferAttribute, Matrix4, type BufferGeometry, type Mesh, type Object3D, type Skeleton, type SkinnedMesh } from 'three';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';

/** Üçgen aralıkları: tam, uzaktan bakılan ve gölge ile en uzak için en sade */
type Ranges = [number, number][];
export type Level = 0 | 1 | 2;

/** Sade halin tama oranı ve en çok sapması, m */
const LESS: { keep: number; error: number }[] = [{ keep: 0.3, error: 0.004 }, { keep: 0.1, error: 0.011 }];
/** Saç, kaş ve göz gibi ince parçalar sadeleşince delinir */
const SLIM = ['skin', 'kit'];

/** Oyuncu modellerinin sade hallerini aynı köşelerle, ek üçgen listesi olarak hazırlar. */
export async function slim(models: Iterable<Object3D>): Promise<void> {
  await MeshoptSimplifier.ready;
  for (const model of models)
    model.traverse((o) => {
      const g = (o as Mesh).geometry as BufferGeometry | undefined;
      if (!g?.index || !SLIM.includes(o.name) || g.userData.lod) return;
      const { position: p, normal: n, uv } = g.attributes as { position: BufferAttribute; normal: BufferAttribute; uv: BufferAttribute };
      const at = new Float32Array(p.count * 3);
      const extra = new Float32Array(p.count * 5);
      for (let i = 0; i < p.count; i++) {
        at.set([p.getX(i), p.getY(i), p.getZ(i)], i * 3);
        extra.set([n.getX(i), n.getY(i), n.getZ(i), uv.getX(i), uv.getY(i)], i * 5);
      }
      const full = Uint32Array.from(g.index.array);
      const lists: Uint32Array[] = [full];
      for (const { keep, error } of LESS) {
        const goal = Math.floor((full.length * keep) / 3) * 3;
        // Sapma modelin en uzun kenarına oranlanır (oyuncu 1,8 m)
        lists.push(MeshoptSimplifier.simplifyWithAttributes(full, at, 3, extra, 5, [0.3, 0.3, 0.3, 0.5, 0.5], null, goal, error / 1.8, ['LockBorder'])[0]);
      }
      const all = new (p.count < 65536 ? Uint16Array : Uint32Array)(lists.reduce((s, l) => s + l.length, 0));
      const ranges: Ranges = [];
      let from = 0;
      for (const l of lists) {
        all.set(l, from);
        ranges.push([from, l.length]);
        from += l.length;
      }
      g.setIndex(new BufferAttribute(all, 1));
      g.userData.lod = ranges;
      g.setDrawRange(...ranges[0]!);
    });
}

/** Parçanın o anki sadeliği. Geometri oyuncular arasında ortaktır, aralık çizimden hemen önce seçilip geri alınır. */
export function watchLevel(m: Mesh, now: { level: Level; shadow: Level }): void {
  const lod = m.geometry.userData.lod as Ranges | undefined;
  if (!lod) return;
  const g = m.geometry;
  const back = () => g.setDrawRange(...lod[0]!);
  m.onBeforeRender = () => g.setDrawRange(...lod[now.level]!);
  m.onBeforeShadow = () => g.setDrawRange(...lod[now.shadow]!);
  m.onAfterRender = m.onAfterShadow = back;
}

/**
 * Oyuncunun teni, forması ve saçı aynı kemiklerle oynar ama her biri kendi iskeletiyle gelir. Tek iskelete bağlanınca
 * ekran kartına kare başına bir kez yüklenir. Parçaların köşe sıkıştırması ters matrislerine işlenmiştir; aradaki fark
 * bağlama matrisine geçer, görüntü değişmez.
 */
export function share(m: SkinnedMesh, one: Skeleton): void {
  const { bones, boneInverses } = m.skeleton;
  if (m.skeleton === one || bones.length !== one.bones.length || bones.some((b, i) => b !== one.bones[i])) return;
  const gaps = boneInverses.map((x, i) => one.boneInverses[i]!.clone().invert().multiply(x).elements);
  // Dinlenme duruşu başka olan parça kendi iskeletinde kalır
  if (gaps.some((g) => g.some((v, k) => Math.abs(v - gaps[0]![k]!) > 1e-4))) return;
  m.skeleton.dispose();
  m.bind(one, new Matrix4().fromArray(gaps[0]!).multiply(m.bindMatrix));
}
