import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, Points, ShaderMaterial, Vector3,
} from 'three';
import { makeRng } from '../physics/rng';
import { targetAt, type Setup } from '../physics/setup';
import { sampleFlight, type Flight } from '../physics/simulate';
import { smooth, type Vec3 } from '../physics/vec';
import { Ribbon } from './ribbon';

/** Kaledeki bonus hedefi: havada duran ışık halkası */
export class Target {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  private spec: Setup | null = null;
  private hitAt = -1;
  /** Rakibin vuruşu gelince gezen hedefin onun ekranındaki yerine kayması, m */
  private off = 0;
  private offAt = 0;
  /** Halkanın ortasındaki çarpan yazısı */
  private readonly ink = document.createElement('canvas').getContext('2d')!;
  private readonly label = new CanvasTexture(this.ink.canvas);

  constructor() {
    this.ink.canvas.width = this.ink.canvas.height = 128;
    this.mesh = new Mesh(new PlaneGeometry(2.6, 2.6), new ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uHit: { value: 0 }, uTint: { value: new Color('#ff3d6e') }, uLabel: { value: this.label } },
      transparent: true, depthWrite: false, side: DoubleSide,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */ `varying vec2 vUv; uniform float uTime, uHit; uniform vec3 uTint; uniform sampler2D uLabel;
        void main(){
          vec2 p = (vUv - .5) * 2.6; float r = length(p); float a = atan(p.y, p.x);
          float k = 0.;
          k += smoothstep(.10, .02, abs(r - .93)) * 1.5;
          k += smoothstep(.07, .0, abs(r - .72)) * step(.42, fract(a / 6.28318 * 12. + uTime * .35)) * .9;
          vec2 q = p / 1.3 + .5;
          float ink = step(max(abs(q.x - .5), abs(q.y - .5)), .5) * texture2D(uLabel, q).r * (1. - uHit);
          k *= 1. - ink;
          k = k * (1. - uHit) + uHit * (1. - uHit) * 5. * smoothstep(.16, .0, abs(r - uHit * 1.25));
          // Koyu zemin, parlak tribünün önünde de hedefi okutur
          float back = smoothstep(.98, .9, r) * .78 * (1. - uHit);
          float alpha = clamp(max(max(k, ink), back), 0., 1.);
          gl_FragColor = vec4((mix(uTint, vec3(1.), .12 * k) * 2. * k + ink * 1.1) / max(alpha, .001), alpha); }`,
    }));
    this.mesh.renderOrder = 2;
  }

  setup(s: Setup, mult: number): void {
    this.spec = s;
    const { ink } = this;
    ink.fillStyle = '#000';
    ink.fillRect(0, 0, 128, 128);
    ink.fillStyle = '#fff';
    ink.font = '900 92px system-ui, sans-serif';
    ink.textAlign = 'center';
    ink.textBaseline = 'middle';
    ink.fillText(`×${mult}`, 64, 68, 124);
    this.label.needsUpdate = true;
    this.hitAt = -1;
    this.off = 0;
    this.mesh.scale.setScalar(s.target.r);
    this.mesh.material.uniforms.uTint!.value.set(s.twist === 'moving' ? '#29d3ff' : '#ff3d6e');
  }

  hit(clock: number): void {
    this.hitAt = clock;
  }

  /** Hedefin yaşı from'dan to'ya atlayacak; görüntü oraya sıçramaz, topun yolunda kayar. */
  shift(from: number, to: number, clock: number): void {
    if (!this.spec) return;
    this.off = targetAt(this.spec, from).x - targetAt(this.spec, to).x;
    this.offAt = clock;
  }

  /** age: dizilişin yaşı; tekrarda uçuşun kendi zamanından hesaplanır */
  update(clock: number, age: number): void {
    if (!this.spec) return;
    const g = targetAt(this.spec, age);
    const k = this.hitAt < 0 ? 0 : Math.min(1, (clock - this.hitAt) / 0.5);
    this.mesh.position.set(g.x + this.off * (1 - smooth(0, 0.35, clock - this.offAt)), g.y, 0.02);
    this.mesh.visible = k < 1;
    this.mesh.material.uniforms.uTime!.value = clock;
    this.mesh.material.uniforms.uHit!.value = k;
  }
}

