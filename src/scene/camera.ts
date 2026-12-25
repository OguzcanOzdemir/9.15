import { Vector3, type PerspectiveCamera } from 'three';
import type { Phase } from '../core/game';
import type { Setup } from '../physics/setup';
import { goalDir } from '../physics/shot';
import type { Flight } from '../physics/simulate';
import { clamp, smooth } from '../physics/vec';

const deg = Math.PI / 180;
const tmp = new Vector3();
const l = new Vector3();

export interface Shot {
  phase: Phase;
  setup: Setup;
  t: number;
  ball: Vector3;
  bending: boolean;
  /** Gol oldu ve kutlanıyor */
  scored: boolean;
}

/** Yayın kamerası: nişan, topu kovalayan uçuş, zaman bükme, gol, tekrar ve menü açıları */
export class CameraRig {
  private readonly pos = new Vector3(6, 3, 26);
  private readonly look = new Vector3(0, 1, 0);
  private fov = 34;
  private cut = true;
  private angle = 0;
  private shake = 0;
  private punch = 0;

  constructor(private readonly cam: PerspectiveCamera, private readonly calm: boolean) {}

  /** Yumuşak geçiş yerine doğrudan kesme */
  snap(): void {
    this.cut = true;
  }

  kick(shake: number, punch = 0): void {
    if (this.calm) return;
    this.shake = Math.max(this.shake, shake);
    this.punch = Math.max(this.punch, punch);
  }

  chooseReplay(f: Flight): void {
    this.angle = f.setup.seed % 3;
    this.cut = true;
  }

  update(s: Shot, dt: number, clock: number): void {
    const { phase, setup, t, ball } = s;
    const aspect = this.cam.aspect;
    const tall = aspect < 0.8;
    const { x, z } = setup.ball;
    const p = tmp;
    let fov = 34;
    let rate = 5;
    const d = goalDir(setup.ball);
    const rx = -d.z;
    const rz = d.x;
    if (phase === 'menu' || phase === 'over') {
      // Topun dibinden, projektörlerin altında ağır ağır dönen çekim
      const a = this.calm ? 0.3 : Math.sin(clock * 0.11) * 0.55 + 0.1;
      const c = Math.cos(a);
      const n = Math.sin(a);
      const back = tall ? 1.5 : 1.25;
      p.set(x - (d.x * c - d.z * n) * back, 0.2 + 0.05 * Math.sin(clock * 0.17), z - (d.z * c + d.x * n) * back);
      // Alçak ekranda düğmeler sağdadır, top ortaya kayar
      const side = tall ? 0 : innerHeight <= 480 ? 0.32 : -0.34;
      l.set(x + d.x * 2 + rx * side, tall ? -0.06 : 0.42, z + d.z * 2 + rz * side);
      fov = tall ? 50 : 36;
      rate = 2;
    } else if (phase === 'replay') {
      const e = x === 0 ? 1 : -Math.sign(x);
      if (this.angle === 0) {
        p.set(clamp(ball.x, -4, 4) * 0.7 + e * 1.1, 1.9, -5.5);
        l.copy(ball).lerp(new Vector3(0, 1.2, 4), 0.14);
        fov = 42;
      } else if (this.angle === 1) {
        p.set(e * 7.4, 1.25, 6.8);
        l.copy(ball);
        l.y = Math.max(0.7, ball.y * 0.8);
        fov = 38;
      } else {
        const k = clamp(1 - ball.z / z, 0, 1);
        p.set(ball.x - d.x * (2.6 + k * 2.4) + d.z * 0.5, Math.max(0.55, ball.y * 0.8 + 0.35), ball.z - d.z * (2.6 + k * 2.4) - d.x * 0.5);
        p.z = Math.max(p.z, 2.2);
        l.copy(ball).lerp(new Vector3(0, 1.2, 0), 0.25);
        fov = 40;
      }
      if (tall) fov += 14;
      rate = 9;
    } else {
      // Nişan: kale üstte, top altta; aradaki açı sabit kalsın diye bakış yönü açıyla verilir
      const back = tall ? 6.8 : 7.4;
      const high = tall ? 3.1 : 3;
      const off = tall ? 0.15 : 0.75;
      p.set(x - d.x * back + rx * off, high, z - d.z * back + rz * off);
      const down = Math.tan((tall ? 12.6 : 12.4) * deg) * 20;
      l.set(p.x + d.x * 20 - rx * off * 0.7, high - down, p.z + d.z * 20 - rz * off * 0.7);
      fov = tall ? clamp((2 * Math.atan(Math.tan(11.6 * deg) / aspect)) / deg, 36, 52) : 32;
      rate = 8;
      if (phase === 'run') {
        // Koşuda topa sokulur: halka okunur, kale kadrajda kalır
        p.set(x - d.x * (tall ? 4.6 : 4.9) + rx * (tall ? 0.5 : 0.9), tall ? 1.95 : 1.8, z - d.z * (tall ? 4.6 : 4.9) + rz * (tall ? 0.5 : 0.9));
        l.set(x + d.x * 5, 0.72, z + d.z * 5);
        rate = 3.4;
      }
      if (phase === 'flight') {
        // Topun peşine takılır; zaman bükülünce iyice yaklaşır
        const k = smooth(0, 0.55, t);
        const near = s.bending ? 3 : 5.4;
        const chase = new Vector3(ball.x - d.x * near, Math.max(1.05, ball.y * 0.72 + (s.bending ? 0.75 : 1.15)), ball.z - d.z * near);
        chase.z = Math.max(chase.z, s.scored ? 7.4 : 6.2);
        // Golde kaleye ortadan bakılır; top ve kaleci birlikte görünür
        if (s.scored) chase.x *= 0.6;
        p.lerp(chase, k);
        const aim = new Vector3(clamp(ball.x, -4.5, 4.5) * 0.6, 1.25, 0).lerp(new Vector3(clamp(ball.x, -5.5, 5.5), clamp(ball.y, 0.3, 3.4), Math.max(-1.4, ball.z)), s.scored ? 0.55 : 0.45);
        l.lerp(aim, k);
        fov = (tall ? 50 : 38) - (s.bending ? 5 : 0) - (s.scored ? 4 : 0);
        rate = s.bending ? 7 : 6;
      }
    }
    const k = this.cut ? 1 : 1 - Math.exp(-rate * Math.max(0, dt));
    this.cut = false;
    this.pos.lerp(p, k);
    this.look.lerp(l, k);
    this.fov += (fov - this.fov) * k;
    this.cam.position.copy(this.pos);
    if (this.shake > 0.001) {
      this.cam.position.x += Math.sin(clock * 71) * this.shake;
      this.cam.position.y += Math.cos(clock * 83) * this.shake;
      this.shake *= Math.exp(-dt * 6);
    }
    this.punch *= Math.exp(-dt * 7);
    this.cam.lookAt(this.look);
    const f = this.fov + this.punch;
    if (Math.abs(this.cam.fov - f) > 1e-3) {
      this.cam.fov = f;
      this.cam.updateProjectionMatrix();
    }
  }
}
