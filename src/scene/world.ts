import { Mesh, PlaneGeometry, Quaternion, ShaderMaterial, Vector3 } from 'three';
import { Character, type Look } from '../actors/character';
import type { Kit } from '../actors/kit';
import { Keeper, Kicker, WallMan } from '../actors/players';
import { RUNUP, type Game } from '../core/game';
import { BALL_R } from '../physics/constants';
import type { Setup } from '../physics/setup';
import { goalDir, turn } from '../physics/shot';
import { sampleFlight, type Flight } from '../physics/simulate';
import type { Assets } from './assets';
import { makeBallMesh } from './ball';
import { CameraRig } from './camera';
import { makeGoal, type Goal } from './goal';
import { makePitch, type Pitch } from './pitch';
import { makeStadium, type Stadium } from './stadium';
import type { Stage } from './stage';

const HOME: Omit<Kit, 'number'> = { shirt: '#12a5a0', trim: '#f3f6f4', shorts: '#f3f6f4', socks: '#12a5a0', boots: '#e6f24b', ink: '#f3f6f4', pattern: 'sash', accent: '#0b6f73' };
const AWAY: Omit<Kit, 'number'> = { shirt: '#d24a2c', trim: '#1b1d22', shorts: '#1b1d22', socks: '#d24a2c', boots: '#f0f0ec', ink: '#f7f3ea' };
const KEEPER: Omit<Kit, 'number'> = { shirt: '#c9dc2f', trim: '#20262c', shorts: '#20262c', socks: '#c9dc2f', boots: '#14181d', ink: '#20262c', gloves: '#f4f5f1' };

/** Bütün sahne: tek bir "atış zamanı"ndan her şeyin duruşunu üretir. */
export class World {
  readonly ball: Mesh;
  readonly rig: CameraRig;
  private readonly pitch: Pitch;
  private readonly goal: Goal;
  private readonly stadium: Stadium;
  private readonly kicker: Kicker;
  private readonly wall: WallMan[];
  private readonly keeper: Keeper;
  private readonly arrow: Mesh;
  private flight: Flight | null = null;
  private readonly at = { p: { x: 0, y: BALL_R, z: 20 }, q: [0, 0, 0, 1] as [number, number, number, number] };
  private readonly spinRest = new Quaternion();
  private hype = 0;
  private hypeTo = 0;
  private yaw = 0;

  constructor(private readonly stage: Stage, assets: Assets, calm: boolean) {
    const { scene, q } = stage;
    this.pitch = makePitch(assets.texture('grass'), assets.texture('grass-normal'), q.tufts);
    this.goal = makeGoal();
    this.stadium = makeStadium(q.crowd);
    this.ball = makeBallMesh(q.name === 'low' ? 512 : 1024);
    scene.add(this.pitch.group, this.goal.group, this.stadium.group, this.ball);
    this.kicker = new Kicker(new Character(assets, 'c', { ...HOME, number: 10 }));
    const looks: Look[] = ['b', 'a', 'c', 'b', 'a'];
    this.wall = looks.map((l, i) => new WallMan(new Character(assets, l, { ...AWAY, number: [5, 8, 6, 9, 4][i]! })));
    this.keeper = new Keeper(new Character(assets, 'keeper', { ...KEEPER, number: 1 }));
    scene.add(this.kicker.c.group, this.keeper.c.group, ...this.wall.map((w) => w.c.group));
    this.arrow = makeArrow();
    scene.add(this.arrow);
    this.rig = new CameraRig(stage.camera, calm);
  }

  setSetup(s: Setup): void {
    this.flight = null;
    this.pitch.setup(s);
    this.stage.focus(s.ball);
    this.keeper.place(s);
    this.wall.forEach((w, i) => w.place(s, i));
    this.goal.net.reset();
    this.at.p = { x: s.ball.x, y: BALL_R, z: s.ball.z };
    this.spinRest.setFromAxisAngle(new Vector3(0.4, 0.8, 0.45).normalize(), (s.seed % 628) / 100);
    this.hypeTo = 0.08;
    this.rig.snap();
  }

  shoot(f: Flight): void {
    this.flight = f;
    this.keeper.follow(f.keeper);
    this.yaw = f.shot.yaw;
    this.hypeTo = 0.3;
  }

  startReplay(f: Flight): void {
    this.goal.net.reset();
    this.rig.chooseReplay(f);
  }

  cheer(level: number): void {
    this.hypeTo = level;
  }

  /** dt gerçek zaman, sdt sahne zamanı (ağır çekimde daha küçük) */
  update(game: Game, dt: number, sdt: number, clock: number): void {
    const { phase, setup, t } = game;
    const f = this.flight;
    const aiming = phase === 'aim' || phase === 'charge';
    if (f && t >= 0) sampleFlight(f, t, this.at);
    else {
      this.at.p = { x: setup.ball.x, y: BALL_R, z: setup.ball.z };
      this.at.q = [0, 0, 0, 1];
    }
    const { p, q } = this.at;
    this.ball.position.set(p.x, p.y, p.z);
    this.ball.quaternion.set(...q).multiply(this.spinRest);

    if (!f) this.yaw += (game.yaw - this.yaw) * (1 - Math.exp(-dt * 12));
    this.kicker.place(setup, this.yaw);
    const goal = f?.outcome === 'goal' && t > f.decided;
    if (f && t > -RUNUP) this.kicker.update(t, clock, goal || phase === 'replay');
    else this.kicker.idle(clock);
    const pre = f ? t : -9;
    for (const w of this.wall) w.update(pre, clock, this.ball.position);
    this.keeper.update(pre, clock, this.ball.position);
    this.goal.net.update(sdt, p);

    this.arrow.visible = aiming;
    if (aiming) {
      const d = turn(goalDir(setup.ball), game.yaw);
      this.arrow.position.set(setup.ball.x, 0.045, setup.ball.z);
      this.arrow.rotation.y = Math.atan2(-d.x, -d.z);
      (this.arrow.material as ShaderMaterial).uniforms.uT!.value = clock;
    }
    this.hype += (this.hypeTo - this.hype) * (1 - Math.exp(-dt * 3));
    this.stadium.update(clock, this.hype);
    this.pitch.update(clock);
    this.rig.update(phase, dt, clock, setup, f ? f.shot.yaw : game.yaw, t, this.ball.position);
  }
}

/** Yerdeki nişan şeridi */
function makeArrow(): Mesh {
  const L = 6.4;
  const g = new PlaneGeometry(0.34, L).rotateX(-Math.PI / 2).translate(0, 0, -L / 2 - 0.36);
  const m = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uT: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: /* glsl */ `varying vec2 vUv; uniform float uT;
      void main(){
        float y = vUv.y * ${L.toFixed(1)}; float x = abs(vUv.x - .5) * .34;
        float c = fract((y - x * 1.1) / .8 - uT * .55); // ileri akan ok uçları
        float aa = fwidth(c) + .02;
        float a = smoothstep(.0, aa, c) * (1. - smoothstep(.42, .42 + aa, c)) * (1. - smoothstep(.12, .13, x));
        a *= (1. - vUv.y * .85) * smoothstep(0., .04, vUv.y);
        gl_FragColor = vec4(vec3(.9, .95, .29), a * .85);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(g, m);
  mesh.renderOrder = 2;
  return mesh;
}