const TAIL = 40;

/** Topun arkasındaki ışık izi; alev serisinde ateşe döner. */
export class Trail {
  private readonly tint = { value: new Color('#ffffff') };
  private readonly fire = { value: 0 };
  private readonly time = { value: 0 };
  private readonly ribbon = new Ribbon(TAIL, { uTint: this.tint, uFire: this.fire, uTime: this.time }, /* glsl */ `
    varying vec2 vUv; uniform vec3 uTint; uniform float uFire, uTime;
    float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
    void main(){
      float y = abs(vUv.y - .5) * 2.; float k = 1. - vUv.x;
      float soft = pow(max(0., 1. - y), 1.6) * k * k;
      float line = smoothstep(.16, .0, y) * k * .9;
      vec3 c = uTint * (soft * 1.1 + line * 1.8);
      float f = n(vec2(vUv.x * 7. - uTime * 9., vUv.y * 4.)) * .6 + n(vec2(vUv.x * 17. - uTime * 17., vUv.y * 9.)) * .4;
      float flame = smoothstep(.12, .75, (1. - y) * (.35 + f) * (1.15 * k + .1));
      vec3 hot = mix(vec3(1., .12, .01), vec3(1., .72, .18), flame * flame) * flame * 3.2;
      c = mix(c, hot, uFire); float a = mix(soft + line, flame, uFire);
      gl_FragColor = vec4(c, a);
    }`, true);
  readonly mesh = this.ribbon.mesh;
  private readonly at = { p: { x: 0, y: 0, z: 0 }, q: [0, 0, 0, 1] as [number, number, number, number] };

  dress(color: string): void {
    this.tint.value.set(color);
  }

  update(f: Flight | null, t: number, fire: boolean, clock: number, eye: Vector3): void {
    const on = !!f && t > 0.02 && t < f.decided + 0.3;
    this.mesh.visible = on;
    if (!on) return;
    this.fire.value = fire ? 1 : 0;
    this.time.value = clock;
    const span = Math.min(t, fire ? 0.42 : 0.34) * Math.min(1, Math.max(0, (f.decided + 0.3 - t) / 0.3));
    this.ribbon.shape(eye, (i, out) => {
      sampleFlight(f, Math.max(0, t - (span * i) / (TAIL - 1)), this.at);
      out.set(this.at.p.x, this.at.p.y, this.at.p.z);
    }, (k) => (fire ? 0.34 : 0.16 + 0.14 * f.strike.power) * (1 - k * (fire ? 0.55 : 0.8)));
  }
}

export type Burst = 'grass' | 'spark' | 'ember' | 'hit';

/** Tek çizimde bütün parçacıklar: çim, kıvılcım, kor */
export class Particles {
  readonly points: Points;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly col: Float32Array;
  /** ömür, kalan, boy, yer çekimi */
  private readonly life: Float32Array;
  private readonly look: Float32Array;
  private readonly rng = makeRng(4242);
  private next = 0;
  private alive = 0;

