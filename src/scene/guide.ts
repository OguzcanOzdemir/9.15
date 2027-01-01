import { AdditiveBlending, Color, Group, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import type { Path } from '../physics/strike';
import { clamp } from '../physics/vec';
import { Ribbon } from './ribbon';

const COOL = new Color('#7fe3ff');
const WARM = new Color('#d8ff3e');
const HOT = new Color('#ff5a1f');
const N = 48;

/** Fiskenin izi: topun gideceği yol. Rengi sertliği söyler; buz mavisi sakin, kor turuncu serttir. */
export class ShotGuide {
  readonly group = new Group();
  private readonly tint = { value: new Color() };
  private readonly time = { value: 0 };
  private readonly heat = { value: 0 };
  /** Akan çizgilerin yolu; hızı sertlikle artar, birikerek ilerler */
  private readonly flow = { value: 0 };
  private readonly ribbon = new Ribbon(N, { uTint: this.tint, uFlow: this.flow, uHeat: this.heat }, /* glsl */ `
    varying vec2 vUv; uniform vec3 uTint; uniform float uFlow, uHeat;
    void main(){
      float y = abs(vUv.y - .5) * 2.;
      float core = smoothstep(.4, .0, y); float halo = pow(max(0., 1. - y), 2.) * (.35 + .4 * uHeat);
      float flow = .6 + .4 * smoothstep(.2, .8, fract(vUv.x * 5. - uFlow));
      float a = (core * flow + halo) * smoothstep(0., .05, vUv.x);
      gl_FragColor = vec4(mix(uTint, vec3(1.), core * .35 * uHeat) * (1.1 + core * (1.2 + 1.6 * uHeat)) * a, a);
    }`, true);
  private readonly mark: Mesh<PlaneGeometry, ShaderMaterial>;

  constructor() {
    this.mark = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({
      uniforms: { uTint: this.tint, uTime: this.time }, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */ `varying vec2 vUv; uniform vec3 uTint; uniform float uTime;
        void main(){ vec2 p = (vUv - .5) * 2.; float r = length(p); float a = atan(p.y, p.x) + uTime * 2.4;
          float ring = smoothstep(.1, .0, abs(r - .7)) * step(.32, fract(a / 6.28318 * 4.)); float dot_ = smoothstep(.2, .1, r);
          float k = ring + dot_; gl_FragColor = vec4(uTint * 2.2 * k, k); }`,
    }));
    this.mark.renderOrder = 6;
    this.group.add(this.ribbon.mesh, this.mark);
    this.group.visible = false;
  }

  update(p: Path | null, clock: number, eye: Vector3): void {
    this.group.visible = this.ribbon.mesh.visible = !!p;
    if (!p) return;
    const { x, y, power } = p.strike;
    this.flow.value += Math.min(0.1, Math.max(0, clock - this.time.value)) * (2 + 7 * power);
    this.time.value = clock;
    this.heat.value = power;
    this.tint.value.copy(COOL).lerp(WARM, clamp(power * 2.4, 0, 1)).lerp(HOT, clamp((power - 0.45) * 2.2, 0, 1));
    this.ribbon.shape(eye, (i, out) => {
      const q = p.at((p.time * i) / (N - 1));
      out.set(q.x, q.y, q.z);
    }, (k) => (0.07 + 0.13 * k) * (0.8 + 0.7 * power));
    this.mark.position.set(x, y, 0.05);
    this.mark.scale.setScalar(0.8);
  }
}
