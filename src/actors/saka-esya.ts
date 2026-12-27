import {
  CanvasTexture, CircleGeometry, ConeGeometry, CylinderGeometry, DoubleSide, Group, Matrix4, type Mesh, MeshStandardMaterial, Sprite, SpriteMaterial, SphereGeometry, TorusGeometry, Vector3, type Object3D,
} from 'three';
import { clamp, lerp, smooth } from '../physics/vec';
import { bump } from './moves';
import { add, box, fuse, light, paint, puff, screen, TAU, write, type Bone, type Prop } from './parca';
import { FLASHES, KICKOFF, PARCEL, PINNED, PINS, POPOFF, POST, PUNCH, road, SCANS, SERVE, SLAM, SLIP, TILES, WHACK, type Joke } from './saka';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const FWD = V(0, 0, 1);
type Side = 'L' | 'R';
type Update = Prop['update'];
/** Sahnenin eşyasını kuran işlev; döndürdüğü her karede çağrılır */
const prop = (build: (root: Group) => Update) => (): Prop => {
  const root = new Group();
  return { root, update: build(root) };
};
const group = (to: Object3D, x = 0, y = 0, z = 0): Group => {
  const g = new Group();
  g.position.set(x, y, z);
  to.add(g);
  return g;
};
const tube = (to: Object3D, r0: number, r1: number, h: number, color: string, x = 0, y = 0, z = 0, rough = 0.5, metal = 0): Mesh => add(to, new CylinderGeometry(r0, r1, h, 18), paint(color, rough, metal), x, y, z);
const ball = (to: Object3D, r: number, color: string, x = 0, y = 0, z = 0): Mesh => add(to, new SphereGeometry(r, r < 0.05 ? 10 : 18, r < 0.05 ? 7 : 12), paint(color, 0.5, 0, 0.08), x, y, z);
/** Futbol topu: beyaz, siyah benekli */
function football(to: Object3D, r = 0.11): Group {
  const g = group(to);
  ball(g, r, '#f7f8fb');
  for (const [x, y, z] of [[0, 1, 0.3], [0.9, 0.2, 0.5], [-0.8, 0.4, 0.6], [0.1, -0.2, 1], [0.5, 0.3, -0.9], [-0.7, -0.4, -0.7], [0.2, -1, 0.1]] as const) {
    const p = add(g, new CircleGeometry(r * 0.38, 5), paint('#181b22', 0.6), 0, 0, 0, false);
    p.position.set(x, y, z).setLength(r * 0.965);
    p.lookAt(p.position.clone().multiplyScalar(2));
  }
  return fuse(g);
}
/** Yazılı levha; satırlar yüksekliğe eşit dağılır */
const plate = (to: Object3D, w: number, h: number, bg: string, lines: [text: string, color: string, size?: number][], x = 0, y = 0, z = 0): Mesh => {
  const s = screen(w, h, Math.min(420, 700 / w), (g, W, H) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    lines.forEach(([t, c, k = 1], i) => write(g, t, W / 2, (H * (i + 0.53)) / lines.length, (H / lines.length) * 0.78 * k, W * 0.92, c));
  }, 0.22);
  s.position.set(x, y, z);
  to.add(s);
  return s;
};
const show = (o: Object3D, on: number | boolean): void => {
  o.visible = Number(on) > 0.001;
  if (o.visible) o.scale.setScalar(Number(on));
};

const local = (root: Object3D, b: Bone, bone: string, off?: Vector3) => root.worldToLocal(b(bone, off));
/** Avucun ortası */
function palm(root: Object3D, b: Bone, s: Side): Vector3 {
  const h = local(root, b, 'hand' + s);
  return h.addScaledVector(h.clone().sub(local(root, b, 'foreArm' + s)).normalize(), 0.09);
}
const m4 = new Matrix4();
/** Eşyayı kemiğe takar: kemikle birlikte döner */
function stick(o: Object3D, root: Object3D, b: Bone, bone: string, off = V(0, 0, 0)): void {
  const at = local(root, b, bone, off);
  const x = local(root, b, bone, off.clone().add(V(0.1, 0, 0))).sub(at).normalize();
  const z = local(root, b, bone, off.clone().add(V(0, 0, 0.1))).sub(at).normalize();
  o.position.copy(at);
  o.quaternion.setFromRotationMatrix(m4.makeBasis(x, z.clone().cross(x), z));
}
/** Gövdenin baktığı yön */
const facing = (root: Object3D, b: Bone): number => {
  const f = local(root, b, 'hips', V(0, 0, 0.2)).sub(local(root, b, 'hips'));
  return Math.atan2(f.x, f.z);
};
/** Eşyayı avuca koyar; dik durur, gövdenin baktığı yöne döner */
function hold(o: Object3D, root: Object3D, b: Bone, s: Side): void {
  o.position.copy(palm(root, b, s));
  o.rotation.set(0, facing(root, b), 0);
}
const between = (root: Object3D, b: Bone): Vector3 => palm(root, b, 'L').lerp(palm(root, b, 'R'), 0.5);
/** Boyu 1 olan, z boyunca uzanan eşyayı iki nokta arasına gerer */
function span(o: Object3D, a: Vector3, b: Vector3): void {
  o.position.copy(a);
  const d = b.clone().sub(a);
  o.scale.z = Math.max(0.01, d.length());
  o.quaternion.setFromUnitVectors(FWD, d.normalize());
}

const beads = (to: Object3D, color = '#c8452b'): Group => {
  const g = group(to);
  for (let i = 0; i < 17; i++) {
    const a = (i / 17) * TAU;
    ball(g, 0.017, color, 0.045 * Math.sin(a), -0.13 + 0.13 * Math.cos(a), 0);
  }
  tube(g, 0.012, 0.012, 0.05, '#e8c25a', 0, -0.29, 0, 0.3, 0.5);
  add(g, new ConeGeometry(0.022, 0.07, 10), paint(color, 0.8), 0, -0.34, 0);
  return fuse(g);
};
const flatCap = (to: Object3D, color: string): Group => {
  const g = group(to);
  add(g, new SphereGeometry(0.135, 20, 10, 0, TAU, 0, Math.PI / 2), paint(color, 0.9)).scale.set(1.02, 0.62, 1.16);
  const peak = tube(g, 0.105, 0.105, 0.014, color, 0, 0.004, 0.105, 0.9);
  peak.scale.set(1, 1, 0.8);
  return g;
};
const officer = (to: Object3D, top: string, band: string): Group => {
  const g = group(to);
  tube(g, 0.132, 0.132, 0.055, band, 0, 0.02, 0.01).scale.z = 1.14;
  tube(g, 0.175, 0.135, 0.06, top, 0, 0.075, 0.01).scale.z = 1.1;
  tube(g, 0.1, 0.1, 0.012, '#14161c', 0, 0.0, 0.11, 0.25).scale.z = 0.8;
  ball(g, 0.02, '#ffd34a', 0, 0.04, 0.155);
  return g;
};
/** Kafaya oturan şapka */
const crown = (o: Object3D, root: Object3D, b: Bone) => stick(o, root, b, 'head', V(0, 0.125, 0.01));
const glass = (to: Object3D): Group => {
  const g = group(to);
  tube(g, 0.06, 0.05, 0.01, '#f5f6fa', 0, 0, 0, 0.2);
  tube(g, 0.036, 0.028, 0.075, '#b5320f', 0, 0.045, 0, 0.12);
  tube(g, 0.041, 0.037, 0.03, '#f2d9cf', 0, 0.09, 0, 0.1);
  return g;
};
const specs = (to: Object3D, frame: string, lens: string): Group => {
  const g = group(to);
  for (const x of [-0.034, 0.034]) {
    add(g, new TorusGeometry(0.029, 0.0055, 8, 20), paint(frame, 0.4), x, 0, 0);
    add(g, new CircleGeometry(0.028, 18), paint(lens, 0.1), x, 0, 0.001, false);
    box(g, 0.005, 0.006, 0.11, frame, x * 2, 0.006, -0.055);
  }
  box(g, 0.016, 0.006, 0.006, frame, 0, 0.006, 0);
  return g;
};
const apron = (to: Object3D, color: string, text: string): Group => {
  const g = group(to);
  box(g, 0.34, 0.46, 0.012, color, 0, 0.02, 0.255, 0.9);
  tube(g, 0.2, 0.2, 0.035, '#f4f6fb', 0, 0.12, 0.045, 0.9).scale.z = 1.06;
  plate(g, 0.26, 0.09, color, [[text, '#ffffff']], 0, 0.0, 0.263);
  return g;
};
/** Korner bayrağı: esneyen parçalardan bir direk, tepesinde bez */
function corner(to: Object3D, x: number, z: number): { root: Group; bend: (a: number, dir: number, clock: number) => void } {
  const root = group(to, x, 0, z);
  const n = 8;
  const h = 1.6 / n;
  const turn = group(root);
  const parts: Group[] = [];
  let at: Object3D = turn;
  for (let i = 0; i < n; i++) {
    const p = group(at, 0, i ? h : 0, 0);
    tube(p, 0.018, 0.018, h * 1.04, i % 2 ? '#ffffff' : '#ffd21f', 0, h / 2, 0);
    parts.push(p);
    at = p;
  }
  const cloth = group(at, 0, h * 0.4, 0);
  const rag = add(cloth, new ConeGeometry(0.19, 0.42, 3), paint('#ff3b2f', 0.8, 0, 0.15));
  rag.rotation.z = -Math.PI / 2;
  rag.scale.z = 0.06;
  rag.position.x = 0.21;
  return {
    root,
    bend(a, dir, clock) {
      turn.rotation.y = dir;
      cloth.rotation.y = -dir + 0.3 * Math.sin(clock * 6);
      for (const p of parts) p.rotation.x = a / n;
    },
  };
}
const magnifier = (to: Object3D): Group => {
  const g = group(to);
  tube(g, 0.014, 0.017, 0.15, '#5a3218', 0, 0, 0, 0.5);
  add(g, new TorusGeometry(0.095, 0.013, 10, 28), paint('#d8a83a', 0.3, 0.6), 0, 0.17, 0);
  add(g, new CircleGeometry(0.092, 28), new MeshStandardMaterial({ color: '#bfe6ff', roughness: 0.05, transparent: true, opacity: 0.35, side: DoubleSide }), 0, 0.17, 0, false);
  return g;
};
const wheel = (to: Object3D, r: number): Group => {
  const g = group(to);
  add(g, new TorusGeometry(r, 0.016, 10, 28), paint('#15171d', 0.5));
  for (let i = 0; i < 3; i++) {
    const s = box(g, 0.02, r, 0.012, '#3a3f4b', 0, 0, 0);
    s.rotation.z = (i * TAU) / 3;
    s.position.set(-Math.sin(s.rotation.z) * r * 0.5, Math.cos(s.rotation.z) * r * 0.5, 0);
  }
  tube(g, 0.045, 0.045, 0.02, '#ffd21f').rotation.x = Math.PI / 2;
  return fuse(g);
};
const note = (to: Object3D): Group => {
  const g = group(to);
  plate(g, 0.17, 0.085, '#3fae63', [['9.15', '#eafff0']]);
  const back = plate(g, 0.17, 0.085, '#3fae63', [['9.15', '#eafff0']]);
  back.rotation.y = Math.PI;
  return g;
};
const letter = (to: Object3D, text: string, color: string): Sprite => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  write(g, text, 32, 34, 62, 60, color);
  const s = new Sprite(new SpriteMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false }));
  to.add(s);
  return s;
};
const smoke = (to: Object3D, color: string): Sprite => {
  const s = new Sprite(new SpriteMaterial({ map: puff(), color, transparent: true, depthWrite: false }));
  to.add(s);
  return s;
};

