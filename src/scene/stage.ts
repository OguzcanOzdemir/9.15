import { BloomEffect, EffectComposer, EffectPass, RenderPass, SMAAEffect, ToneMappingEffect, ToneMappingMode } from 'postprocessing';
import {
  BackSide, BoxGeometry, Color, DirectionalLight, Fog, HalfFloatType, HemisphereLight, Mesh, MeshBasicMaterial, NoToneMapping, PCFShadowMap,
  PerspectiveCamera, PMREMGenerator, Scene, SphereGeometry, ShaderMaterial, Vector3, WebGLRenderer, type InstancedMesh, type Light, type Object3D,
} from 'three';
import { LensEffect } from './lens';
import { Pace } from './pace';
import type { Quality } from './quality';
import { litAt } from './show';

/** Projektör kuleleri; ilki ana ışıktır ve en koyu gölgeyi verir. */
const LAMPS = [
  { at: new Vector3(-34, 56, 34), power: 3.9, color: 0xfff4e2 },
  { at: new Vector3(42, 46, 22), power: 1.25, color: 0xdfeaff },
  { at: new Vector3(-16, 40, -42), power: 1.3, color: 0xcfe2ff },
];

/** Ana ve ikincil gölgenin koyuluğu */
const SHADE = [0.9, 0.75];
const AMBIENT = 0.32;
const MIRROR = 0.42;
/** Provada yalnızca bu katmandakiler çizilir */
const REHEARSAL = 7;

