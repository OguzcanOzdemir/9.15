import { Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderTarget } from 'three';
import { BALLS, type BallSkin } from '../core/progress';
import { trickle } from '../core/trickle';
import { makeBallMesh } from './ball';
import type { Stage } from './stage';

/** Resmin kenarı, piksel */
const SIZE = 144;

/** Listedeki top resimleri: sahnedeki topun küçük bir eşi ayrı bir tampona, kare kare çizilir. Resim hazır olana kadar boş durur. */
export function portraits(stage: Stage): (id: string) => HTMLCanvasElement {
  const made = new Map<string, HTMLCanvasElement>();
  const r = stage.renderer;
  const start = async () => {
    const s = new Scene();
    s.background = new Color(0x1a2545);
    s.environment = stage.scene.environment;
    const sun = new DirectionalLight(0xffffff, 2.4);
    sun.position.set(-1.5, 2.6, 3);
    s.add(sun, new HemisphereLight(0xcfe0ff, 0x26406a, 1.2));
    const ball = makeBallMesh(256);
    ball.mesh.rotation.set(0.35, 0.5, 0.1);
    s.add(ball.mesh);
    const cam = new PerspectiveCamera(14, 1, 0.1, 5);
    cam.position.z = 0.93;
    const film = new WebGLRenderTarget(SIZE, SIZE, { samples: 4, colorSpace: SRGBColorSpace });
    /** İş bitince sahnenin tamponuna dönülür */
    const on = <T>(f: () => T): T => {
      const was = r.getRenderTarget();
      r.setRenderTarget(film);
      try {
        return f();
      } finally {
        r.setRenderTarget(was);
      }
    };
    const shoot = async (b: BallSkin, to: HTMLCanvasElement) => {
      const px = new Uint8Array(SIZE * SIZE * 4);
      await on(() => {
        ball.dress(b);
        r.render(s, cam);
        return r.readRenderTargetPixelsAsync(film, 0, 0, SIZE, SIZE, px);
      });
      const g = to.getContext('2d')!;
      const img = g.createImageData(SIZE, SIZE);
      // Ekran kartında satırlar alttan başlar
      for (let y = 0; y < SIZE; y++) img.data.set(px.subarray((SIZE - 1 - y) * SIZE * 4, (SIZE - y) * SIZE * 4), y * SIZE * 4);
      g.putImageData(img, 0, 0);
    };
    await on(() => r.compileAsync(s, cam)).catch(() => {});
    for (const b of BALLS) trickle(() => void shoot(b, made.get(b.id)!).catch(console.error));
  };
  return (id) => {
    if (!made.size) {
      for (const b of BALLS) {
        const c = document.createElement('canvas');
        c.width = c.height = SIZE;
        made.set(b.id, c);
      }
      trickle(() => void start().catch(console.error));
    }
    return made.get(id)!;
  };
}
