import { Vector3, type PerspectiveCamera } from 'three';
import type { Phase } from '../core/game';
import { GOAL_W, WALL_DIST } from '../physics/constants';
import type { Setup } from '../physics/setup';
import { goalDir } from '../physics/strike';
import type { Flight } from '../physics/simulate';
import { clamp, lerp, smooth } from '../physics/vec';
import type { PartyCam } from '../actors/party';
import { SHOW_END, STEPS } from './show';
import type { Closeup } from './world';

/** Vuranın kamerayı topun çevresinde en çok döndürebildiği açı, radyan */
export const ORBIT = 0.38;

const deg = Math.PI / 180;
const tmp = new Vector3();
const l = new Vector3();

export interface Shot {
  phase: Phase;
  setup: Setup;
  t: number;
  ball: Vector3;
  /** Topun kaleye varış süresi */
  time: number;
  /** Kıl payı an ağır çekimde */
  dramatic: boolean;
  /** Gol oldu ve kutlanıyor */
  scored: boolean;
  /** Kamera golcüdeyken onun yeri ve koştuğu yön */
  star: { x: number; z: number; yaw: number; s: number; cam: PartyCam } | null;
  /** Vuranın seçtiği bakış açısı */
  orbit: number;
  /** Açılış gösterisinin saniyesi */
  intro: number | null;
  /** Soyunma odası: bakılan yer, oyuncunun yönü ve parmakla döndürülen açı */
  closeup: { at: Closeup; spin: number; x: number; z: number; yaw: number } | null;
}

/** Soyunma odasında bakış yüksekliği, uzaklık ve oyuncunun arkasından sayılan açı */
const CLOSE: Record<Closeup, { y: number; eye: number; far: number; a: number }> = {
  sirt: { y: 1.04, eye: 1.35, far: 3.3, a: -0.35 },
  yuz: { y: 1.6, eye: 1.62, far: 1.25, a: Math.PI - 0.45 },
  ayak: { y: 0.16, eye: 0.42, far: 1.35, a: Math.PI * 0.62 },
  top: { y: 0.11, eye: 0.3, far: 0.95, a: 0.4 },
};