const dayi = prop((root) => {
  const t = beads(root);
  const cap = flatCap(root, '#5b5348');
  return (d, _c, { star }) => {
    crown(cap, root, star);
    hold(t, root, star, 'R');
    t.rotation.z = 0.35 * Math.sin(d * 9);
    show(t, d < 2.55 || d > 3.5);
  };
});

const cay = prop((root) => {
  // Katlanır sandalye açılır
  const seat = group(root);
  const legs = [group(seat, 0, 0.23, 0), group(seat, 0, 0.23, 0)];
  legs.forEach((g, i) => {
    for (const x of [-0.2, 0.2]) box(g, 0.025, 0.62, 0.025, '#c9ced8', x * (i ? 0.9 : 1), 0, 0, 0.3);
  });
  const pad = box(seat, 0.42, 0.03, 0.38, '#e23b3b', 0, 0.445, 0, 0.8);
  const back = box(seat, 0.42, 0.2, 0.025, '#e23b3b', 0, 0.82, -0.23, 0.8);
  for (const x of [-0.2, 0.2]) box(seat, 0.025, 0.45, 0.025, '#c9ced8', x, 0.66, -0.23, 0.3);
  const cup = glass(root);
  const pot = group(root, 0.62, 0, 0.12);
  box(pot, 0.34, 0.03, 0.34, '#8a5a32', 0, 0.42, 0);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) box(pot, 0.03, 0.42, 0.03, '#6b4324', 0.14 * x, 0.21, 0.14 * z);
  for (const [y, r] of [[0.52, 0.1], [0.67, 0.07]] as const) {
    tube(pot, r * 0.75, r, 0.15, '#dfe4ec', 0, y, 0, 0.15, 0.75);
    const spout = tube(pot, 0.012, 0.018, 0.12, '#dfe4ec', r + 0.03, y + 0.02, 0, 0.15, 0.75);
    spout.rotation.z = -0.7;
  }
  ball(pot, 0.018, '#15171d', 0, 0.76, 0);
  fuse(pot);
  return (d, _c, { star }) => {
    const k = smooth(-0.3, 0.1, d);
    const hips = local(root, star, 'hips');
    seat.rotation.y = 0.25;
    seat.position.set(hips.x, 0, hips.z);
    seat.scale.set(1, 1, lerp(0.15, 1, k));
    legs.forEach((g, i) => (g.rotation.x = (i ? -1 : 1) * 0.55));
    show(pad, k);
    show(back, k);
    hold(cup, root, star, 'R');
  };
});

const kargo = prop((root) => {
  const pack = group(root);
  const [w, h] = [0.4, 0.3];
  box(pack, w, 0.02, w, '#b98350', 0, -h / 2, 0, 0.9);
  for (const g of [-1, 1]) {
    box(pack, 0.02, h, w, '#c08a55', (g * w) / 2, 0, 0, 0.9);
    box(pack, w, h, 0.02, '#c08a55', 0, 0, (g * w) / 2, 0.9);
    const p = plate(pack, 0.34, 0.2, '#f6f1e6', [['9.15 KARGO', '#d1222f'], ['İÇİNDE GOL VAR', '#15171d', 0.8]], 0, 0, g * (w / 2 + 0.013));
    if (g < 0) p.rotation.y = Math.PI;
  }
  const lids = [-1, 1].map((g) => {
    const l = group(pack, (g * w) / 2, h / 2, 0);
    box(l, w / 2, 0.015, w, '#c99763', (-g * w) / 4, 0, 0, 0.9);
    return { l, g };
  });
  const b = football(root);
  const cap = flatCap(root, '#d1222f');
  const pad = group(root);
  box(pad, 0.2, 0.27, 0.012, '#7a4a26', 0, 0, 0);
  plate(pad, 0.17, 0.21, '#ffffff', [['TESLİM', '#15171d'], ['1 GOL', '#d1222f'], ['İMZA', '#15171d', 0.8]], 0, -0.01, 0.008);
  const pen = tube(root, 0.008, 0.008, 0.15, '#2255dd');
  return (d, _c, { star, guest }) => {
    if (!guest) return;
    const given = smooth(PARCEL.give, PARCEL.give + 0.25, d);
    const mine = between(root, star);
    if (d > PARCEL.sign - 0.2 && d < 2.05) mine.copy(palm(root, star, 'L')).add(V(0.08, 0, -0.08));
    pack.position.copy(mine).lerp(between(root, guest), given);
    pack.rotation.y = lerp(facing(root, star), facing(root, guest), given);
    const shut = smooth(PARCEL.shut - 0.25, PARCEL.shut, d);
    for (const { l, g } of lids) l.rotation.z = g * (1 - shut) * -2.1;
    const drop = clamp(d / 0.35, 0, 1);
    b.position.copy(pack.position).add(V(0, lerp(1.1, -0.02, drop * drop), 0));
    b.visible = d > -0.2 && d < PARCEL.shut + 0.05;
    crown(cap, root, star);
    const sign = d > PARCEL.sign - 0.15 && d < 2;
    pad.visible = pen.visible = sign;
    hold(pad, root, star, 'R');
    pad.position.y += 0.05;
    pad.rotation.set(-0.4, facing(root, guest) + Math.PI, 0, 'YXZ');
    pen.position.copy(palm(root, guest, 'R'));
    pen.rotation.set(0.5, 0, 0.5);
  };
});

