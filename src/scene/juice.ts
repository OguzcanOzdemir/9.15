import {
  Color, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry, ShaderMaterial, SphereGeometry,
} from 'three';
import { makeRng } from '../physics/rng';
import type { Setup } from '../physics/setup';
import { sampleFlight, type Flight } from '../physics/simulate';

/** Kaledeki bonus hedefi */
export class Target {
  readonly group = new Group();
  private readonly mat = new MeshBasicMaterial({ color: 0xf0202e, side: DoubleSide, transparent: true, depthWrite: false, toneMapped: false });
  private readonly fill = new MeshBasicMaterial({ color: 0xffffff, side: DoubleSide, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false });
  private hitAt = -1;

  constructor() {
    const ring = new Mesh(new RingGeometry(0.8, 1, 40), this.mat);
    const inner = new Mesh(new RingGeometry(0, 0.4, 32), this.mat);
    const disc = new Mesh(new RingGeometry(0, 0.8, 32), this.fill);
    this.group.add(ring, inner, disc);
    disc.renderOrder = 1;
    ring.renderOrder = inner.renderOrder = 2;
  }

  setup(s: Setup): void {
    this.group.position.set(s.target.x, s.target.y, 0.02);
    this.group.userData.r = s.target.r;
    this.hitAt = -1;
  }

  hit(clock: number): void {
    this.hitAt = clock;
  }

  update(clock: number): void {
    const r = this.group.userData.r as number;
    const k = this.hitAt < 0 ? 0 : Math.min(1, (clock - this.hitAt) / 0.45);
    this.group.visible = k < 1;
    this.group.scale.setScalar(r * (1 + (this.hitAt < 0 ? Math.sin(clock * 5) * 0.05 : k * 1.6)));
    this.mat.opacity = 0.95 * (1 - k);
    this.fill.opacity = 0.8 * (1 - k);
  }
}

const TAIL = 18;

/** Topun arkasındaki iz; seri yapınca alev rengine döner. */
export class Trail {
  readonly mesh = new InstancedMesh(new SphereGeometry(1, 8, 6), new MeshBasicMaterial({ transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false }), TAIL);
  private readonly at = { p: { x: 0, y: 0, z: 0 }, q: [0, 0, 0, 1] as [number, number, number, number] };

  constructor() {
    this.mesh.frustumCulled = false;
    const c = new Color();
    for (let i = 0; i < TAIL; i++) this.mesh.setColorAt(i, c);
  }

  update(f: Flight | null, t: number, streak: number): void {
    const on = !!f && t > 0.02 && t < f.decided + 0.12;
    this.mesh.visible = on;
    if (!on) return;
    const m = new Matrix4();
    (this.mesh.material as MeshBasicMaterial).color.set(streak >= 2 ? 0xff9a1f : 0xffffff);
    for (let i = 0; i < TAIL; i++) {
      const s = t - 0.02 - i * 0.011;
      sampleFlight(f, Math.max(0, s), this.at);
      const r = s <= 0 ? 0 : 0.095 * (1 - i / TAIL) * (streak >= 2 ? 1.25 : 1);
      this.mesh.setMatrixAt(i, m.makeScale(r, r, r).setPosition(this.at.p.x, this.at.p.y, this.at.p.z));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Golde kale direklerinin dışından fışkıran konfeti */
export function makeConfetti(count: number): { mesh: Mesh; fire: (clock: number) => void; update: (clock: number) => void } {
  const r = makeRng(77);
  const g = new InstancedBufferGeometry();
  const q = new PlaneGeometry(0.17, 0.26);
  g.index = q.index;
  g.setAttribute('position', q.getAttribute('position'));
  const v = new Float32Array(count * 4);
  const c = new Float32Array(count * 3);
  const colors = ['#e6f24b', '#16b9b0', '#ff6a3d', '#ffffff', '#e0368c', '#ffd21f'].map((x) => new Color(x));
  for (let i = 0; i < count; i++) {
    v.set([(r() - 0.5) * 13, 5 + r() * 9, (r() - 0.25) * 9, r()], i * 4);
    colors[i % colors.length]!.toArray(c, i * 3);
  }
  g.setAttribute('vel', new InstancedBufferAttribute(v, 4));
  g.setAttribute('tint', new InstancedBufferAttribute(c, 3));
  g.instanceCount = count;
  const m = new ShaderMaterial({
    side: DoubleSide,
    uniforms: { uT: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec4 vel; attribute vec3 tint; uniform float uT; varying vec3 vC;
      void main(){
        float t = uT; float s = vel.w < .5 ? -1. : 1.;
        float k = (1. - exp(-1.9 * t)) / 1.9; // hava direnci
        vec3 p = vec3(s * 4.6, .3, -.6) + vec3(vel.x - s * 1.4, vel.y, vel.z) * k;
        p.y -= 1.5 * t * t * (.6 + vel.w * .5) * exp(-.12 * t);
        p.x += sin(t * 3. + vel.w * 40.) * .25;
        float a = t * (6. + vel.w * 9.) + vel.w * 30.;
        vec3 q = position; q.yz = mat2(cos(a), sin(a), -sin(a), cos(a)) * q.yz; q.xy = mat2(cos(vel.w*9.), sin(vel.w*9.), -sin(vel.w*9.), cos(vel.w*9.)) * q.xy;
        vC = tint * (.75 + .35 * abs(cos(a)));
        gl_Position = projectionMatrix * viewMatrix * vec4(p + q * step(.05, p.y), 1.);
      }`,
    fragmentShader: `varying vec3 vC; void main(){ gl_FragColor = vec4(vC, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const mesh = new Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.visible = false;
  let at = -9;
  return {
    mesh,
    fire: (clock) => (at = clock),
    update(clock) {
      const t = clock - at;
      mesh.visible = t >= 0 && t < 3.5;
      m.uniforms.uT!.value = t;
    },
  };
}
