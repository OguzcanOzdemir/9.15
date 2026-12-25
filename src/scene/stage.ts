import {
  ACESFilmicToneMapping, BackSide, BoxGeometry, Color, DirectionalLight, Fog, HalfFloatType, HemisphereLight, Mesh, MeshBasicMaterial, PCFShadowMap,
  PerspectiveCamera, PMREMGenerator, Scene, SphereGeometry, ShaderMaterial, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { Quality } from './quality';
import { TOWERS } from './stadium';

/** Çizici, ışıklar ve cihaz hızına uyum */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(40, 1, 0.1, 400);
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private readonly keys: DirectionalLight[] = [];
  private dpr: number;
  private slow = 0;
  private fast = 0;
  private avg = 16;

  constructor(canvas: HTMLCanvasElement, readonly q: Quality) {
    this.renderer = new WebGLRenderer({ canvas, antialias: q.msaa && !q.bloom, powerPreference: 'high-performance' });
    const r = this.renderer;
    r.toneMapping = ACESFilmicToneMapping;
    r.toneMappingExposure = 1.02;
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFShadowMap;
    this.dpr = Math.min(devicePixelRatio || 1, q.maxDpr);

    this.scene.background = new Color(0x070c16);
    this.scene.fog = new Fog(0x0b1322, 55, 190);
    this.scene.add(sky());
    this.scene.environment = this.environment();
    this.scene.environmentIntensity = 0.42;
    this.scene.add(new HemisphereLight(0xbfd2ee, 0x24401f, 0.4));
    TOWERS.forEach((t, i) => {
      const l = new DirectionalLight(i % 2 ? 0xfff4e2 : 0xeaf2ff, [1.9, 0.55, 3.1, 0.7][i]);
      l.position.copy(t);
      l.target.position.set(0, 0, 10);
      this.scene.add(l, l.target);
      // Kameraya göre arkadan gelen ışıklar gölgeyi kaleye doğru uzatır
      if ((i === 2 && q.shadowLights > 0) || (i === 0 && q.shadowLights > 1)) {
        l.castShadow = true;
        l.shadow.mapSize.set(q.shadow, q.shadow);
        l.shadow.bias = -0.0004;
        l.shadow.normalBias = 0.02;
        l.shadow.radius = 2.2;
        this.keys.push(l);
      }
    });
    if (q.bloom) {
      const target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(r, target);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new Vector2(4, 4), 0.28, 0.55, 1.0);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    }
    this.resize();
  }

  /** Gölge haritasını topla kale arasındaki bölgeye odaklar. */
  focus(ball: { x: number; z: number }): void {
    const c = new Vector3(ball.x * 0.5, 0, ball.z * 0.5);
    const half = Math.hypot(ball.x, ball.z) / 2 + 4.5;
    for (const l of this.keys) {
      const dir = l.position.clone().sub(l.target.position).normalize();
      l.target.position.copy(c);
      l.position.copy(c).addScaledVector(dir, 60);
      const s = l.shadow.camera;
      s.left = s.bottom = -half;
      s.right = s.top = half;
      s.near = 20;
      s.far = 100;
      s.updateProjectionMatrix();
    }
  }

  private environment() {
    const gen = new PMREMGenerator(this.renderer);
    const s = new Scene();
    const box = (w: number, h: number, d: number, p: [number, number, number], c: Color) => {
      const m = new Mesh(new BoxGeometry(w, h, d), new MeshBasicMaterial({ color: c }));
      m.position.set(...p);
      s.add(m);
    };
    s.add(new Mesh(new SphereGeometry(60, 16, 12), new MeshBasicMaterial({ color: new Color(0.03, 0.05, 0.1), side: BackSide })));
    box(80, 0.5, 80, [0, -3, 0], new Color(0.05, 0.13, 0.04));
    for (const x of [-1, 1]) for (const z of [-1, 1]) box(9, 5, 1, [x * 24, 19, z * 26], new Color(38, 40, 44));
    for (const x of [-1, 1]) box(1, 9, 70, [x * 34, 3, 0], new Color(0.1, 0.13, 0.17));
    for (const z of [-1, 1]) box(70, 9, 1, [0, 3, z * 34], new Color(0.1, 0.13, 0.17));
    const t = gen.fromScene(s, 0.02).texture;
    gen.dispose();
    return t;
  }

  resize(): void {
    const w = innerWidth;
    const h = innerHeight;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(this.dpr);
    this.composer?.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Kare süresini izler; takılırsa çözünürlüğü düşürür, rahatsa geri açar. */
  adapt(ms: number): void {
    if (ms > 250) return; // sekme değişimi
    this.avg += (ms - this.avg) * 0.05;
    const max = Math.min(devicePixelRatio || 1, this.q.maxDpr);
    if (this.avg > 21) this.slow++;
    else this.slow = 0;
    if (this.avg < 17.4) this.fast++;
    else this.fast = 0;
    if (this.slow > 45 && this.dpr > 0.7) {
      this.dpr = Math.max(0.7, this.dpr * 0.85);
      this.slow = 0;
      this.fast = -900;
      this.resize();
    } else if (this.slow > 90 && this.keys.length) {
      // Çözünürlük yetmedi: gölgeleri kapat
      for (const l of this.keys) l.castShadow = false;
      this.keys.length = 0;
      this.slow = 0;
    } else if (this.fast > 600 && this.dpr < max) {
      this.dpr = Math.min(max, this.dpr * 1.12);
      this.fast = 0;
      this.resize();
    }
  }

  render(): void {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}

function sky(): Mesh {
  const m = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */ `varying vec3 vP;
      void main(){ float h = normalize(vP).y;
        vec3 c = mix(vec3(.030,.048,.085), vec3(.006,.010,.024), smoothstep(0., .55, h));
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const s = new Mesh(new SphereGeometry(300, 24, 12), m);
  s.renderOrder = -10;
  return s;
}