const kasiyer = prop((root) => {
  const desk = group(root, 0, 0, 0.56);
  box(desk, 1.5, 0.9, 0.5, '#d7dce6', 0, 0.45, 0);
  box(desk, 1.56, 0.05, 0.56, '#2b303b', 0, 0.925, 0, 0.4);
  plate(desk, 1.3, 0.3, '#d1222f', [['KASA 9 - GOL REYONU', '#ffffff']], 0, 0.62, 0.255);
  box(desk, 0.5, 0.012, 0.42, '#15171d', 0, 0.955, 0, 0.7);
  const post = group(desk, -0.6, 0.95, -0.05);
  box(post, 0.05, 0.36, 0.05, '#2b303b', 0, 0.18, 0);
  let total = 0;
  const price = screen(0.4, 0.24, 420, (g, w, h) => {
    g.fillStyle = '#0c1a10';
    g.fillRect(0, 0, w, h);
    write(g, `${total} GOL`, w / 2, h * 0.32, h * 0.42, w * 0.9, '#8dff9a');
    write(g, `${total * 915},00`, w / 2, h * 0.75, h * 0.34, w * 0.9, '#d8ff3e');
  }, 0.9);
  price.position.set(0, 0.42, 0.04);
  post.add(price);
  const beam = add(desk, new ConeGeometry(0.16, 0.34, 4, 1, true), light('#ff2a3a', 0.5), 0, 1.1, 0, false);
  const b = football(root);
  const slip = plate(root, 0.12, 0.42, '#ffffff', [['GOL', '#15171d'], ['GOL', '#15171d'], ['GOL', '#15171d'], ['POŞET: 0', '#d1222f'], ['İYİ GÜNLER', '#15171d']]);
  (slip.material as MeshStandardMaterial).side = DoubleSide;
  return (d, _c, { star }) => {
    const now = SCANS.filter((t) => d > t).length;
    if (now !== total) {
      total = now;
      price.redraw();
    }
    const near = Math.max(...SCANS.map((t) => bump(t - 0.12, t + 0.14, d)));
    beam.visible = near > 0;
    (beam.material as MeshStandardMaterial).opacity = 0.6 * near;
    const mid = between(root, star);
    b.position.set(mid.x, 1.06, 0.56);
    b.rotation.z = -mid.x * 9;
    b.visible = d < 2.55;
    slip.visible = d > 2.65;
    slip.position.copy(palm(root, star, 'R')).add(V(0, -0.15, 0.03));
    slip.scale.y = smooth(2.6, 2.95, d);
  };
});

const uyku = prop((root) => {
  const pillow = add(root, new SphereGeometry(0.24, 24, 14), paint('#f4f6ff', 0.95));
  pillow.scale.set(1.25, 0.34, 0.85);
  const z = ['Z', 'Z', 'Z', 'Z'].map((t) => letter(root, t, '#d8f0ff'));
  const rest = V(0, 0, 0);
  return (d, clock, { star }) => {
    const down = smooth(0.35, 0.75, d);
    if (d < 0.95 || rest.lengthSq() === 0) rest.copy(local(root, star, 'head')).setY(0.07);
    pillow.position.copy(between(root, star)).lerp(rest, down);
    pillow.rotation.y = 1.15;
    z.forEach((s, i) => {
      const k = ((d - 1) / 1.6 + i / z.length) % 1;
      s.visible = d > 1 + (i % 2) * 0.3 && d < 3.3 && k > 0;
      s.position.set(rest.x + 0.1 + 0.35 * k + 0.05 * Math.sin(clock * 3 + i), 0.35 + 1.1 * k, rest.z + 0.1);
      s.scale.setScalar(0.12 + 0.24 * k);
      s.material.opacity = Math.min(1, 6 * k) * (1 - k);
    });
  };
});

const tavuk = prop((root) => {
  const head = group(root);
  for (const [z, r] of [[0.075, 0.032], [0.02, 0.042], [-0.045, 0.034]] as const) ball(head, r, '#e5202c', 0, 0.135, z).scale.x = 0.45;
  const beak = add(head, new ConeGeometry(0.03, 0.09, 4), paint('#ffae1a', 0.5, 0, 0.1), 0, -0.07, 0.16);
  beak.rotation.x = Math.PI / 2;
  const egg = ball(root, 0.09, '#fff3df');
  const down = Array.from({ length: 10 }, () => smoke(root, '#ffffff'));
  return (d, _c, { star }) => {
    stick(head, root, star, 'head', V(0, 0.11, 0));
    egg.visible = d > 3.32;
    egg.scale.set(1, 1.3, 1);
    egg.position.set(0, 0.115 + 0.12 * bump(3.35, 3.6, d), 0.12);
    egg.rotation.z = 0.25 * Math.sin(d * 14) * (1 - smooth(3.4, 4.2, d));
    // Yumurtlarken uçuşan tüyler
    down.forEach((s, i) => {
      const k = (d - 3.3 - i * 0.02) / 1;
      s.visible = k > 0 && k < 1;
      s.position.set(0.7 * k * Math.sin(i * 2.4), 0.5 + 0.5 * Math.sin(k * 3) + 0.05 * i, 0.7 * k * Math.cos(i * 2.4));
      s.scale.setScalar(0.12);
      s.material.opacity = 1 - k;
    });
  };
});

const emekle = prop((root) => {
  const flag = corner(root, 1.24, 0.2);
  const dummy = group(root);
  tube(dummy, 0.035, 0.035, 0.012, '#ffffff', 0, 0, 0, 0.3).rotation.x = Math.PI / 2;
  add(dummy, new TorusGeometry(0.024, 0.006, 8, 16), paint('#ff7ab8', 0.4), 0, -0.012, 0.022);
  return (d, clock, { star }) => {
    flag.bend(0.12 * smooth(2.4, 2.8, d) * Math.sin(d * 9), -1, clock);
    stick(dummy, root, star, 'head', V(0, 0.022, 0.125));
  };
});

const damat = prop((root) => {
  const mirror = group(root);
  add(mirror, new TorusGeometry(0.1, 0.014, 10, 28), paint('#e0b34a', 0.3, 0.6), 0, 0.14, 0);
  add(mirror, new CircleGeometry(0.098, 28), new MeshStandardMaterial({ color: '#dff2ff', roughness: 0.04, metalness: 0.9, side: DoubleSide }), 0, 0.14, 0);
  tube(mirror, 0.013, 0.016, 0.13, '#e0b34a', 0, -0.02, 0, 0.3, 0.6);
  const comb = group(root);
  box(comb, 0.17, 0.022, 0.008, '#15171d', 0, 0, 0);
  for (let i = 0; i < 12; i++) box(comb, 0.006, 0.035, 0.006, '#15171d', -0.077 + i * 0.014, -0.025, 0);
  fuse(comb);
  const tie = group(root);
  for (const g of [-1, 1]) {
    const c = add(tie, new ConeGeometry(0.045, 0.08, 4), paint('#c4122f', 0.6), g * 0.04, 0, 0);
    c.rotation.z = (g * Math.PI) / 2;
    c.scale.z = 0.4;
  }
  ball(tie, 0.016, '#8d0c20');
  const scent = group(root);
  tube(scent, 0.035, 0.035, 0.14, '#ffe27a', 0, 0, 0, 0.1);
  tube(scent, 0.014, 0.014, 0.05, '#ffffff', 0, 0.09, 0);
  const mist = [0.9, 1.5, 2.1].flatMap((t) => [0, 1, 2].map((i) => ({ t: t + i * 0.05, i, s: smoke(root, '#eafaff') })));
  return (d, _c, { star, mates }) => {
    hold(mirror, root, star, 'L');
    mirror.rotation.y += 0.7;
    show(mirror, d < 3.5);
    comb.position.copy(palm(root, star, 'R'));
    comb.rotation.set(0.2, 0.3, 0.2);
    comb.visible = d < 2.7;
    stick(tie, root, star, 'neck', V(0, 0.0, 0.105));
    const m = mates[0];
    scent.visible = !!m && d < 3.5;
    if (!m) return;
    hold(scent, root, m, 'R');
    const from = scent.position.clone().add(V(0, 0.1, 0));
    const to = local(root, star, 'head');
    for (const { t, i, s } of mist) {
      const k = (d - t) / 0.6;
      s.visible = k > 0 && k < 1;
      s.position.copy(from).lerp(to, 0.3 + 0.6 * k).add(V(0, 0.06 * i, 0.08));
      s.scale.setScalar(0.12 + 0.3 * k);
      s.material.opacity = 0.7 * (1 - k);
    }
  };
});

const metre = prop((root) => {
  const tape = group(root);
  box(tape, 0.004, 0.06, 1, '#ffd21f', 0, 0, 0.5, 0.5);
  const reel = group(root);
  tube(reel, 0.06, 0.06, 0.05, '#ff7a1a').rotation.x = Math.PI / 2;
  const sign = group(root);
  plate(sign, 0.95, 0.42, '#15171d', [['7,32 METRE', '#ffd21f'], ['KALECİYE 2 BEDEN BÜYÜK', '#ffffff', 0.72]]);
  return (d, _c, { star, mates }) => {
    const at = palm(root, star, 'R');
    reel.position.copy(at);
    const m = mates[0];
    tape.visible = !!m && d < 3.4;
    if (m) span(tape, palm(root, m, 'R'), at);
    show(sign, smooth(1.95, 2.15, d));
    sign.position.set(1.95, 1.92, -0.35);
  };
});

