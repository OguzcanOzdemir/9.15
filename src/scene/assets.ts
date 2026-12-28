import { LinearSRGBColorSpace, RepeatWrapping, SRGBColorSpace, type Group, type Material, type Texture, type WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { foldNormals } from '../actors/kit';
import { Clips } from '../actors/rig';
import { slim } from './lod';

const BASE = `${import.meta.env.BASE_URL}assets/`;
const MODELS = ['player-a', 'player-b', 'player-c', 'keeper'];
const COLOR = ['skin-light1', 'skin-light2', 'skin-dark', 'eye', 'hair-short01', 'hair-short02', 'hair-short04', 'brow-001', 'brow-006', 'grass'];
const LINEAR = ['grass-normal'];
/** Yalnızca saçını değiştiren oyuncuya gerekenler */
const WIGS = ['hair-short03', 'hair-afro01', 'hair-bob02', 'hair-ponytail01'];

/** Dışarıdan yüklenen her şey; lisanslar public/assets/LICENSES.md dosyasında. */
export class Assets {
  readonly materials = new Map<string, Material>();
  readonly folds = foldNormals();
  kitAo!: ImageBitmap;
  clips!: Clips;
  private readonly models = new Map<string, Group>();
  private readonly textures = new Map<string, Texture>();
  private wigs: Promise<void> | null = null;

  model(n: string): Group {
    return this.models.get(n)!;
  }

  texture(n: string): Texture {
    return this.textures.get(n)!;
  }

  /** Seçilebilen saçlar açılışı bekletmesin diye gerekince yüklenir. */
  loadWigs(renderer: WebGLRenderer): Promise<void> {
    return (this.wigs ??= (async () => {
      const ktx = new KTX2Loader().setTranscoderPath(`${import.meta.env.BASE_URL}basis/`).detectSupport(renderer);
      try {
        const [g, ...t] = await Promise.all([new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${BASE}hair.glb`), ...WIGS.map((n) => ktx.loadAsync(`${BASE}${n}.ktx2`))] as const);
        t.forEach((x, i) => {
          x.colorSpace = SRGBColorSpace;
          x.anisotropy = 4;
          this.textures.set(WIGS[i]!, x);
        });
        this.models.set('hair', g.scene);
      } catch (e) {
        this.wigs = null;
        throw e;
      } finally {
        ktx.dispose();
      }
    })());
  }

  async load(renderer: WebGLRenderer, progress: (p: number) => void): Promise<void> {
    const ktx = new KTX2Loader().setTranscoderPath(`${import.meta.env.BASE_URL}basis/`).detectSupport(renderer);
    // Çözücü ilk doku indikten sonra istenir; öne alınınca dokular inerken açılır
    void ktx.init().catch(() => {});
    const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const get = async (f: string) => {
      const r = await fetch(BASE + f);
      if (!r.ok) throw new Error(`${f}: ${r.status}`);
      return r;
    };
    const jobs: Promise<unknown>[] = [
      ...MODELS.map(async (n) => this.models.set(n, (await gltf.loadAsync(`${BASE}${n}.glb`)).scene)),
      ...[...COLOR, ...LINEAR].map(async (n) => {
        const t = await ktx.loadAsync(`${BASE}${n}.ktx2`);
        t.colorSpace = LINEAR.includes(n) ? LinearSRGBColorSpace : SRGBColorSpace;
        t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        if (n.startsWith('grass')) t.wrapS = t.wrapT = RepeatWrapping;
        this.textures.set(n, t);
      }),
      get('clips.bin').then(async (r) => (this.clips = new Clips(await r.arrayBuffer()))),
      get('kit-ao.webp').then(async (r) => (this.kitAo = await createImageBitmap(await r.blob()))),
    ];
    let done = 0;
    await Promise.all(jobs.map((j) => j.then(() => progress(++done / jobs.length))));
    ktx.dispose();
    // Sadeleştirme olmazsa oyun tam modellerle sürer
    await slim(this.models.values()).catch(console.error);
  }
}
