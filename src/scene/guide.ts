import { AdditiveBlending, Color, Group, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import type { Preview } from '../physics/predict';
import { clamp } from '../physics/vec';
import { Ribbon } from './ribbon';

const OK = new Color('#d8ff3e');
const OUT = new Color('#ffa51f');
const BAD = new Color('#ff3140');
const N = 56;

/** Çizerken topun yolunu gösteren ışık şeridi ve kaledeki nişan. Zorlaştıkça yolun sonu görünmez olur. */
export class ShotGuide {
  readonly group = new Group();
  private readonly tint = { value: new Color() };
  private readonly time = { value: 0 };
  private readonly show = { value: 1 };
  private readonly power = { value: 0 };
  private readonly ribbon = new Ribbon(N, { uTint: this.tint, uTime: this.time, uShow: this.show, uPower: this.power }, /* glsl */ `
    varying vec2 vUv; uniform vec3 uTint; uniform float uTime, uShow, uPower;
    void main(){
      float y = abs(vUv.y - .5) * 2.;
      float core = smoothstep(.34, .0, y); float halo = pow(1. - y, 2.) * .45;
      // Güce göre hızlanan akış
      float flow = .55 + .45 * smoothstep(.2, .8, fract(vUv.x * 9. - uTime * (1.5 + 5. * uPower)));
      float a = (core * flow + halo) * smoothstep(0., .04, vUv.x) * smoothstep(uShow, uShow - .22, vUv.x);
      gl_FragColor = vec4(uTint * (1.2 + core * 1.6) * a, a);
    }`, true);
  private readonly mark: Mesh<PlaneGeometry, ShaderMaterial>;

  constructor() {
    this.mark = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({
      uniforms: { uTint: this.tint, uTime: this.time }, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */ `varying vec2 vUv; uniform vec3 uTint; uniform float uTime;
        void main(){ vec2 p = (vUv - .5) * 2.; float r = length(p); float a = atan(p.y, p.x) + uTime * 1.6;
          float ring = smoothstep(.09, .0, abs(r - .72)) * step(.32, fract(a / 6.28318 * 4.)); float dot_ = smoothstep(.17, .08, r);
          float k = ring + dot_; gl_FragColor = vec4(uTint * 2.2 * k, k); }`,
    }));
    this.mark.renderOrder = 6;
    this.group.add(this.ribbon.mesh, this.mark);
    this.group.visible = false;
  }

  /** ease 0..1: diziliş ne kadar kolaysa yolun o kadarı görünür */
  update(p: Preview | null, power: number, skill: number, clock: number, eye: Vector3): void {
    this.group.visible = this.ribbon.mesh.visible = !!p;
    if (!p) return;
    this.time.value = clock;
    this.power.value = power;
    this.tint.value.copy(p.end === 'goal' ? OK : p.end === 'wall' ? BAD : OUT);
    this.show.value = p.end === 'wall' ? 1.25 : 1.25 - 0.6 * clamp(skill, 0, 1);
    const path = p.path;
    const last = path.length - 1;
    this.ribbon.shape(eye, (i, out) => {
      const x = (i / (N - 1)) * last;
      const a = path[Math.floor(x)]!;
      const b = path[Math.min(last, Math.floor(x) + 1)]!;
      const k = x - Math.floor(x);
      out.set(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);
    }, (k) => 0.07 + 0.09 * k);
    const end = path[last]!;
    // Zor atışlarda son nokta gizlenir, parmağın kendisi nişandır
    this.mark.visible = p.end === 'wall' || skill < 0.45;
    this.mark.position.set(end.x, end.y, end.z + 0.05);
    this.mark.scale.setScalar(p.end === 'wall' ? 0.7 : 0.62);
  }
}