const gozluk = prop((root) => {
  const own = specs(root, '#d1222f', '#e8f6ff');
  own.scale.setScalar(1.5);
  const chart = group(root, 0.68, 0, -0.12);
  tube(chart, 0.015, 0.015, 1.2, '#c9ced8', 0, 0.6, -0.02);
  tube(chart, 0.14, 0.14, 0.02, '#c9ced8', 0, 0.01, -0.02);
  plate(chart, 0.5, 0.78, '#ffffff', [['TOP', '#15171d'], ['KALE', '#15171d', 0.8], ['DOKSAN', '#15171d', 0.62], ['AĞLARDA', '#15171d', 0.45]], 0, 1.35, 0);
  return (d, _c, { star, guest }) => {
    if (!guest) return;
    if (d > 1.55) stick(own, root, guest, 'head', V(0, 0.083, 0.128));
    else if (d > 1.15) {
      hold(own, root, guest, 'R');
      own.position.lerp(local(root, guest, 'head', V(0, 0.083, 0.128)), smooth(1.35, 1.55, d));
    } else hold(own, root, star, 'R');
  };
});

const dedektif = prop((root) => {
  const g = magnifier(root);
  const hat = group(root);
  tube(hat, 0.23, 0.23, 0.012, '#7a5a3a', 0, 0.01, 0, 0.9).scale.z = 1.1;
  tube(hat, 0.115, 0.138, 0.12, '#7a5a3a', 0, 0.065, 0, 0.9).scale.z = 1.14;
  tube(hat, 0.14, 0.14, 0.03, '#2b2018', 0, 0.025, 0, 0.9).scale.z = 1.14;
  // Savunmanın ayak izleri
  for (let i = 0; i < 7; i++) {
    const p = add(root, new CircleGeometry(0.09, 16), new MeshStandardMaterial({ color: '#0c2f16', roughness: 1, transparent: true, opacity: 0.75, polygonOffset: true, polygonOffsetFactor: -4 }), 0.25 + 0.24 * i, 0.035, 0.45 + 0.2 * i + (i % 2 ? 0.1 : -0.1), false);
    p.rotation.set(-Math.PI / 2, 0, -0.85);
    p.scale.set(0.55, 1.35, 1);
  }
  const sign = group(root, 1.5, 0, -0.35);
  tube(sign, 0.02, 0.02, 1.2, '#6b4324', 0, 0.6, -0.02);
  plate(sign, 0.72, 0.62, '#f2e3bd', [['ARANIYOR', '#8d1a12'], ['RAKİP', '#2b2018'], ['SAVUNMA', '#2b2018']], 0, 1.35, 0);
  return (_d, _c, { star }) => {
    crown(hat, root, star);
    hold(g, root, star, 'R');
  };
});

const trafik = prop((root) => {
  const cap = officer(root, '#ffffff', '#1b2f7a');
  const sign = group(root, 1.55, 0, 0.1);
  tube(sign, 0.025, 0.025, 1.5, '#c9ced8', 0, 0.75, -0.02);
  plate(sign, 0.95, 0.36, '#1557c0', [['SANTRA ➜', '#ffffff']], 0, 1.5, 0);
  const vest = group(root);
  for (const x of [-0.1, 0.1]) box(vest, 0.05, 0.36, 0.01, '#d8ff3e', x, -0.13, 0.212);
  box(vest, 0.3, 0.05, 0.01, '#d8ff3e', 0, -0.2, 0.218);
  const w = group(root);
  ball(w, 0.02, '#e5202c');
  box(w, 0.018, 0.018, 0.05, '#e5202c', 0, 0, -0.02);
  return (d, _c, { star }) => {
    crown(cap, root, star);
    stick(vest, root, star, 'upperChest');
    stick(w, root, star, 'head', V(0, 0.02, 0.15));
    w.visible = d < 3.5;
  };
});

const garson = prop((root) => {
  const tray = group(root);
  tube(tray, 0.23, 0.2, 0.02, '#cfd5e0', 0, 0.02, 0, 0.15, 0.8);
  const b = football(tray);
  b.position.y = 0.14;
  const dome = group(root);
  add(dome, new SphereGeometry(0.19, 28, 12, 0, TAU, 0, Math.PI / 2), paint('#dfe4ec', 0.12, 0.85));
  ball(dome, 0.022, '#e0b34a', 0, 0.205, 0);
  const tie = group(root);
  for (const g of [-1, 1]) {
    const c = add(tie, new ConeGeometry(0.045, 0.08, 4), paint('#15171d', 0.6), g * 0.04, 0, 0);
    c.rotation.z = (g * Math.PI) / 2;
    c.scale.z = 0.4;
  }
  const towel = box(root, 0.16, 0.32, 0.015, '#ffffff', 0, 0, 0, 0.95);
  return (d, _c, { star }) => {
    hold(tray, root, star, 'R');
    const off = smooth(1.8, 2, d);
    dome.position.copy(tray.position).add(V(0, 0.035, 0)).lerp(palm(root, star, 'L').add(V(0, -0.2, 0)), off);
    dome.rotation.z = -0.25 * off;
    stick(tie, root, star, 'neck', V(0, 0, 0.105));
    towel.position.copy(local(root, star, 'foreArmL').lerp(local(root, star, 'handL'), 0.6)).y -= 0.14;
    towel.rotation.y = facing(root, star);
  };
});

const temizlik = prop((root) => {
  const broom = group(root);
  const pole = tube(broom, 0.014, 0.014, 1, '#d9a35a', 0, 0, 0.5);
  pole.rotation.x = Math.PI / 2;
  const brush = group(root);
  box(brush, 0.42, 0.05, 0.07, '#d1222f', 0, 0.12, 0);
  for (let i = 0; i < 14; i++) box(brush, 0.016, 0.12, 0.05, '#f1d489', -0.195 + i * 0.03, 0.05, 0);
  fuse(brush);
  const sign = group(root, 0.75, 0, 0.75);
  for (const g of [-1, 1]) {
    const p = plate(sign, 0.36, 0.58, '#ffd21f', [['DİKKAT', '#15171d'], ['ISLAK', '#15171d', 0.9], ['KALE', '#15171d', 0.9]], 0, 0.29, g * 0.09);
    p.rotation.set(g * -0.3, g < 0 ? Math.PI : 0, 0, 'YXZ');
  }
  const dust = Array.from({ length: 8 }, () => smoke(root, '#d9d2b8'));
  return (d, _c, { star }) => {
    const a = palm(root, star, 'R');
    const b = palm(root, star, 'L');
    const dir = b.clone().sub(a).normalize();
    // Süpürürken iki elin doğrultusu, bitince dik
    dir.lerp(V(0.1, -1, 0.15), smooth(2.7, 2.95, d)).normalize();
    if (dir.y > -0.35) dir.setY(-0.35).normalize();
    const end = a.clone().addScaledVector(dir, (a.y - 0.13) / -dir.y);
    span(broom, a.clone().addScaledVector(dir, -0.25), end);
    brush.position.copy(end).setY(0);
    brush.rotation.y = facing(root, star);
    dust.forEach((s, i) => {
      const k = (d * 1.4 + i / dust.length) % 1;
      s.visible = d > 0.1 && d < 2.8;
      s.position.set(end.x + 0.5 * k * Math.sin(i * 2.4), 0.1 + 0.3 * k, end.z + 0.4 * k);
      s.scale.setScalar(0.2 + 0.4 * k);
      s.material.opacity = 0.45 * (1 - k);
    });
  };
});

const ogretmen = prop((root) => {
  const g = group(root, 0.98, 0, -0.08);
  let k = 0;
  const board = screen(1.4, 0.9, 400, (c, w, h) => {
    c.fillStyle = '#14492f';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#f2f7f0';
    c.lineWidth = 6;
    write(c, 'DERS 1: GOL', w * 0.28, h * 0.12, h * 0.15, w * 0.5, '#f2f7f0');
    c.strokeRect(w * 0.6, h * 0.2, w * 0.33, h * 0.36);
    // Baraj ve top
    for (let i = 0; i < 4; i++) c.strokeRect(w * (0.36 + 0.045 * i), h * 0.5, w * 0.032, h * 0.26);
    c.beginPath();
    c.arc(w * 0.12, h * 0.82, h * 0.045, 0, TAU);
    c.stroke();
    c.strokeStyle = '#ffd21f';
    c.lineWidth = 9;
    c.setLineDash([22, 15]);
    c.beginPath();
    for (let i = 0; i <= 40 * k; i++) {
      const t = i / 40;
      const [x, y] = [w * (0.14 + 0.52 * t + 0.1 * Math.sin(Math.PI * t)), h * (0.8 - 0.5 * t - 0.36 * Math.sin(Math.PI * t))];
      if (i) c.lineTo(x, y);
      else c.moveTo(x, y);
    }
    c.stroke();
    c.setLineDash([]);
    if (k >= 1) write(c, 'KALECİ YANLIŞ KÖŞEDE', w * 0.64, h * 0.89, h * 0.11, w * 0.62, '#ff9d8a');
  }, 0.35);
  board.position.set(0, 1.5, 0.03);
  g.add(board);
  box(g, 1.5, 1, 0.04, '#8a5a32', 0, 1.5, 0, 0.8);
  for (const x of [-0.6, 0.6]) box(g, 0.05, 1.05, 0.05, '#6b4324', x, 0.52, -0.02);
  const chalk = tube(root, 0.012, 0.012, 0.08, '#ffffff');
  const own = specs(root, '#2b2018', '#e8f6ff');
  return (d, _c, { star }) => {
    const now = Math.round(40 * smooth(0.2, 2.2, d)) / 40;
    if (now !== k) {
      k = now;
      board.redraw();
    }
    chalk.position.copy(palm(root, star, 'L'));
    stick(own, root, star, 'head', V(0, 0.083, 0.128));
  };
});

