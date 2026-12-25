import {
  BackSide, BoxGeometry, Color, DirectionalLight, Fog, HalfFloatType, HemisphereLight, Mesh, MeshBasicMaterial, NeutralToneMapping, PCFShadowMap,
  PerspectiveCamera, PMREMGenerator, Scene, SphereGeometry, ShaderMaterial, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { Quality } from './quality';

/** Güneşin yönü: vuranın sol arkasından, kaleyi ve kale arkasını önden aydınlatır. */
const SUN = new Vector3(-30, 42, 38);

/** Çizici, ışıklar ve cihaz hızına uyum */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(40, 1, 0.1, 400);
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private readonly sun: DirectionalLight;
  private dpr: number;
  private slow = 0;
  private fast = 0;
  private avg = 16;

  constructor(canvas: HTMLCanvasElement, readonly q: Quality) {
    this.renderer = new WebGLRenderer({ canvas, antialias: q.msaa && !q.bloom, powerPreference: 'high-performance' });
    const r = this.renderer;
    r.toneMapping = NeutralToneMapping;
    r.toneMappingExposure = 1;
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFShadowMap;
    this.dpr = Math.min(devicePixelRatio || 1, q.maxDpr);

    // Güneşli bir ikindi: ılık güneş, mavi gökyüzünden dolgu ışığı
    this.scene.background = new Color(0x9fd0ee);
    this.scene.fog = new Fog(0xcfe6f2, 90, 420);
    this.scene.add(sky());
    this.scene.environment = this.environment();
    this.scene.environmentIntensity = 0.8;
    this.scene.add(new HemisphereLight(0xcfe8ff, 0x7fa35a, 1.35));
    this.sun = new DirectionalLight(0xfff1d6, 3.3);
    this.sun.position.copy(SUN);
    this.scene.add(this.sun, this.sun.target);
    if (q.shadowLights > 0) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(q.shadow, q.shadow);
      this.sun.shadow.bias = -0.0004;
      this.sun.shadow.normalBias = 0.02;
      this.sun.shadow.radius = 2.2;
    }
    if (q.bloom) {
      const target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(r, target);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new Vector2(4, 4), 0.12, 0.5, 1.0);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    }
    this.resize();
  }

  /** Gölge haritasını topla kale arasındaki bölgeye odaklar. */
  focus(ball: { x: number; z: number }): void {
    const c = new Vector3(ball.x * 0.5, 0, ball.z * 0.5);
    const half = Math.hypot(ball.x, ball.z) / 2 + 4.5;
    const l = this.sun;
    l.target.position.copy(c);
    l.position.copy(c).addScaledVector(SUN, 60 / SUN.length());
    const s = l.shadow.camera;
    s.left = s.bottom = -half;
    s.right = s.top = half;
    s.near = 20;
    s.far = 100;
    s.updateProjectionMatrix();
  }

  private environment() {
    const gen = new PMREMGenerator(this.renderer);
    const s = new Scene();
    const box = (w: number, h: number, d: number, p: [number, number, number], c: Color) => {
      const m = new Mesh(new BoxGeometry(w, h, d), new MeshBasicMaterial({ color: c }));
      m.position.set(...p);
      s.add(m);
    };
    s.add(new Mesh(new SphereGeometry(60, 16, 12), new MeshBasicMaterial({ color: new Color(0.42, 0.68, 1), side: BackSide })));
    box(120, 0.5, 120, [0, -3, 0], new Color(0.12, 0.26, 0.07));
    box(10, 10, 1, [-24, 34, 30], new Color(30, 27, 21));
    for (const x of [-1, 1]) box(1, 9, 70, [x * 34, 2, 0], new Color(0.62, 0.72, 0.74));
    for (const z of [-1, 1]) box(70, 9, 1, [0, 2, z * 34], new Color(0.62, 0.72, 0.74));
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
    } else if (this.slow > 90 && this.sun.castShadow) {
      // Çözünürlük yetmedi: gölgeyi kapat
      this.sun.castShadow = false;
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
      float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
        return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++){ s += a * n2(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
      void main(){ vec3 d = normalize(vP); float h = max(d.y, 0.);
        vec3 c = mix(vec3(.50,.76,.95), vec3(.06,.27,.72), pow(smoothstep(0., .75, h), .62));
        // Öbek öbek yaz bulutları
        vec2 q = d.xz / (h + .16) * 1.5;
        float f = fbm(q + 3.7);
        float k = smoothstep(.55, .72, f) * smoothstep(.02, .14, h);
        float lit = smoothstep(-.06, .10, f - fbm(q + 3.7 + vec2(.10, -.12)));
        c = mix(c, mix(vec3(.74,.82,.90), vec3(1.), lit), k * .93);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const s = new Mesh(new SphereGeometry(300, 24, 12), m);
  s.renderOrder = -10;
  return s;
}
