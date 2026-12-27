import { Matrix4, Quaternion, Vector3, type Bone, type Object3D } from 'three';

const BONES = [
  'hips', 'spine', 'chest', 'upperChest', 'neck', 'head',
  ...['L', 'R'].flatMap((s) => ['shoulder', 'upperArm', 'foreArm', 'hand', 'upperLeg', 'lowerLeg', 'foot', 'toe'].map((b) => b + s)),
];

interface ClipInfo {
  offset: number;
  frames: number;
  contact?: number;
  takeoff?: number;
  landing?: number;
}

const ARMS = BONES.flatMap((b, i) => (/^(shoulder|upperArm|foreArm|hand)/.test(b) ? [i] : []));

/** tools/build_clips.py çıktısı: hareket yakalama kareleri */
export class Clips {
  readonly fps: number;
  readonly info: Record<string, ClipInfo>;
  private readonly data: Int16Array;
  private readonly stride: number;
  /** Klipteki kemik sırası -> iskelet sırası */
  private readonly order: number[];

  constructor(buf: ArrayBuffer) {
    const n = new DataView(buf).getUint32(0, true);
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as {
      fps: number;
      bones: string[];
      clips: Record<string, ClipInfo>;
    };
    this.fps = head.fps;
    this.info = head.clips;
    this.stride = 3 + head.bones.length * 4;
    this.order = head.bones.map((b) => BONES.indexOf(b));
    this.data = new Int16Array(buf.slice(4 + n));
  }

  /** Kare kesirli olabilir; loop kapalıysa uçlarda durur. */
  sample(name: string, frame: number, rig: Rig, loop = false): void {
    const c = this.info[name]!;
    const n = c.frames;
    const f = loop ? ((frame % n) + n) % n : Math.min(Math.max(frame, 0), n - 1);
    const i = Math.floor(f);
    const j = loop ? (i + 1) % n : Math.min(i + 1, n - 1);
    const k = f - i;
    const d = this.data;
    const a = (c.offset + i) * this.stride;
    const b = (c.offset + j) * this.stride;
    const m = (o: number) => (d[a + o]! * (1 - k) + d[b + o]! * k) / 1000;
    rig.root.set(m(0), m(1), m(2)).multiplyScalar(rig.scale);
    this.order.forEach((t, s) => {
      const p = a + 3 + s * 4;
      const r = b + 3 + s * 4;
      const q = rig.local[t]!.set(d[p]!, d[p + 1]!, d[p + 2]!, d[p + 3]!).normalize();
      if (k > 0) q.slerp(_q.set(d[r]!, d[r + 1]!, d[r + 2]!, d[r + 3]!).normalize(), k);
    });
  }
}

const _q = new Quaternion();
const _p = new Quaternion();
const _p2 = new Quaternion();
const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();
const _m = new Matrix4();
const REF_LEG = 0.4545 + 0.4375;

/**
 * Model uzayında çalışan iskelet. Kemiklerin dinlenme dönüşü birim olduğu için
 * dünya dönüşü doğrudan "dinlenme duruşundan sapma"dır; ters kinematik böyle basit kalır.
 */
const IDENTITY = new Quaternion();

export class Rig {
  readonly parent: number[];
  readonly offset: Vector3[];
  readonly local = BONES.map(() => new Quaternion());
  readonly world = BONES.map(() => new Quaternion());
  readonly pos = BONES.map(() => new Vector3());
  readonly root = new Vector3();
  readonly scale: number;
  /** Taban yere düz basarken bileğin yüksekliği */
  readonly sole: number;
  readonly bones: Object3D[];

  constructor(model: Object3D) {
    const byName = new Map<string, Object3D>();
    model.traverse((o) => {
      if ((o as Bone).isBone) byName.set(o.name, o);
    });
    this.bones = BONES.map((n) => byName.get(n)!);
    this.parent = this.bones.map((b) => BONES.indexOf(b.parent!.name));
    this.offset = this.bones.map((b) => b.position.clone());
    const leg = this.offset[Rig.id('lowerLegL')]!.length() + this.offset[Rig.id('footL')]!.length();
    this.scale = leg / REF_LEG;
    let sole = 0;
    for (let i = Rig.id('footL'); i >= 0; i = this.parent[i]!) sole += this.offset[i]!.y;
    this.sole = sole;
  }

  static id(name: string): number {
    return BONES.indexOf(name);
  }