/** Yayın kamerası: nişan, kaleye süzülen uçuş, kıl payı yakın plan, gol, tekrar ve menü açıları */
export class CameraRig {
  private readonly pos = new Vector3(6, 3, 26);
  private readonly look = new Vector3(0, 1, 0);
  private fov = 34;
  private cut = true;
  private angle = 0;
  private shake = 0;
  private punch = 0;
  private onStar = false;
  private low = false;
  /** Soyunma odası açıkken ekranın boyu */
  private near = '';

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
    const { star, intro } = s;
    // Takımlar çıkarken kamera tribünden sahaya kesilir
    const low = intro !== null && intro >= STEPS[3].at;
    if (low !== this.low) {
      this.low = low;
      this.cut ||= intro !== null;
    }
    if (!!star !== this.onStar) {
      this.onStar = !!star;
      this.cut = true;
    }
    const size = s.closeup ? `${innerWidth}x${innerHeight}` : '';
    if (size !== this.near) {
      this.near = size;
      this.cut = true;
      // Oyuncu, altta (yatayda sağda) duran listenin dışında kalan yere ortalanır
      const [w, h] = [innerWidth, innerHeight];
      if (this.near) this.cam.setViewOffset(w, h, tall || aspect < 1 ? 0 : w * 0.2, tall || aspect < 1 ? h * 0.25 : 0, w, h);
      else this.cam.clearViewOffset();
    }
    if (s.closeup) {
      const c = s.closeup;
      const v = CLOSE[c.at];
      const a = c.yaw + Math.PI + v.a + c.spin;
      const far = v.far * (tall ? 1.25 : 1);
      p.set(c.x + Math.sin(a) * far, v.eye, c.z + Math.cos(a) * far);
      l.set(c.x, v.y, c.z);
      fov = tall ? 58 : 44;
      rate = 9;
    } else if (star) {
      // Sevinç: her hareketin kendi açısı var; yazılar üstte kalsın diye oyuncu alta yakın durur
      const { cam } = star;
      const a = star.yaw + (cam.a + cam.orbit * star.s) * Math.sign(Math.sin(star.yaw) || 1);
      const { dip } = cam;
      const near = dip ? smooth(dip.from - 0.55, dip.from + 0.35, star.s) * (1 - smooth(dip.to - 0.1, dip.to + 0.6, star.s)) : 0;
      const far = (cam.far - near * (dip?.far ?? 0)) * (tall ? 0.93 : 1) * (tall && cam.wide ? 1.3 : 1);
      p.set(star.x + Math.sin(a) * far, cam.y - near * (dip?.y ?? 0), star.z + Math.cos(a) * far);
      l.set(star.x, (tall ? 1.5 : 1.25) - 0.25 * near, star.z);
      if (cam.zoom) {
        const k = smooth(cam.zoom.from, cam.zoom.from + 0.8, star.s) * (1 - smooth(cam.zoom.to, cam.zoom.to + 0.8, star.s));
        p.x += Math.sin(a) * cam.zoom.far * k;
        p.z += Math.cos(a) * cam.zoom.far * k;
        l.y += cam.zoom.up * k;
      }
      if (cam.back) l.addScaledVector(new Vector3(Math.sin(star.yaw), 0, Math.cos(star.yaw)), -cam.back);
      if (cam.mid) {
        const off = new Vector3(Math.cos(star.yaw), 0, -Math.sin(star.yaw)).multiplyScalar(cam.mid);
        p.add(off);
        l.add(off);
      }
      if (cam.aside && !tall) {
        const off = new Vector3(-Math.cos(a), 0, Math.sin(a)).multiplyScalar(cam.aside);
        p.add(off);
        l.add(off);
      }
      fov = tall ? 50 : 36;
      rate = 14;
    } else if (intro !== null && !low) {
      // Açılış: sahanın üstünden kale arkası tribüne süzülür
      const k = smooth(0, STEPS[3].at + 0.4, intro);
      p.set(lerp(7, -3, k), lerp(8.5, 5.2, k), lerp(47, 20, k));
      l.set(lerp(-2, 0, k), lerp(24, 8.6, smooth(0.3, 3.4, intro)), -12);
      fov = tall ? 62 : 42;
      rate = 12;
    } else if (intro !== null && intro < SHOW_END) {
      const k = intro - STEPS[3].at;
      p.set(x - d.x * (6.4 - k * 0.6) + rx * 0.7, 1.5, z - d.z * (6.4 - k * 0.6) + rz * 0.7);
      l.set(x + d.x * 6, tall ? 0.9 : 1.15, z + d.z * 6);
      fov = tall ? 54 : 38;
      rate = 10;
    } else if (phase === 'menu' || phase === 'over') {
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
      // Seçilen açı: kamera topun çevresinde döner, top da kale de karede kalır. Uçuşta yavaşça ortaya döner.
      const a = s.orbit * (phase !== 'flight' ? 1 : s.dramatic || s.scored ? 0 : 1 - smooth(0.1, 0.8, t / s.time));
      const [sin, cos] = [Math.sin(a), Math.cos(a)];
      const mx = (d.x * (1 - cos) - rx * sin) * back;
      const mz = (d.z * (1 - cos) - rz * sin) * back;
      if (a) {
        // Topun ve kalenin kameradan göründüğü yönler; bakış ikisinin ortasına döner
        const goal = Math.atan2(back * sin, back * cos + setup.distance);
        const post = Math.atan(GOAL_W / 2 / (setup.distance + back)) * Math.min(1, Math.abs(a) / 0.12);
        const turn = (a + goal - Math.sign(a) * post) / 2;
        const [lx, lz] = [l.x - p.x, l.z - p.z];
        const [ts, tc] = [Math.sin(turn), Math.cos(turn)];
        l.set(p.x + mx + lx * tc - lz * ts, l.y, p.z + mz + lz * tc + lx * ts);
        p.set(p.x + mx, high, p.z + mz);
        const half = (Math.abs(a - goal) + post) / 2 + 0.05;
        fov = Math.max(fov, (2 * Math.atan(Math.tan(half) / aspect)) / deg);
      }
      if (phase === 'flight') {
        // Top parmağın çizdiği izi ekranda izlesin diye önce yerinde durur, sonra arkasından kaleye süzülür.
        // Barajı geçmez; oyuncuların başının üstünden bakar.
        const near = s.scored ? (tall ? 14 : 12.5) : s.dramatic ? (tall ? 15 : 13) : tall ? 18.5 : 16.5;
        const full = setup.distance + back;
        const k = s.dramatic || s.scored ? 1 : smooth(0.1, 1.05, t / s.time);
        const dist = Math.max(setup.distance - WALL_DIST + 3.4, lerp(full, near, k));
        const side = s.scored || s.dramatic ? 0.45 : 1;
        p.set(-d.x * dist * side + rx * off * (1 - k), high + 0.35 * k, -d.z * dist + rz * off * (1 - k));
        p.x += mx;
        p.z += mz;
        const bx = clamp(ball.x, -4.2, 4.2);
        const aim = new Vector3(bx * (s.scored ? 0.6 : s.dramatic ? 0.7 : 0.3), s.scored ? 1.4 : 1.25, 0);
        l.lerp(aim, smooth(0, 0.9, t / s.time));
        if (s.dramatic) l.y = lerp(1.25, clamp(ball.y, 0.4, 2.6), 0.6);
        fov = (tall ? 52 : 34) - (s.dramatic ? (tall ? 14 : 9) : s.scored ? 5 : 0);
        rate = s.dramatic ? 11 : 9;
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