  constructor(private readonly n: number, private readonly view: { value: number } = { value: 800 }) {
    this.pos = new Float32Array(n * 3).fill(-99);
    this.vel = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.life = new Float32Array(n * 4);
    this.look = new Float32Array(n * 2);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    g.setAttribute('tint', new BufferAttribute(this.col, 3));
    g.setAttribute('look', new BufferAttribute(this.look, 2));
    this.points = new Points(g, new ShaderMaterial({
      uniforms: { uView: this.view }, transparent: true, depthWrite: false,
      vertexShader: 'attribute vec3 tint; attribute vec2 look; uniform float uView; varying vec4 vC; void main(){ vC = vec4(tint, look.y); vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = look.x * uView * projectionMatrix[1][1] / max(.1, -p.z); }',
      fragmentShader: 'varying vec4 vC; void main(){ float r = length(gl_PointCoord - .5); float a = smoothstep(.5, .28, r) * vC.a; if (a < .01) discard; gl_FragColor = vec4(vC.rgb, a); }',
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
  }

  resize(pixels: number): void {
    this.view.value = pixels / 2;
  }

  burst(kind: Burst, p: Vec3, count: number, dir: Vec3 = { x: 0, y: 1, z: 0 }, tint?: string): void {
    const r = this.rng;
    const c = new Color();
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.n;
      const s = kind === 'spark' ? 5 : kind === 'grass' ? 1.7 : kind === 'hit' ? 3 : 0.7;
      const a = r() * 6.283;
      const u = r();
      this.pos.set([p.x + (r() - 0.5) * 0.12, p.y + (r() - 0.5) * 0.06, p.z + (r() - 0.5) * 0.12], i * 3);
      this.vel.set([Math.cos(a) * s * u + dir.x * s, (r() - 0.2) * s + dir.y * s, Math.sin(a) * s * u + dir.z * s], i * 3);
      if (kind === 'grass') c.setRGB(0.05 + r() * 0.06, 0.16 + r() * 0.16, 0.03);
      else if (kind === 'ember') c.setRGB(3.4, 0.7 + r() * 0.9, 0.1);
      else c.set(tint ?? '#fff2c8').multiplyScalar(2.6);
      c.toArray(this.col, i * 3);
      const life = kind === 'grass' ? 0.5 + r() * 0.4 : kind === 'ember' ? 0.35 + r() * 0.4 : 0.3 + r() * 0.45;
      this.life.set([life, life, kind === 'grass' ? 0.022 + r() * 0.025 : kind === 'ember' ? 0.02 + r() * 0.04 : 0.03 + r() * 0.035, kind === 'ember' ? -1.5 : 8], i * 4);
    }
    this.alive = 1.2;
  }

  update(dt: number): void {
    this.points.visible = this.alive > 0;
    if (this.alive <= 0) return;
    this.alive -= dt;
    const drag = Math.exp(-dt * 1.8);
    for (let i = 0; i < this.n; i++) {
      const a = i * 4;
      if (this.life[a + 1]! <= 0) continue;
      const left = (this.life[a + 1]! -= dt);
      const j = i * 3;
      this.vel[j + 1]! -= this.life[a + 3]! * dt;
      for (let k = 0; k < 3; k++) {
        this.vel[j + k]! *= drag;
        this.pos[j + k]! += this.vel[j + k]! * dt;
      }
      if (this.pos[j + 1]! < 0.01) this.pos[j + 1] = 0.01;
      this.look[i * 2] = left > 0 ? this.life[a + 2]! : 0;
      this.look[i * 2 + 1] = Math.max(0, Math.min(1, (left / this.life[a]!) * 1.6));
    }
    for (const n of ['position', 'tint', 'look']) this.points.geometry.getAttribute(n).needsUpdate = true;
  }
}

/** Rüzgârlı atışta sahayı yandan geçen ince hava çizgileri */
export function makeWind(): { mesh: Mesh; update: (clock: number, wind: number) => void } {
  const r = makeRng(12);
  const n = 70;
  const g = new InstancedBufferGeometry();
  const q = new PlaneGeometry(1, 1);
  g.index = q.index;
  g.setAttribute('position', q.getAttribute('position'));
  g.setAttribute('uv', q.getAttribute('uv'));
  const seed = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) seed.set([r(), r(), r(), r()], i * 4);
  g.setAttribute('seed', new InstancedBufferAttribute(seed, 4));
  g.instanceCount = n;
  const m = new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uWind: { value: 0 } }, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
    vertexShader: /* glsl */ `attribute vec4 seed; uniform float uTime, uWind; varying float vA;
      void main(){ float x = fract(seed.x + uTime * uWind * (.7 + seed.w * .6) / 34.);
        vec3 c = vec3((x - .5) * 34., .5 + seed.y * 4.2, 1. + seed.z * 17.);
        c.y += sin(uTime * 2. + seed.w * 30. + x * 9.) * .15;
        vA = smoothstep(0., .2, x) * smoothstep(1., .8, x) * (.5 + uv.x * .5);
        gl_Position = projectionMatrix * viewMatrix * vec4(c + vec3(position.x * (.9 + seed.w * 1.4), position.y * .014, 0.), 1.); }`,
    fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(vec3(.6, .85, 1.) * vA * .55, vA); }',
  });
  const mesh = new Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return {
    mesh,
    update(clock, wind) {
      mesh.visible = wind !== 0;
      m.uniforms.uTime!.value = clock;
      m.uniforms.uWind!.value = wind;
    },
  };
}