const foto = prop((root) => {
  const c = group(root);
  box(c, 0.17, 0.11, 0.06, '#22252d', 0, 0, 0, 0.5);
  tube(c, 0.045, 0.045, 0.09, '#3a3f4b', 0, 0, 0.06, 0.3).rotation.x = Math.PI / 2;
  box(c, 0.07, 0.045, 0.04, '#e9edf5', 0, 0.08, 0.01, 0.2);
  const flash = new Sprite(new SpriteMaterial({ map: puff(), color: '#ffffff', transparent: true, depthWrite: false }));
  flash.material.color.multiplyScalar(4);
  root.add(flash);
  // Çekilen kareler yere düşer
  const shots = FLASHES.map((t, i) => ({ t, i, o: plate(root, 0.24, 0.28, '#ffffff', [[':(', '#2255dd', 1.1], ['KALECİ', '#15171d', 0.35]]) }));
  shots.forEach(({ o }) => ((o.material as MeshStandardMaterial).side = DoubleSide));
  return (d, _c, { star }) => {
    const work = d < 3;
    if (work) stick(c, root, star, 'head', V(0, 0.08, 0.2));
    else hold(c, root, star, 'R');
    const f = Math.max(...FLASHES.map((t) => bump(t - 0.01, t + 0.14, d)));
    flash.visible = f > 0;
    flash.scale.setScalar(1.3 * f);
    flash.position.copy(c.position).add(V(0.12, 0.1, 0.05));
    for (const { t, i, o } of shots) {
      const k = clamp((d - t - 0.1) / 0.5, 0, 1);
      o.visible = k > 0;
      o.position.set(0.3 + 0.28 * i * k, lerp(1.35, 0.045, k * k), 0.45 + 0.3 * k + 0.12 * (i % 2));
      o.rotation.set(-1.45 * k, 0, 0.5 * (i - 1) + 3 * (1 - k));
    }
  };
});

const kapici = prop((root) => {
  const W = 1.5;
  const H = 2;
  const door = group(root, POST.x, 0, POST.z + 0.06);
  const hole = 0.57;
  // Kalecinin baktığı pencere
  for (const [w, h, x, y] of [[0.28, H, 0.14, H / 2], [W - 0.86, H, 0.86 + (W - 0.86) / 2, H / 2], [0.58, 1.3, hole, 0.65], [0.58, 0.14, hole, H - 0.07]] as const) box(door, w, h, 0.05, '#8a4b22', x, y, 0, 0.6);
  add(door, new TorusGeometry(0.02, 0.012, 8, 16), paint('#e0b34a', 0.3, 0.7), W - 0.16, 1.12, 0.05);
  box(door, 0.05, 0.12, 0.02, '#e0b34a', W - 0.16, 1.08, 0.035, 0.3);
  plate(door, 0.54, 0.26, '#d1222f', [['KAPALIYIZ', '#ffffff'], ['YARIN GELİN', '#ffe08a', 0.7]], 1.16, 1.5, 0.03);
  const key = group(root);
  add(key, new TorusGeometry(0.035, 0.009, 8, 18), paint('#ffd34a', 0.25, 0.7), 0, 0, 0);
  box(key, 0.012, 0.11, 0.01, '#ffd34a', 0, -0.085, 0, 0.3);
  box(key, 0.035, 0.012, 0.01, '#ffd34a', 0.018, -0.12, 0, 0.3);
  return (d, clock, { star }) => {
    show(door, smooth(-0.6, -0.4, d));
    door.rotation.y = -1.25 * (1 - smooth(0.1, 0.8, d)) + 0.012 * Math.sin(clock * 40) * (d > 1.4 && Math.sin(d * 9) > 0.7 ? 1 : 0);
    key.visible = d > 0.9;
    hold(key, root, star, 'R');
    key.rotation.z = 0.4 * Math.sin(d * 16) * smooth(2.4, 2.6, d);
  };
});

const atm = prop((root) => {
  const g = group(root);
  box(g, 0.78, 0.26, 0.4, '#1557c0', 0, 1.98, 0);
  plate(g, 0.72, 0.2, '#1557c0', [['KALECİMATİK', '#ffffff']], 0, 1.98, 0.205);
  for (const x of [-0.42, 0.42]) box(g, 0.08, 2.1, 0.4, '#1b2f7a', x, 1.05, 0);
  box(g, 0.78, 0.62, 0.05, '#1b2f7a', 0, 0.36, 0.2);
  let typed = -1;
  const s = screen(0.42, 0.25, 500, (c, w, h) => {
    c.fillStyle = '#0b2a4a';
    c.fillRect(0, 0, w, h);
    write(c, typed < 4 ? 'ŞİFRENİZ' : 'BAKİYE', w / 2, h * 0.3, h * 0.32, w * 0.9, '#bfe6ff');
    write(c, typed < 4 ? '*'.repeat(Math.max(0, typed)) || '_' : 'BİTMEZ GOL', w / 2, h * 0.72, h * 0.36, w * 0.9, '#d8ff3e');
  }, 0.9);
  root.add(s);
  const fly = Array.from({ length: 12 }, () => note(root));
  const fan = Array.from({ length: 5 }, () => note(root));
  return (d, _c, { star, guest }) => {
    if (!guest) return;
    const at = local(root, guest, 'hips');
    g.position.set(at.x, 0, at.z);
    g.rotation.y = -0.35;
    stick(s, root, guest, 'upperChest', V(0, -0.06, 0.17));
    const n = PINS.filter((t) => d > t).length;
    if (n !== typed) {
      typed = n;
      s.redraw();
    }
    const mine = between(root, star);
    const from = s.position.clone().add(V(0, -0.2, 0.05));
    fly.forEach((o, i) => {
      const k = (d - 1.8 - i * 0.12) / 0.45;
      o.visible = k > 0 && k < 1;
      o.position.copy(from).lerp(mine, clamp(k, 0, 1)).add(V(0, 0.25 * Math.sin(Math.PI * clamp(k, 0, 1)), 0.05 * Math.sin(i * 5)));
      o.rotation.set(k * 3 + i, k * 4, i);
    });
    fan.forEach((o, i) => {
      show(o, smooth(2.1 + i * 0.15, 2.25 + i * 0.15, d));
      o.position.copy(mine).add(V((i - 2) * 0.055, 0.05 - 0.012 * Math.abs(i - 2), 0.03 + i * 0.003));
      o.rotation.set(-0.2, 0.2, (2 - i) * 0.3 + Math.PI / 2);
    });
  };
});

const ankara = prop((root) => {
  const pairs = [0, 1, 2, 3, 4].flatMap((who) => (['L', 'R'] as const).map((s) => {
    const g = group(root);
    g.scale.setScalar(1.4);
    const two = [-1, 1].map((k) => {
      const p = group(g);
      tube(p, 0.008, 0.01, 0.16, '#d9a35a', 0, 0.03, k * 0.012);
      add(p, new SphereGeometry(0.032, 12, 8), paint('#d9a35a', 0.5), 0, 0.13, k * 0.018).scale.set(1, 1.25, 0.45);
      return fuse(p);
    });
    return { who, s, g, two };
  }));
  return (d, _c, { star, mates }) => {
    for (const { who, s, g, two } of pairs) {
      const b = who ? mates[who - 1] : star;
      g.visible = !!b;
      if (!b) continue;
      hold(g, root, b, s);
      g.rotation.z = s === 'L' ? -0.5 : 0.5;
      const open = 0.16 * Math.abs(Math.sin((d / 0.18) * Math.PI));
      two.forEach((p, i) => (p.rotation.x = (i ? 1 : -1) * open));
    }
  };
});

