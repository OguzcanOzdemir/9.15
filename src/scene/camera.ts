import { Vector3, type PerspectiveCamera } from 'three';
import type { Phase } from '../core/game';
import type { Setup } from '../physics/setup';
import { goalDir, turn } from '../physics/shot';
import type { Flight } from '../physics/simulate';
import { clamp, smooth } from '../physics/vec';

const tmp = new Vector3();

/** Yayın kamerası: nişan, uçuş, tekrar ve menü açıları */
export class CameraRig {
  private readonly pos = new Vector3(6, 3, 26);
  private readonly look = new Vector3(0, 1, 0);
  private fov = 34;
  private cut = true;
  private angle = 0;
  private shake = 0;

  constructor(private readonly cam: PerspectiveCamera, private readonly calm: boolean) {}

  /** Yumuşak geçiş yerine doğrudan kesme */
  snap(): void {
    this.cut = true;
  }

  kickShake(v: number): void {
    if (!this.calm) this.shake = Math.max(this.shake, v);
  }

  chooseReplay(f: Flight): void {
    this.angle = f.setup.seed % 3;
    this.cut = true;
  }

  update(phase: Phase, dt: number, clock: number, setup: Setup, yaw: number, t: number, ball: Vector3): void {
    const aspect = this.cam.aspect;
    const tall = aspect < 0.8;
    const { x, z } = setup.ball;
    const p = tmp;
    const l = new Vector3();
    let fov = 34;
    let rate = 5;
    const dir = turn(goalDir(setup.ball), yaw * 0.55);
    const rx = -dir.z;
    const rz = dir.x;
    if (phase === 'menu' || phase === 'over') {
      const a = this.calm ? 0.5 : 0.5 + Math.sin(clock * 0.09) * 0.32;
      const d = goalDir(setup.ball);
      p.set(x - d.x * 2.6 - d.z * a * 3.4, 0.62 + 0.12 * Math.sin(clock * 0.13), z - d.z * 2.6 + d.x * a * 3.4);
      l.set(x + d.x * 7, tall ? 0.7 : 1.15, z + d.z * 7);
      fov = tall ? 44 : 32;
      rate = 2;
    } else if (phase === 'replay') {
      const s = x === 0 ? 1 : -Math.sign(x);
      if (this.angle === 0) {
        p.set(clamp(ball.x, -4, 4) * 0.7 + s * 1.1, 1.9, -5.5);
        l.copy(ball).lerp(new Vector3(0, 1.2, 4), 0.14);
        fov = 42;
      } else if (this.angle === 1) {
        p.set(s * 7.4, 1.25, 6.8);
        l.copy(ball);
        l.y = Math.max(0.7, ball.y * 0.8);
        fov = 38;
      } else {
        const d = goalDir(setup.ball);
        const k = clamp(1 - ball.z / z, 0, 1);
        p.set(ball.x - d.x * (2.6 + k * 2.4) + d.z * 0.5, Math.max(0.55, ball.y * 0.8 + 0.35), ball.z - d.z * (2.6 + k * 2.4) - d.x * 0.5);
        p.z = Math.max(p.z, 2.2);
        l.copy(ball).lerp(new Vector3(0, 1.2, 0), 0.25);
        fov = 40;
      }
      rate = 9;
    } else {
      const flying = phase === 'flight' ? smooth(0, 1.1, t) : 0;
      const back = (tall ? 6.6 : 7.4) - flying * (tall ? 4.4 : 5.4);
      const off = 0.95;
      p.set(x - dir.x * back + rx * off, (tall ? 3.3 : 3.2) - flying * 0.7, z - dir.z * back + rz * off);
      const dist = Math.hypot(x, z);
      // Panelin üstünde kalması için dikey ekranda biraz aşağı bakılır
      l.set(x + dir.x * dist, tall ? -2.5 + flying : -0.7 + flying, z + dir.z * dist);
      if (flying > 0) {
        const g = new Vector3(clamp(ball.x, -5, 5), clamp(ball.y, 0.3, 4), Math.max(-1, ball.z));
        l.lerp(g, flying * 0.62);
      }
      fov = 34 - flying * 6;
      rate = phase === 'flight' ? 6 : 7;
    }
    if (tall) {
      // Yatay görüş açısını koru: kale dar ekranda da kadraja sığar
      const h = phase === 'aim' || phase === 'charge' || phase === 'run' ? 31 : phase === 'flight' ? 27 : phase === 'replay' ? 30 : 0;
      if (h) fov = clamp((2 * Math.atan(Math.tan((h * Math.PI) / 360) / aspect) * 180) / Math.PI, 30, 64);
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
      this.shake *= Math.exp(-dt * 7);
    }
    this.cam.lookAt(this.look);
    if (Math.abs(this.cam.fov - this.fov) > 1e-3) {
      this.cam.fov = this.fov;
      this.cam.updateProjectionMatrix();
    }
  }
}