/** Golde kale direklerinin dışından, sevinçte golcünün iki yanından fışkıran konfeti */
export function makeConfetti(count: number): { mesh: Mesh; fire: (clock: number, x?: number, z?: number, half?: number) => void; update: (clock: number) => void } {
  const r = makeRng(77);
  const g = new InstancedBufferGeometry();
  const q = new PlaneGeometry(0.1, 0.16);
  g.index = q.index;
  g.setAttribute('position', q.getAttribute('position'));
  const v = new Float32Array(count * 4);
  const c = new Float32Array(count * 3);
  const colors = ['#d8ff3e', '#29d3ff', '#ff4d2e', '#ffffff', '#ff3d8b', '#ffd21f'].map((x) => new Color(x));
  for (let i = 0; i < count; i++) {
    v.set([(r() - 0.5) * 13, 5 + r() * 9, (r() - 0.25) * 9, r()], i * 4);
    colors[i % colors.length]!.toArray(c, i * 3);
  }
  g.setAttribute('vel', new InstancedBufferAttribute(v, 4));
  g.setAttribute('tint', new InstancedBufferAttribute(c, 3));
  g.instanceCount = count;
  const m = new ShaderMaterial({
    side: DoubleSide,
    uniforms: { uT: { value: 0 }, uAt: { value: new Vector3() } },
    vertexShader: /* glsl */ `
      attribute vec4 vel; attribute vec3 tint; uniform float uT; uniform vec3 uAt; varying vec3 vC;
      void main(){
        float t = uT; float s = vel.w < .5 ? -1. : 1.;
        float k = (1. - exp(-1.9 * t)) / 1.9; // hava direnci
        vec3 p = vec3(uAt.x + s * uAt.z, .3, uAt.y) + vec3(vel.x - s * 1.4, vel.y, vel.z) * k;
        p.y -= 1.5 * t * t * (.6 + vel.w * .5) * exp(-.12 * t);
        p.x += sin(t * 3. + vel.w * 40.) * .25;
        float a = t * (6. + vel.w * 9.) + vel.w * 30.;
        vec3 q = position; q.yz = mat2(cos(a), sin(a), -sin(a), cos(a)) * q.yz; q.xy = mat2(cos(vel.w*9.), sin(vel.w*9.), -sin(vel.w*9.), cos(vel.w*9.)) * q.xy;
        vC = tint * (.35 + .95 * abs(cos(a)));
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
    // Yer: x, z ve iki fıskiyenin ortadan uzaklığı
    fire(clock, x = 0, z = -0.6, half = 4.6) {
      at = clock;
      m.uniforms.uAt!.value.set(x, z, half);
    },
    update(clock) {
      const t = clock - at;
      mesh.visible = t >= 0 && t < 3.5;
      m.uniforms.uT!.value = t;
    },
  };
}