const cayci = prop((root) => {
  const a = apron(root, '#1f8f4a', '9.15 ÇAY OCAĞI');
  const tray = group(root);
  tube(tray, 0.17, 0.16, 0.014, '#cfd5e0', 0, 0, 0, 0.15, 0.8);
  for (let i = 0; i < 3; i++) {
    const w = add(tray, new CylinderGeometry(0.004, 0.004, 0.4, 6), paint('#cfd5e0', 0.2, 0.8), 0.08 * Math.cos((i * TAU) / 3), 0.19, 0.08 * Math.sin((i * TAU) / 3));
    w.rotation.set(-0.4 * Math.sin((i * TAU) / 3), 0, 0.4 * Math.cos((i * TAU) / 3));
  }
  const cups = SERVE.map(() => glass(root));
  return (d, _c, { star, mates }) => {
    stick(a, root, star, 'hips');
    hold(tray, root, star, 'R');
    // Tepsi, parmağa asılı askısından sarkar
    tray.position.y -= 0.36;
    cups.forEach((c, i) => {
      const home = tray.position.clone().add(V(0.09 * Math.cos((i * TAU) / 3 + 0.5), 0.015, 0.09 * Math.sin((i * TAU) / 3 + 0.5)));
      const m = mates[i];
      const k = smooth(SERVE[i]! - 0.1, SERVE[i]! + 0.12, d);
      c.position.copy(m ? home.lerp(palm(root, m, 'R'), k) : home);
    });
  };
});

const konvoy = prop((root) => {
  const cars = ['#ffffff', '#e23b3b', '#2f7de1', '#ffd21f', '#22a861'].map((color, who) => {
    const c = group(root);
    box(c, 0.78, 0.26, 1.24, color, 0, 0.72, 0, 0.3);
    box(c, 0.72, 0.1, 0.5, color, 0, 0.88, 0.32, 0.3).rotation.x = 0.12;
    const glassy = box(c, 0.66, 0.2, 0.02, '#a9d8f5', 0, 1.0, 0.18, 0.1);
    glassy.rotation.x = -0.5;
    for (const x of [-0.27, 0.27]) {
      add(c, new SphereGeometry(0.055, 12, 8), paint('#fff6cf', 0.2, 0, 1.2), x, 0.75, 0.62, false);
      box(c, 0.1, 0.05, 0.02, '#ff2a2a', x, 0.76, -0.63, 0.3);
    }
    for (const x of [-0.4, 0.4]) for (const z of [-0.38, 0.38]) tube(c, 0.14, 0.14, 0.07, '#15171d', x, 0.6, z, 0.8).rotation.z = Math.PI / 2;
    for (const z of [0.628, -0.628]) {
      const p = plate(c, 0.46, 0.12, '#ffffff', [[who ? '9 GOL 15' : 'EVLENİYORUZ', '#15171d']], 0, 0.66, z);
      if (z < 0) p.rotation.y = Math.PI;
    }
    if (!who) {
      // Gelin arabasının kurdelesi
      for (const g of [-1, 1]) box(c, 0.035, 0.012, 0.72, '#e23b8b', g * 0.17, 0.945, 0.32).rotation.y = g * 0.45;
      ball(c, 0.07, '#e23b8b', 0, 0.96, 0.55);
    }
    fuse(c);
    const w = wheel(root, 0.13);
    return { c, w };
  });
  return (d, clock, { star, mates }) => {
    cars.forEach(({ c, w }, who) => {
      const b = who ? mates[who - 1] : star;
      c.visible = w.visible = !!b;
      if (!b) return;
      const at = local(root, b, 'hips');
      const yaw = facing(root, b);
      c.position.set(at.x, 0.012 * Math.sin(clock * 24 + who), at.z);
      c.rotation.set(0, d < 4.1 ? road(d, who).yaw : yaw, 0.025 * Math.sin(clock * 11 + who));
      w.position.copy(between(root, b));
      w.rotation.set(-0.5, yaw, 0.6 * Math.sin(d * 4 + who), 'YXZ');
    });
  };
});

const pazar = prop((root) => {
  const g = group(root, 0, 0, 0.72);
  box(g, 1.7, 0.06, 0.6, '#8a5a32', 0, 0.72, 0, 0.9);
  for (const x of [-0.78, 0.78]) for (const z of [-0.24, 0.24]) box(g, 0.05, 0.72, 0.05, '#6b4324', x, 0.36, z);
  box(g, 1.7, 0.3, 0.02, '#1f8f4a', 0, 0.55, 0.31, 0.9);
  for (const x of [-0.52, 0.52]) {
    box(g, 0.56, 0.12, 0.44, '#c99763', x, 0.81, 0.02, 0.9);
    for (let i = 0; i < 9; i++) {
      const b = football(g, 0.085);
      b.position.set(x + (i % 3 - 1) * 0.16, 0.9 + (i > 7 ? 0.1 : 0), (Math.floor(i / 3) - 1) * 0.13);
      b.rotation.set(i, i * 2, 0);
    }
  }
  const tag = plate(g, 0.66, 0.36, '#ffd21f', [['TAZE GOL', '#d1222f'], ['KİLOSU 9,15', '#15171d', 0.8]], 0, 0.94, 0.3);
  tag.rotation.x = -0.15;
  // Tente
  for (let i = 0; i < 9; i++) box(g, 0.2, 0.02, 0.8, i % 2 ? '#ffffff' : '#e23b3b', -0.8 + i * 0.2, 2.42, -0.5, 0.9).rotation.x = 0.3;
  for (const x of [-0.85, 0.85]) box(g, 0.035, 1.7, 0.035, '#c9ced8', x, 1.6, -0.28);
  fuse(g);
  const cap = flatCap(root, '#1f8f4a');
  const toss = football(root);
  return (d, _c, { star }) => {
    crown(cap, root, star);
    // Topu tartar gibi elden ele atar
    const k = clamp((d - 1.45) / 0.85, 0, 1);
    toss.visible = k > 0 && k < 1;
    const [a, b] = [palm(root, star, 'R'), palm(root, star, 'L')];
    const u = (k * 2) % 1;
    toss.position.copy(k < 0.5 ? a : b).lerp(k < 0.5 ? b : a, u).add(V(0, 0.12 + 0.4 * 4 * u * (1 - u), 0));
    toss.rotation.x = d * 7;
  };
});

const abi = prop((root) => {
  const t = beads(root, '#1d1f27');
  const own = specs(root, '#14161c', '#0b0d12');
  own.scale.setScalar(1.25);
  return (d, _c, { star }) => {
    hold(t, root, star, 'R');
    t.rotation.z = 1.1 * Math.sin(d * 5);
    stick(own, root, star, 'head', V(0, 0.083, 0.128));
  };
});

const taki = prop((root) => {
  const coins = PINNED.map((_, i) => {
    const g = group(root);
    tube(g, 0.045, 0.045, 0.008, '#ffcf3a', 0, 0, 0, 0.22, 0.75).rotation.x = Math.PI / 2;
    for (const k of [-1, 1]) box(g, 0.02, 0.09, 0.006, '#e5202c', k * 0.014, 0.065, -0.002).rotation.z = k * 0.25;
    return { g, i };
  });
  const sash = group(root);
  box(sash, 0.07, 0.56, 0.008, '#e5202c', 0, 0, 0, 0.7).rotation.z = 0.75;
  return (d, _c, { star, mates }) => {
    stick(sash, root, star, 'upperChest', V(0, -0.13, 0.212));
    for (const { g, i } of coins) {
      const on = d > PINNED[i]!;
      const m = mates[i];
      g.visible = on || (!!m && d > PINNED[i]! - 0.45);
      if (on) stick(g, root, star, 'upperChest', V([0.1, -0.1, 0.075, -0.075][i]!, [0.02, 0.02, -0.14, -0.14][i]!, i < 2 ? 0.195 : 0.222));
      else if (m) {
        g.position.copy(palm(root, m, 'R'));
        g.rotation.set(0, 0.3, 0);
      }
      g.scale.setScalar(1.25);
    }
  };
});