/** Çizici, ışıklar, görüntü işleme hattı ve cihaz hızına uyum */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(40, 1, 0.1, 400);
  readonly lens = new LensEffect();
  private readonly composer: EffectComposer;
  private readonly lights: DirectionalLight[] = [];
  private readonly ambient = new HemisphereLight(0x8fb0ff, 0x1c4a2a, AMBIENT);
  private readonly pace: Pace;
  private turn = 0;

  constructor(canvas: HTMLCanvasElement, readonly q: Quality) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, stencil: false, depth: false, powerPreference: 'high-performance' });
    const r = this.renderer;
    // Her gölgelendiricinin günlüğünü sormak açılışı bekletir; yayındaki oyunda işe yaramaz
    r.debug.checkShaderErrors = import.meta.env.DEV;
    // Ton eşleme işleme hattının sonunda yapılır; sahne HDR kalır
    r.toneMapping = NoToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFShadowMap;
    this.pace = new Pace(Math.min(devicePixelRatio || 1, q.maxDpr), q.shadowLights);

    this.scene.background = new Color(0x050a18);
    this.scene.fog = new Fog(0x0b1a33, 60, 300);
    this.scene.add(sky());
    this.scene.environment = this.environment();
    this.scene.environmentIntensity = MIRROR;
    this.ambient.layers.enable(REHEARSAL);
    this.scene.add(this.ambient);
    LAMPS.forEach((l, i) => {
      const d = new DirectionalLight(l.color, l.power);
      d.position.copy(l.at);
      d.layers.enable(REHEARSAL);
      this.scene.add(d, d.target);
      this.lights.push(d);
      if (i >= q.shadowLights) return;
      d.castShadow = true;
      d.shadow.mapSize.setScalar(i ? q.shadow / 2 : q.shadow);
      d.shadow.bias = -0.0004;
      d.shadow.normalBias = 0.02;
      d.shadow.radius = 2.4;
      d.shadow.intensity = SHADE[i ? 1 : 0]!;
      // İkincil gölgeler iki karede bir yenilenir
      if (i) d.shadow.autoUpdate = false;
    });

    this.composer = new EffectComposer(r, { frameBufferType: HalfFloatType, multisampling: q.samples });
    // İkinci tampona yalnızca tam ekran bir üçgen çizilir: ne kenarı vardır ne derinliği. Kütüphane onu da dört örnekli
    // ve derinlikli ayırır: telefonda 54 MB bellek, her karede de boşa kopyalama
    this.composer.outputBuffer.samples = 0;
    this.composer.outputBuffer.depthBuffer = false;
    this.composer.inputBuffer.resolveDepthBuffer = false;
    // Silinen tamponun eski içeriğini telefon bellekten geri okumaz
    r.autoClear = true;
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const bloom = new BloomEffect({ mipmapBlur: true, intensity: 1.05, luminanceThreshold: 0.9, luminanceSmoothing: 0.25, radius: 0.72, levels: q.name === 'low' ? 5 : 7 });
    const tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
    this.composer.addPass(new EffectPass(this.camera, this.lens));
    // Çok örnekli tamponu olmayan cihazda kenarları SMAA yumuşatır
    this.composer.addPass(new EffectPass(this.camera, ...(q.samples ? [bloom, tone] : [new SMAAEffect(), bloom, tone])));
    this.resize();
  }

  /** Açılışta sahayı projektörlerle birlikte aydınlatır; ortalama parlaklığı döndürür. */
  power(): number {
    const on = [30, 20, 0].map(litAt);
    this.lights.forEach((l, i) => (l.intensity = LAMPS[i]!.power * on[i]!));
    const mean = (on[0]! + on[1]! + on[2]!) / 3;
    this.ambient.intensity = AMBIENT * (0.18 + 0.82 * mean);
    this.scene.environmentIntensity = MIRROR * (0.05 + 0.95 * mean);
    return mean;
  }

  /** Soyunma odasında projektörlere sırtını dönmüş yüz de görünsün diye ortam ışığı artar. */
  fill(on: boolean): void {
    this.ambient.intensity = AMBIENT * (on ? 5 : 1);
    this.scene.environmentIntensity = MIRROR * (on ? 1.6 : 1);
  }

  /** Gölge haritalarını topla kale arasındaki bölgeye odaklar. */
  focus(ball: { x: number; z: number }): void {
    const c = new Vector3(ball.x * 0.5, 0, ball.z * 0.5);
    const half = Math.hypot(ball.x, ball.z) / 2 + 5;
    this.lights.forEach((l, i) => {
      l.target.position.copy(c);
      l.position.copy(c).addScaledVector(LAMPS[i]!.at, 60 / LAMPS[i]!.at.length());
      const s = l.shadow.camera;
      s.left = s.bottom = -half;
      s.right = s.top = half;
      s.near = 15;
      s.far = 105;
      s.updateProjectionMatrix();
    });
  }

  /** Yansımalar: karanlık gök, dört projektör ve ışıklı tribünler */
  private environment() {
    const gen = new PMREMGenerator(this.renderer);
    const s = new Scene();
    const box = (w: number, h: number, d: number, p: [number, number, number], c: Color) => {
      const m = new Mesh(new BoxGeometry(w, h, d), new MeshBasicMaterial({ color: c }));
      m.position.set(...p);
      m.lookAt(0, 0, 0);
      s.add(m);
    };
    s.add(new Mesh(new SphereGeometry(60, 16, 12), new MeshBasicMaterial({ color: new Color(0.035, 0.06, 0.15), side: BackSide })));
    box(120, 120, 0.5, [0, -4, 0.01], new Color(0.04, 0.16, 0.05));
    for (const x of [-1, 1]) for (const z of [-1, 1]) box(13, 7, 1, [x * 34, 26, z * 30], new Color(26, 27, 30));
    for (const x of [-1, 1]) box(80, 9, 1, [x * 38, 5, 0], new Color(0.34, 0.42, 0.62));
    for (const z of [-1, 1]) box(80, 9, 1, [0, 5, z * 38], new Color(0.34, 0.42, 0.62));
    const t = gen.fromScene(s, 0.015).texture;
    gen.dispose();
    return t;
  }

  /** Çözünürlük ve gölgeler kısıldı ama cihaz hâlâ yetişemiyor */
  get strained(): boolean {
    return this.pace.strained;
  }

  resize(): void {
    this.renderer.setPixelRatio(this.pace.dpr);
    this.composer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  /** Kare süresini izler; netliği ve gölgeleri cihazın hızına uydurur. */
  adapt(ms: number): void {
    const { dpr } = this.pace;
    if (!this.pace.frame(ms)) return;
    if (dpr !== this.pace.dpr) this.resize();
  }

  /**
   * Parçaları, bir sonraki karenin sileceği tampona bir kez çizer; gizli, boş ya da kadraj dışı olmaları fark etmez.
   * Gölgelerin gölgelendiricileri ancak çizerken derlenir, telefon ötekileri de ilk çizimde hazırlar: bu iş oyunun
   * ortasına kalırsa kare takılır.
   */
  private rehearse(what: Object3D): void {
    const undo: (() => void)[] = [];
    const lone = what !== this.scene && !what.parent;
    if (lone) this.scene.add(what);
    what.traverse((o) => {
      if ((o as Light).isLight) return;
      const m = o as InstancedMesh;
      const { visible, frustumCulled, count } = m;
      const { mask } = o.layers;
      undo.push(() => {
        o.visible = visible;
        o.frustumCulled = frustumCulled;
        o.layers.mask = mask;
        if (m.isInstancedMesh) m.count = count;
      });
      o.visible = true;
      o.frustumCulled = false;
      o.layers.enable(REHEARSAL);
      if (m.isInstancedMesh && !count) m.count = 1;
    });
    what.traverseAncestors((o) => {
      const { visible } = o;
      undo.push(() => (o.visible = visible));
      o.visible = true;
    });
    const r = this.renderer;
    const film = this.composer.inputBuffer;
    const was = r.getRenderTarget();
    const { mask } = this.camera.layers;
    this.camera.layers.set(REHEARSAL);
    // Birkaç piksel yeter: hazırlanan şey görüntü değil
    film.viewport.set(0, 0, 4, 4);
    try {
      r.setRenderTarget(film);
      r.render(this.scene, this.camera);
    } finally {
      film.viewport.set(0, 0, film.width, film.height);
      r.setRenderTarget(was);
      this.camera.layers.mask = mask;
      for (const f of undo) f();
      if (lone) this.scene.remove(what);
    }
  }

  /** Gölgelendiricileri ve dokuları ilk görünmeden hazırlar. Sahne ekrana değil ara tampona çizilir; derleme de onun ayarıyla yapılmalıdır. */
  async warm(what: Object3D = this.scene): Promise<void> {
    const r = this.renderer;
    const was = r.getRenderTarget();
    r.setRenderTarget(this.composer.inputBuffer);
    const ready = r.compileAsync(what, this.camera, this.scene);
    r.setRenderTarget(was);
    if (what !== this.scene)
      what.traverse((o) => {
        const m = (o as Mesh).material as MeshBasicMaterial | undefined;
        if (m?.map) r.initTexture(m.map);
      });
    await ready.catch(() => {});
    this.rehearse(what);
  }

  /** Gölgeler sondan başlayarak kapanır. castShadow değişse bütün gölgelendiriciler yeniden derlenir, oyun donardı. */
  private shade(): void {
    this.turn++;
    const on = this.q.shadowLights - this.pace.dim;
    this.lights.slice(0, this.q.shadowLights).forEach((l, i) => {
      l.shadow.intensity = i < on ? SHADE[i ? 1 : 0]! : 0;
      l.shadow.autoUpdate = !i && on > 0;
      if (i && i < on && this.turn % 2 === i % 2) l.shadow.needsUpdate = true;
    });
  }

  render(dt = 1 / 60): void {
    this.shade();
    this.composer.render(dt);
  }
}

/** Gece göğü: ufukta şehir ve stat ışığı, üstte yıldızlar */
function sky(): Mesh {
  const m = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */ `varying vec3 vP;
      float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
        return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++){ s += a * n2(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
      void main(){ vec3 d = normalize(vP); float h = max(d.y, 0.);
        vec3 c = mix(vec3(.030,.075,.20), vec3(.004,.010,.034), pow(smoothstep(0., .6, h), .6));
        c += vec3(.10,.12,.20) * exp(-h * 9.);
        vec2 q = d.xz / (h + .2) * 1.3;
        float k = smoothstep(.42, .8, fbm(q + 3.7)) * smoothstep(.03, .2, h);
        c = mix(c, vec3(.060,.085,.16) + vec3(.07,.07,.09) * exp(-h * 4.), k * .7);
        vec2 g = d.xz / (h + .35) * 90.; vec2 id = floor(g);
        float star = step(.985, h2(id)) * smoothstep(.45, .05, length(fract(g) - .5)) * smoothstep(.12, .4, h) * (1. - k);
        c += star * vec3(.8, .9, 1.) * (.3 + h2(id + 7.));
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  const s = new Mesh(new SphereGeometry(300, 24, 12), m);
  s.renderOrder = -10;
  return s;
}