  static turnX(a: number): Quaternion {
    return new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), a);
  }

  copy(r: Rig): void {
    this.root.copy(r.root);
    r.local.forEach((q, i) => this.local[i]!.copy(q));
  }

  /** Duruşu k oranında dikleştirir, sonra ayakları yeniden zemine oturtur. */
  straighten(k: number): void {
    for (const q of this.local) q.slerp(IDENTITY, k);
    this.fk();
    this.root.y += this.sole - Math.min(this.pos[Rig.id('footL')]!.y, this.pos[Rig.id('footR')]!.y);
  }

  /** İki ayağı da zemine düz bastırır. */
  ground(): void {
    this.fk();
    const feet = (['L', 'R'] as const).map((side) => {
      const f = Rig.id('foot' + side);
      return { side, f, t: Rig.id('toe' + side), p: this.pos[f]!.clone() };
    });
    this.root.y -= Math.max(0, ...feet.map((x) => x.p.y - this.sole));
    this.fk();
    for (const x of feet) {
      const fwd = new Vector3(0, 0, 1).applyQuaternion(this.world[x.f]!);
      this.limb('leg', x.side, x.p.setY(this.sole), new Vector3(0, 0, 1));
      this.setWorld(x.f, _q.setFromAxisAngle(_a.set(0, 1, 0), Math.atan2(fwd.x, fwd.z)));
      this.local[x.t]!.identity();
      this.fk(x.f);
    }
    this.apply();
  }

  blend(r: Rig, w: number): void {
    if (w <= 0) return;
    this.root.lerp(r.root, w);
    r.local.forEach((q, i) => this.local[i]!.slerp(q, w));
  }

  fk(from = 0): void {
    for (let i = from; i < BONES.length; i++) {
      const p = this.parent[i]!;
      if (p < 0) {
        this.world[i]!.copy(this.local[i]!);
        this.pos[i]!.copy(this.root);
      } else {
        this.world[i]!.multiplyQuaternions(this.world[p]!, this.local[i]!);
        this.pos[i]!.copy(this.offset[i]!).applyQuaternion(this.world[p]!).add(this.pos[p]!);
      }
    }
  }

  setWorld(i: number, q: Quaternion): void {
    const p = this.parent[i]!;
    if (p < 0) this.local[i]!.copy(q);
    else this.local[i]!.multiplyQuaternions(_p.copy(this.world[p]!).invert(), q);
  }

  /** Kemiğe model uzayında ek dönüş uygular. */
  turn(name: string, axis: Vector3, angle: number): void {
    const i = Rig.id(name);
    this.setWorld(i, _q.setFromAxisAngle(axis, angle).multiply(this.world[i]!));
    this.fk();
  }

  private aim(i: number, child: number, dir: Vector3): void {
    _c.copy(this.offset[child]!).applyQuaternion(this.world[i]!).normalize();
    _q.setFromUnitVectors(_c, dir).multiply(this.world[i]!);
    this.setWorld(i, _q);
    this.fk(i);
  }

  /** İki kemikli ters kinematik; pole dirseğin/dizin bakacağı yön. */
  limb(kind: 'arm' | 'leg', side: 'L' | 'R', target: Vector3, pole: Vector3, weight = 1): void {
    const [u, l, e] = (kind === 'arm' ? ['upperArm', 'foreArm', 'hand'] : ['upperLeg', 'lowerLeg', 'foot']).map((n) => Rig.id(n + side)) as [number, number, number];
    const A = this.pos[u]!.clone();
    const goal = weight < 1 ? this.pos[e]!.clone().lerp(target, weight) : target.clone();
    const l1 = this.offset[l]!.length();
    const l2 = this.offset[e]!.length();
    const d = goal.clone().sub(A);
    const len = Math.min(Math.max(d.length(), 0.08), (l1 + l2) * 0.998);
    d.normalize();
    const x = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
    const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    if (weight < 1) {
      // Kısmi ağırlıkta mevcut dirsek yönü korunur
      _a.copy(this.pos[l]!).sub(A).addScaledVector(d, -_a.dot(d));
      if (_a.lengthSq() > 1e-6) pole = _a.normalize().clone().lerp(pole, weight);
    }
    _b.copy(pole).addScaledVector(d, -pole.dot(d));
    if (_b.lengthSq() < 1e-6) _b.set(0, 0, kind === 'leg' ? 1 : -1);
    _b.normalize();
    const mid = A.clone().addScaledVector(d, x).addScaledVector(_b, h);
    const tip = A.clone().addScaledVector(d, len);
    this.aim(u, l, mid.clone().sub(A).normalize());
    this.aim(l, e, tip.sub(this.pos[l]!).normalize());
  }

  /**
   * Bacağı hedefe uzatır ve dizi menteşe gibi büker: uyluk ile baldır, dizin baktığı düzlemde kalır.
   * limb yalnızca kemiği hedefe çevirir; diz kalçaya göre döndüğünde bacak kendi ekseninde burkulur.
   * pitch: ayak ucunun yere eğimi (+ aşağı), out: dizin baktığı yönden dışa açıklık. Ayağın yönü döner.
   */
  leg(side: 'L' | 'R', target: Vector3, pole: Vector3, pitch = 0, out = 0.08): void {
    const [u, l, f, t] = ['upperLeg', 'lowerLeg', 'foot', 'toe'].map((n) => Rig.id(n + side)) as [number, number, number, number];
    this.limb('leg', side, target, pole);
    const [hip, knee, ankle] = [this.pos[u]!, this.pos[l]!, this.pos[f]!].map((p) => p.clone()) as [Vector3, Vector3, Vector3];
    const line = ankle.clone().sub(hip).normalize();
    const front = pole.clone().addScaledVector(line, -pole.dot(line)).normalize();
    // Menteşenin ekseni: bacak düzleminin dikmesi
    const axis = front.clone().cross(line).normalize();
    for (const [bone, child, a, b] of [[u, l, hip, knee], [l, f, knee, ankle]] as const) {
      const up = a.clone().sub(b).normalize();
      this.setWorld(bone, _q.setFromRotationMatrix(_m.makeBasis(axis, up, _c.crossVectors(axis, up))));
      this.fk(bone);
      this.aim(bone, child, up.negate());
    }
    this.local[t]!.identity();
    // Diz yukarı ya da yere bakarken ayağın yönü yine bacağın düzleminden gelir
    const yaw = Math.atan2(-axis.z, axis.x) + (side === 'L' ? out : -out);
    this.setWorld(f, _q.setFromAxisAngle(_a.set(0, 1, 0), yaw).multiply(_p2.setFromAxisAngle(_b.set(1, 0, 0), pitch)));
    this.fk(f);
  }

  /**
   * Omuz kolla birlikte çalışır: kol inince düşer, kalkınca yükselir, öne uzanınca öne gelir.
   * Kliplerde omuz kemiği hiç oynamaz; duruşun omuza verdiği dönüş bunun üstüne eklenir. El ve dirseğin yönü yerinde kalır.
   */
  private shoulders(): void {
    this.fk();
    const chest = this.world[Rig.id('upperChest')]!;
    for (const s of ['L', 'R'] as const) {
      const [sh, up, fore, hand] = ['shoulder', 'upperArm', 'foreArm', 'hand'].map((n) => Rig.id(n + s)) as [number, number, number, number];
      const g = s === 'L' ? 1 : -1;
      const dir = this.pos[fore]!.clone().sub(this.pos[up]!).normalize().applyQuaternion(_p2.copy(chest).invert());
      const goal = this.pos[hand]!.clone();
      const turn = this.world[hand]!.clone();
      const arm = this.world[up]!.clone();
      const pole = this.pos[fore]!.clone().addScaledVector(goal, -0.5).addScaledVector(this.pos[up]!, -0.5);
      const extra = this.local[sh]!.clone();
      const rise = dir.y < 0 ? 0.1 - 0.19 * dir.y * dir.y : 0.1 + 0.3 * dir.y;
      const swing = 0.16 * Math.max(-0.4, dir.z);
      this.setWorld(sh, new Quaternion().setFromAxisAngle(_a.set(0, 0, 1), g * rise).premultiply(_q.setFromAxisAngle(_b.set(0, 1, 0), -g * swing)).premultiply(chest).multiply(extra));
      this.fk(sh);
      this.setWorld(up, arm);
      this.fk(up);
      this.limb('arm', s, goal, pole.normalize());
      this.setWorld(hand, turn);
      this.fk(hand);
    }
  }

  apply(): void {
    // Omuzun payı yalnızca kemiklere yazılır; duruşun kendisi değişmez
    const keep = ARMS.map((i) => this.local[i]!.clone());
    this.shoulders();
    this.bones.forEach((b, i) => {
      b.quaternion.copy(this.local[i]!);
      if (i === 0) b.position.copy(this.root);
    });
    ARMS.forEach((i, k) => this.local[i]!.copy(keep[k]!));
  }
}