const doner = prop((root) => {
  const g = group(root, 0.68, 0, 0.3);
  const flag = corner(g, 0, 0);
  const meat = group(g, 0, 0.55, 0);
  for (let i = 0; i < 12; i++) tube(meat, 0.1 + 0.012 * i, 0.092 + 0.012 * i, 0.062, ['#8a3f1c', '#a5522a', '#74330f'][i % 3]!, 0.006 * Math.sin(i * 2), i * 0.06, 0.006 * Math.cos(i * 3), 0.55);
  tube(meat, 0.06, 0.09, 0.05, '#e5202c', 0, 0.72, 0);
  fuse(meat);
  tube(g, 0.2, 0.2, 0.02, '#cfd5e0', 0, 0.5, 0, 0.2, 0.7);
  const heat = add(g, new CylinderGeometry(0.26, 0.26, 0.62, 16, 1, true, 2.6, 1.9), light('#ff5a1a', 0.7), 0, 0.88, 0, false);
  const hat = group(root);
  tube(hat, 0.13, 0.13, 0.1, '#ffffff', 0, 0.05, 0, 0.9).scale.z = 1.14;
  ball(hat, 0.15, '#ffffff', 0, 0.15, 0).scale.y = 0.6;
  const knife = group(root);
  box(knife, 0.012, 0.42, 0.045, '#e6ebf3', 0, 0.24, 0, 0.15);
  tube(knife, 0.016, 0.016, 0.12, '#15171d');
  const dish = group(root);
  tube(dish, 0.14, 0.1, 0.02, '#ffffff', 0, 0, 0, 0.3);
  const cuts = Array.from({ length: 8 }, (_, i) => box(dish, 0.09, 0.012, 0.03, i % 2 ? '#a5522a' : '#8a3f1c', 0.05 * Math.sin(i * 2.4), 0.02 + 0.006 * i, 0.05 * Math.cos(i * 2.4)));
  return (d, clock, { star }) => {
    meat.rotation.y = clock * 2.2;
    flag.bend(0, 0, clock);
    (heat.material as MeshStandardMaterial).opacity = 0.35 + 0.1 * Math.sin(clock * 13);
    crown(hat, root, star);
    hold(knife, root, star, 'R');
    knife.rotation.z = 0.12;
    knife.visible = d < 3;
    hold(dish, root, star, 'L');
    dish.rotation.x = 0;
    cuts.forEach((c, i) => {
      c.visible = d > 0.3 + i * 0.33;
      c.rotation.y = i * 1.3;
    });
  };
});

const minibus = prop((root) => {
  const g = group(root);
  const blue = '#3aa0e8';
  box(g, 1.7, 0.56, 0.07, blue, 0, 0.48, 0.82, 0.35);
  box(g, 1.7, 0.07, 0.1, '#ffffff', 0, 0.78, 0.82, 0.35);
  for (const x of [-0.82, 0.82]) {
    box(g, 0.06, 1.25, 0.06, blue, x, 1.38, 0.78, 0.35);
    box(g, 0.06, 0.58, 2.7, blue, x, 0.48, -0.5, 0.35);
    for (const z of [-0.55, -1.8]) box(g, 0.05, 1.27, 0.05, blue, x, 1.38, z, 0.35);
    box(g, 0.06, 0.06, 2.7, blue, x, 2.02, -0.5, 0.35);
    for (const z of [0.4, -1.3]) tube(g, 0.24, 0.24, 0.1, '#15171d', x * 1.04, 0.24, z, 0.8).rotation.z = Math.PI / 2;
    add(g, new SphereGeometry(0.09, 14, 10), paint('#fff6cf', 0.2, 0, 1.2), x * 0.78, 0.5, 0.86, false).scale.z = 0.5;
    const rail = tube(g, 0.018, 0.018, 1.7, '#e6ebf3', x * 0.52, 1.93, -1.1, 0.2, 0.7);
    rail.rotation.x = Math.PI / 2;
  }
  plate(g, 1.55, 0.26, '#15171d', [['KALE - SANTRA - GOL', '#ffd21f']], 0, 2.12, 0.84);
  plate(g, 0.62, 0.16, '#ffffff', [['34 GOL 915', '#15171d']], 0, 0.34, 0.86);
  plate(g, 0.95, 0.15, blue, [['ARKAYA İLERLEYELİM', '#ffffff']], 0, 0.62, 0.86);
  box(g, 0.5, 0.07, 0.45, '#8d1a2a', 0, 0.44, -0.22, 0.8);
  box(g, 0.5, 0.5, 0.07, '#8d1a2a', 0, 0.74, -0.48, 0.8);
  fuse(g);
  const w = wheel(root, 0.15);
  const cash = note(root);
  return (d, _c, { star }) => {
    g.position.y = 0.012 * Math.sin(d * 21);
    g.rotation.z = -0.03 * Math.sin(d * 2.6);
    w.position.set(0, 0.93 + g.position.y, 0.4);
    w.rotation.set(-1.05, 0, -0.9 * Math.sin(d * 2.6), 'YXZ');
    cash.visible = (d > 1.2 && d < 1.7) || (d > 2.05 && d < 2.45);
    cash.position.copy(palm(root, star, 'R')).add(V(0, 0.05, 0));
    cash.rotation.z = 0.3;
  };
});

const okey = prop((root) => {
  const g = group(root, 0, 0, 0.64);
  box(g, 0.86, 0.04, 0.86, '#176b3a', 0, 0.4, 0, 0.95);
  for (const k of [-1, 1]) {
    box(g, 0.05, 0.07, 0.92, '#7a4722', k * 0.44, 0.4, 0);
    box(g, 0.92, 0.07, 0.05, '#7a4722', 0, 0.4, k * 0.44);
    for (const z of [-1, 1]) box(g, 0.05, 0.4, 0.05, '#5f3517', k * 0.4, 0.2, z * 0.4);
  }
  const colors = ['#d1222f', '#15171d', '#2255dd', '#e08a1a'];
  for (let side = 0; side < 4; side++) {
    const r = group(g);
    r.rotation.y = (side * Math.PI) / 2;
    box(r, 0.5, 0.05, 0.07, '#8a5a32', 0, 0.445, 0.33);
    for (let i = 0; i < 7; i++) box(r, 0.056, 0.08, 0.02, '#fbf3dc', -0.198 + i * 0.066, 0.5, 0.33, 0.4);
    const face = screen(0.462, 0.076, 900, (c, w, h) => {
      c.fillStyle = '#8a5a32';
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 7; i++) {
        c.fillStyle = '#fbf3dc';
        c.fillRect((w * (i + 0.07)) / 7, 0, (w * 0.86) / 7, h);
        write(c, String(1 + ((i * 3 + side * 2) % 13)), (w * (i + 0.5)) / 7, h * 0.45, h * 0.7, w * 0.1, colors[(i + side) % 4]!);
      }
    }, 0.22);
    face.position.set(0, 0.5, 0.341);
    r.add(face);
  }
  fuse(g);
  const played = TILES.map((t, i) => ({ t, o: box(g, 0.06, 0.02, 0.085, '#fbf3dc', 0.12 * Math.cos(i * 1.6), 0.43, 0.12 * Math.sin(i * 1.6), 0.4) }));
  const last = group(root);
  box(last, 0.1, 0.14, 0.03, '#fbf3dc', 0, 0, 0, 0.4);
  plate(last, 0.09, 0.12, '#fbf3dc', [['9', '#d1222f']], 0, 0, 0.017);
  const cups = [[0.36, 0.3], [-0.36, -0.3], [0.36, -0.3], [-0.36, 0.3]].map(([x, z]) => {
    const c = glass(g);
    c.position.set(x!, 0.43, z!);
    return c;
  });
  return (d, _c, { star }) => {
    for (const { t, o } of played) o.visible = d > t;
    last.visible = d > SLAM - 0.45;
    const hit = d > SLAM;
    if (hit) {
      last.position.set(0, 0.44, 0.6);
      last.rotation.set(-Math.PI / 2, 0, 0.15);
    } else hold(last, root, star, 'R');
    // Masaya vurunca bardaklar hoplar
    const hop = 0.09 * bump(SLAM, SLAM + 0.22, d) * (hit ? 1 : 0);
    cups.forEach((c, i) => (c.position.y = 0.43 + hop * (0.7 + 0.2 * i)));
  };
});

const forma = prop((root) => {
  const cloth = group(root);
  const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, side: DoubleSide });
  const sack = add(cloth, new CylinderGeometry(0.15, 0.24, 0.46, 20, 4, true), m, 0, 0.02, 0);
  add(cloth, new SphereGeometry(0.152, 20, 10, 0, TAU, 0, Math.PI / 2), m, 0, 0.25, 0).scale.y = 0.6;
  const arms = [-1, 1].map((g) => {
    const a = group(cloth, g * 0.13, 0.2, 0);
    add(a, new CylinderGeometry(0.075, 0.09, 0.32, 14, 1, true), m, 0, 0.16, 0);
    return { a, g };
  });
  const num = plate(cloth, 0.2, 0.2, '#ffffff', [['?', '#15171d', 1.1]], 0, 0.06, 0.2);
  return (d, _c, { star, mates, shirt }) => {
    m.color.set(shirt);
    const mate = mates[0];
    const off = smooth(POPOFF, POPOFF + 0.15, d);
    cloth.visible = d > -0.1;
    const head = local(root, star, 'head').add(V(0, 0.05, 0));
    cloth.position.copy(mate ? head.lerp(between(root, mate).add(V(0, -0.15, 0)), off) : head);
    cloth.rotation.set(0, facing(root, star) * (1 - off), off * 1.3);
    const s = smooth(-0.1, 0.15, d);
    cloth.scale.set(1, lerp(0.2, 1 + 0.35 * smooth(1.9, 2.7, d) * (1 - off), s), 1 - 0.6 * off);
    sack.rotation.y = 0.2 * Math.sin(d * 8);
    num.visible = off < 0.5;
    for (const { a, g } of arms) a.rotation.z = -g * (0.7 + 0.5 * Math.sin(d * 8 + g));
  };
});

const selfie = prop((root) => {
  const phone = group(root);
  box(phone, 0.1, 0.2, 0.012, '#15171d', 0, 0, 0, 0.3);
  let broken = false;
  const s = screen(0.09, 0.185, 1500, (c, w, h) => {
    c.fillStyle = broken ? '#1c2230' : '#3aa0e8';
    c.fillRect(0, 0, w, h);
    write(c, broken ? ':(' : ':)', w / 2, h * 0.45, w * 0.6, w * 0.8, '#ffffff');
    if (!broken) return;
    c.strokeStyle = '#f2f7ff';
    for (let i = 0; i < 11; i++) {
      c.lineWidth = 1 + (i % 3) * 1.5;
      c.beginPath();
      c.moveTo(w * 0.6, h * 0.35);
      c.lineTo(w * (0.5 + 0.9 * Math.cos(i * 0.57)), h * (0.4 + 0.7 * Math.sin(i * 0.57)));
      c.stroke();
    }
  }, 0.9);
  s.position.z = -0.0075;
  s.rotation.y = Math.PI;
  phone.add(s);
  const start = V(-0.2, 1.5, 0.5);
  return (d, _c, { star }) => {
    const k = (d - SLIP - 0.03) / 0.4;
    if (k < 0) {
      hold(phone, root, star, 'R');
      phone.position.y += 0.06;
      start.copy(phone.position);
    } else {
      const t = clamp(k, 0, 1);
      phone.position.copy(start).lerp(V(-0.25, 0.05, 0.64), t);
      phone.position.y = lerp(start.y, 0.05, t * t) + 0.12 * bump(SLIP + 0.43, SLIP + 0.65, d);
      phone.rotation.set(lerp(0, Math.PI / 2, t) + TAU * t, 0.4 * t, 0);
      phone.scale.setScalar(1 + 0.5 * t);
    }
    if (broken !== k >= 1) {
      broken = k >= 1;
      s.redraw();
    }
  };
});

/** Yumruk yiyen bayrağın eğimi, rad: önce uzağa yatar, sonra golcünün başına çarpar */
export const sway = (d: number): number => {
  if (d < PUNCH) return 0;
  if (d < WHACK) return 1.5 * Math.sin(Math.PI * clamp((d - PUNCH) / (WHACK - PUNCH), 0, 1)) - 0.95 * smooth(WHACK - 0.16, WHACK, d);
  const t = d - WHACK;
  return -0.95 * Math.exp(-2.6 * t) * Math.cos(t * 13);
};
const intikam = prop((root) => {
  const flag = corner(root, 0.6, 0.27);
  const stars = [0, 1, 2].map(() => letter(root, '★', '#ffe14a'));
  return (d, _c, { star }) => {
    flag.bend(sway(d), 1.15, d);
    const head = local(root, star, 'head').add(V(0, 0.32, 0));
    stars.forEach((s, i) => {
      s.visible = d > WHACK && d < 4;
      const a = d * 5 + (i * TAU) / 3;
      s.position.copy(head).add(V(0.24 * Math.cos(a), 0.03 * Math.sin(a * 2), 0.24 * Math.sin(a)));
      s.scale.setScalar(0.15);
    });
  };
});

const yanlis = prop((root) => {
  const g = group(root, 1.75, 0, -0.45);
  for (const x of [-0.42, 0.42]) tube(g, 0.022, 0.022, 1.9, '#c9ced8', x, 0.95, -0.02);
  plate(g, 1.05, 0.5, '#d1222f', [['MİSAFİR', '#ffffff'], ['TRİBÜNÜ', '#ffffff']], 0, 1.7, 0);
  const mark = letter(root, '!', '#ffe14a');
  return (d, _c, { star }) => {
    const k = smooth(1.05, 1.15, d) * (1 - smooth(1.6, 1.75, d));
    mark.visible = k > 0;
    mark.position.copy(local(root, star, 'head')).add(V(0, 0.45, 0));
    mark.scale.setScalar(0.45 * k + 0.001);
  };
});

const yalniz = prop((root) => {
  // Önünden geçen çalı
  const bush = group(root);
  for (let i = 0; i < 9; i++) {
    const r = add(bush, new TorusGeometry(0.2 + 0.012 * i, 0.009, 6, 22), paint(i % 2 ? '#a98249' : '#8a6636', 0.95));
    r.rotation.set(i * 0.7, i * 1.3, i * 0.4);
  }
  return (d) => {
    const k = (d - 1.1) / 2.9;
    bush.visible = k > 0 && k < 1;
    const x = lerp(-3.2, 3.2, k);
    bush.position.set(x, 0.24 + 0.14 * Math.abs(Math.sin(x * 2.6)), 0.75);
    bush.rotation.z = -x * 4;
  };
});

const ayakkabi = prop((root) => {
  const shoe = group(root);
  const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.45 });
  add(shoe, new SphereGeometry(0.06, 16, 12), m, 0, 0.02, 0.05).scale.set(0.85, 0.75, 1.9);
  add(shoe, new CylinderGeometry(0.045, 0.055, 0.08, 14), m, 0, 0.055, -0.05);
  tube(shoe, 0.05, 0.05, 0.018, '#15171d', 0, -0.025, 0.02, 0.7).scale.z = 2.3;
  // Çorap ayakkabısız kalan ayağı örter
  const sock = group(root);
  const wool = paint('#f4f6fb', 0.95);
  add(sock, new SphereGeometry(0.066, 16, 12), wool, 0, -0.035, 0.075).scale.set(0.95, 0.85, 2.15);
  add(sock, new SphereGeometry(0.064, 16, 12), wool, 0, -0.015, -0.01).scale.set(0.95, 1.1, 1.05);
  add(sock, new SphereGeometry(0.018, 10, 8), paint('#e9b394', 0.7), 0.02, -0.025, 0.212);
  const from = V(-0.15, 0.5, 0.6);
  return (d, _c, { star, boot }) => {
    m.color.set(boot);
    const t = d - KICKOFF;
    sock.visible = t > 0;
    stick(sock, root, star, 'footR');
    if (t <= 0) from.copy(local(root, star, 'footR'));
    shoe.visible = t > 0 && t < 1.9;
    // Başının üstünden aşıp arkadaki tribüne gider
    shoe.position.set(from.x - 0.5 * t, from.y + 6.4 * t - 2 * t * t, from.z - 7.5 * t);
    shoe.rotation.set(-t * 11, t * 3, 0);
    shoe.scale.setScalar(1.6);
  };
});
const erken = prop((root) => {
  const g = group(root);
  tube(g, 0.012, 0.012, 0.5, '#15171d', 0, 0.2, 0);
  const cloth = group(g, 0, 0.3, 0);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) box(cloth, 0.085, 0.075, 0.008, (i + j) % 2 ? '#ffd21f' : '#ff3b2f', 0.045 + i * 0.085, -0.05 + j * 0.075, 0, 0.8);
  const fly = group(root);
  ball(fly, 0.024, '#15171d').scale.z = 1.5;
  for (const k of [-1, 1]) add(fly, new CircleGeometry(0.03, 10), new MeshStandardMaterial({ color: '#dff2ff', transparent: true, opacity: 0.7, side: DoubleSide }), k * 0.028, 0.018, 0, false).rotation.x = -1.2;
  return (d, clock, { guest }) => {
    if (!guest) return;
    hold(g, root, guest, 'R');
    // Havadayken dik, inikken yere bakar
    const h = local(root, guest, 'handR').y - local(root, guest, 'upperArmR').y;
    g.rotation.z = lerp(Math.PI * 0.9, 0, smooth(-0.15, 0.2, h));
    cloth.rotation.y = 0.35 * Math.sin(clock * 9);
    const head = local(root, guest, 'head');
    fly.visible = d > 0.4 && d < 3.2;
    fly.position.copy(head).add(V(0.3 * Math.sin(d * 5.3), 0.2 + 0.14 * Math.sin(d * 8.1), 0.22 + 0.16 * Math.cos(d * 5.3)));
    fly.rotation.y = d * 5;
  };
});

export const SAKA: Partial<Record<Joke, () => Prop>> = {
  dayi, cay, kargo, kasiyer, uyku, tavuk, emekle, damat, metre, gozluk, dedektif, trafik, garson, temizlik, ogretmen, foto, kapici, atm, ankara, cayci, konvoy, pazar, abi, taki, doner, minibus, okey, forma, selfie, intikam, yanlis, yalniz, ayakkabi, erken,
};
