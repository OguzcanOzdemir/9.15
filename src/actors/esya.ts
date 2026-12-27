import {
  AdditiveBlending, BoxGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector3,
  Sprite, SpriteMaterial, type BufferGeometry, type Material, type Object3D,
} from 'three';
import { clamp, lerp, smooth } from '../physics/vec';
import { bier, DESK, flame, FREEZE, POP, REWIND, START, UFO, ufoRise, VERDICT, WALL, type Legend } from './efsane';

const TAU = Math.PI * 2;
/** Oyuncunun bir kemiğinin dünyadaki yeri; off: kemiğin kendi eksenlerinde kayma */
export type Bone = (name: string, off?: Vector3) => Vector3;
export interface Actors {
  star: Bone;
  mate: Bone | null;
  eye: Vector3;
}
/** d: sahnenin saniyesi (START'tan sonra) */
type Prop = { root: Group; update: (d: number, clock: number, who: Actors) => void };

const paints = new Map<string, MeshStandardMaterial>();
const paint = (color: string, rough = 0.6, metal = 0, glow = 0): MeshStandardMaterial => {
  const key = `${color}${rough}${metal}${glow}`;
  let m = paints.get(key);
  if (!m) paints.set(key, (m = new MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive: color, emissiveIntensity: glow })));
  return m;
};
function add(to: Object3D, g: BufferGeometry, m: Material, x = 0, y = 0, z = 0, shadow = true): Mesh {
  const o = new Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = shadow;
  to.add(o);
  return o;
}
const box = (to: Object3D, w: number, h: number, d: number, color: string, x: number, y: number, z: number, rough = 0.6): Mesh => add(to, new BoxGeometry(w, h, d), paint(color, rough), x, y, z);
const light = (color: string, opacity: number): MeshBasicMaterial => new MeshBasicMaterial({ color: new Color(color).multiplyScalar(1.6), transparent: true, opacity, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false });

const FONT = '"Sofia Sans Extra Condensed Variable", "Arial Narrow", sans-serif';
/** Üstüne çizilen yüzey; draw her çağrıldığında yeniden boyanır */
function screen(w: number, h: number, px: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, glow = 0.55): Mesh<PlaneGeometry, MeshStandardMaterial> & { redraw: () => void } {
  const c = document.createElement('canvas');
  c.width = Math.round(w * px);
  c.height = Math.round(h * px);
  const g = c.getContext('2d')!;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  const o = new Mesh(new PlaneGeometry(w, h), new MeshStandardMaterial({ map, roughness: 0.7, emissive: '#fff', emissiveMap: map, emissiveIntensity: glow }));
  const redraw = () => {
    draw(g, c.width, c.height);
    map.needsUpdate = true;
  };
  redraw();
  return Object.assign(o, { redraw });
}
/** Yazıyı kutuya sığdırır */
function write(g: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, max: number, color: string): void {
  g.font = `900 ${px}px ${FONT}`;
  const w = g.measureText(text).width;
  if (w > max) g.font = `900 ${(px * max) / w}px ${FONT}`;
  g.fillStyle = color;
  g.fillText(text, x, y);
}
const faceEye = (o: Object3D, root: Object3D, eye: Vector3) => {
  const at = root.worldToLocal(eye.clone()).sub(o.position);
  o.rotation.y = Math.atan2(at.x, at.z);
};

function ufo(): Prop {
  const root = new Group();
  const ship = new Group();
  root.add(ship);
  const hull = add(ship, new SphereGeometry(1, 32, 16), paint('#aeb8ca', 0.35, 0.35, 0.22));
  hull.scale.set(1.75, 0.3, 1.75);
  const dome = add(ship, new SphereGeometry(0.72, 24, 12, 0, TAU, 0, Math.PI / 2), new MeshStandardMaterial({ color: '#7dffc0', roughness: 0.12, emissive: '#39ff9a', emissiveIntensity: 0.7, transparent: true, opacity: 0.75 }), 0, 0.16, 0, false);
  dome.scale.y = 0.85;
  // Pilot: büyük gözlü, yeşil
  add(ship, new SphereGeometry(0.26, 16, 12), paint('#59d86c', 0.5, 0, 0.3), 0, 0.42, 0, false).scale.set(1, 1.15, 0.9);
  for (const x of [-0.1, 0.1]) add(ship, new SphereGeometry(0.08, 10, 8), paint('#0b0d12', 0.2), x, 0.46, 0.2, false).scale.set(0.8, 1.2, 0.6);
  add(ship, new CylinderGeometry(0.55, 0.42, 0.16, 24), paint('#5b6475', 0.4, 0.6), 0, -0.3, 0);
  const lamps = Array.from({ length: 12 }, (_, i) => add(ship, new SphereGeometry(0.085, 8, 6), new MeshBasicMaterial(), Math.cos((i / 12) * TAU) * 1.55, -0.1, Math.sin((i / 12) * TAU) * 1.55, false));
  const beam = add(root, new CylinderGeometry(0.4, 1.15, 1, 32, 1, true), light('#8dffd0', 0.1), 0, 0, 0, false);
  const core = add(root, new CylinderGeometry(0.25, 0.7, 1, 24, 1, true), light('#d9fff0', 0.16), 0, 0, 0, false);
  const pool = add(root, new CircleGeometry(1.15, 32), light('#8dffd0', 0.35), 0, 0.03, 0, false);
  pool.rotation.x = -Math.PI / 2;
  return {
    root,
    update(d, clock) {
      const go = smooth(UFO.land + 0.05, UFO.land + 0.75, d);
      const near = 1 - (1 - clamp((d + 0.4) / (UFO.come + 0.4), 0, 1)) ** 2.4;
      ship.position.set(lerp(-9, 0, near) + 14 * go * go, lerp(8.5, UFO.y, near) + 0.08 * Math.sin(clock * 3) + 6 * go * go, lerp(-7, 0, near));
      ship.rotation.set(0.05 * Math.sin(clock * 2.3), clock * 0.9, 0.25 * (1 - near) - 0.35 * go);
      lamps.forEach((l, i) => (l.material as MeshBasicMaterial).color.set(['#ff4d6d', '#ffe14a', '#5ad1ff'][i % 3]!).multiplyScalar((Math.floor(clock * 9) + i) % 3 ? 0.5 : 2.4));
      const on = smooth(UFO.beam - 0.12, UFO.beam + 0.12, d) * (1 - smooth(UFO.land - 0.05, UFO.land + 0.12, d));
      const h = ship.position.y - 0.3;
      for (const [m, o] of [[beam, 0.085], [core, 0.05]] as const) {
        m.visible = on > 0;
        m.scale.set(on, h, on);
        m.position.y = h / 2;
        (m.material as MeshBasicMaterial).opacity = o * on * (0.85 + 0.15 * Math.sin(clock * 24));
      }
      pool.visible = on > 0;
      (pool.material as MeshBasicMaterial).opacity = 0.22 * on * (1 - 0.6 * clamp(ufoRise(d) / 2, 0, 1));
    },
  };
}

/** Kenarı yumuşak, lekeli duman topu */
function puff(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 9; i++) {
    const [x, y, r] = [32 + 13 * Math.cos(i * 2.4) * (i ? 1 : 0), 32 + 13 * Math.sin(i * 2.4) * (i ? 1 : 0), i ? 13 : 20];
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, 'rgba(255,255,255,.4)');
    f.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = f;
    g.fillRect(0, 0, 64, 64);
  }
  return new CanvasTexture(c);
}

function roket(): Prop {
  const root = new Group();
  const fires = (['L', 'R'] as const).map((s) => {
    const f = new Group();
    root.add(f);
    for (const [r, h, c, o] of [[0.15, 1.15, '#ff5a1a', 0.55], [0.1, 0.8, '#ffb52e', 0.75], [0.055, 0.45, '#fff6d8', 0.95]] as const) {
      const m = add(f, new ConeGeometry(r, h, 14, 1, true), light(c, o), 0, -h / 2, 0, false);
      m.rotation.x = Math.PI;
    }
    return { s, f };
  });
  // Kalkışta yere yayılan duman
  const smoke = Array.from({ length: 14 }, (_, i) => {
    const o = new Sprite(new SpriteMaterial({ map: puff(), color: i % 2 ? '#c4c9d2' : '#aab0bb', transparent: true, depthWrite: false }));
    root.add(o);
    return o;
  });
  return {
    root,
    update(d, clock, { star }) {
      const k = flame(d);
      fires.forEach(({ s, f }, i) => {
        f.visible = k > 0.01;
        f.position.copy(root.worldToLocal(star('foot' + s))).y -= 0.07;
        const w = 0.8 + 0.2 * Math.sin(clock * 47 + i * 2);
        f.scale.set(0.5 + 0.6 * k, k * (0.85 + 0.25 * w), 0.5 + 0.6 * k);
      });
      smoke.forEach((m, i) => {
        const t = (d - 0.5 - (i % 5) * 0.07) / 1.5;
        m.visible = t > 0 && t < 1;
        if (!m.visible) return;
        const a = i * 2.4;
        const r = 0.25 + 1.7 * Math.sqrt(t) * (0.6 + 0.4 * ((i * 0.37) % 1));
        m.position.set(Math.cos(a) * r, 0.15 + 0.5 * t, Math.sin(a) * r - 0.2);
        m.scale.setScalar(0.7 + 1.9 * t);
        m.material.rotation = i + 0.5 * t;
        m.material.opacity = 0.75 * (1 - t) ** 1.5;
      });
    },
  };
}

function cenaze(): Prop {
  const root = new Group();
  const bed = new Group();
  root.add(bed);
  const [w, h, l] = [0.56, 0.36, 1.95];
  // Boş sandık: taban, yanlar, uçlar
  box(bed, w, 0.04, l, '#6b3d1e', 0, 0.02, 0);
  for (const g of [-1, 1]) {
    box(bed, 0.04, h, l, '#7a4722', (g * w) / 2, h / 2, 0, 0.45);
    box(bed, w, h, 0.04, '#7a4722', 0, h / 2, (g * l) / 2, 0.45);
    box(bed, 0.05, 0.04, l * 0.8, '#e0b34a', g * (w / 2 + 0.035), h * 0.25, 0, 0.3);
    const label = screen(1.45, 0.24, 300, (c, x, y) => {
      c.fillStyle = '#16181f';
      c.fillRect(0, 0, x, y);
      c.strokeStyle = '#e0b34a';
      c.lineWidth = 6;
      c.strokeRect(4, 4, x - 8, y - 8);
      write(c, 'İYİ BİLİRDİK', x / 2, y / 2 + 3, 62, x - 30, '#ffe08a');
    });
    label.position.set(g * (w / 2 + 0.024), h * 0.6, 0);
    label.rotation.y = (g * Math.PI) / 2;
    bed.add(label);
  }
  const front = screen(0.52, 0.32, 360, (c, x, y) => {
    c.fillStyle = '#16181f';
    c.fillRect(0, 0, x, y);
    c.strokeStyle = '#e0b34a';
    c.lineWidth = 5;
    c.strokeRect(4, 4, x - 8, y - 8);
    write(c, 'RAKİP', x / 2, y * 0.3, 60, x - 24, '#ffe08a');
    write(c, 'SAVUNMA', x / 2, y * 0.72, 60, x - 24, '#ffe08a');
  });
  front.position.set(0, h / 2, l / 2 + 0.024);
  bed.add(front);
  const lid = new Group();
  lid.position.set(-w / 2, h, 0);
  bed.add(lid);
  box(lid, w + 0.08, 0.06, l + 0.08, '#8a522a', w / 2, 0.03, 0, 0.4);
  // Kapağın üstünde çelenk
  const wreath = add(lid, new TorusGeometry(0.17, 0.06, 10, 24), paint('#2f8f3c', 0.8), w / 2, 0.1, 0.35);
  wreath.rotation.x = Math.PI / 2;
  for (let i = 0; i < 8; i++) add(lid, new SphereGeometry(0.035, 8, 6), paint(i % 2 ? '#ffe14a' : '#ff4a5e', 0.6, 0, 0.2), w / 2 + 0.17 * Math.cos((i / 8) * TAU), 0.16, 0.35 + 0.17 * Math.sin((i / 8) * TAU), false);
  // Kapak atınca içinden top fırlar
  const ball = add(root, new SphereGeometry(0.14, 20, 14), paint('#ffffff', 0.5, 0, 0.15));
  return {
    root,
    update(d) {
      const b = bier(d);
      bed.position.set(b.x, b.y, b.z);
      bed.rotation.z = b.roll;
      lid.rotation.z = 2.1 * b.lid + 0.1 * Math.sin(d * 26) * smooth(POP - 0.5, POP - 0.1, d) * (1 - b.lid);
      const t = d - POP;
      ball.visible = t > 0;
      ball.position.set(b.x + 0.35 * t, b.y + 0.2 + 5.2 * t - 4.9 * t * t, b.z + 1 * t);
      ball.rotation.set(t * 9, 0, t * 6);
      if (ball.position.y < 0.14) ball.position.y = 0.14;
    },
  };
}

function haber(): Prop {
  const root = new Group();
  const mic = new Group();
  root.add(mic);
  add(mic, new CylinderGeometry(0.02, 0.016, 0.2, 10), paint('#17191f', 0.4), 0, -0.02, 0);
  add(mic, new SphereGeometry(0.043, 14, 10), paint('#3b3f49', 0.9), 0, 0.11, 0);
  for (const [x, z, r] of [[0, 0.045, 0], [0, -0.045, Math.PI], [0.045, 0, Math.PI / 2], [-0.045, 0, -Math.PI / 2]] as const) {
    const s = screen(0.1, 0.085, 900, (g, w, h) => {
      g.fillStyle = '#e0202e';
      g.fillRect(0, 0, w, h);
      write(g, '9.15', w / 2, h / 2 + 3, 56, w - 10, '#fff');
    });
    s.position.set(x, 0.035, z);
    s.rotation.y = r;
    mic.add(s);
  }
  const cam = new Group();
  root.add(cam);
  box(cam, 0.16, 0.2, 0.42, '#717a8c', 0, 0, 0, 0.4);
  box(cam, 0.1, 0.07, 0.2, '#e0202e', 0, 0.14, -0.02, 0.4);
  const lens = add(cam, new CylinderGeometry(0.065, 0.055, 0.2, 18), paint('#0e1014', 0.25, 0.4), 0, 0, 0.3);
  lens.rotation.x = Math.PI / 2;
  const lamp = add(cam, new SphereGeometry(0.022, 8, 6), new MeshBasicMaterial({ color: '#ff2b2b' }), 0.05, 0.13, 0.2, false);
  // Yayının alt yazısı, golcünün önünde durur
  const strip = screen(2.5, 0.44, 330, (g, w, h) => {
    g.fillStyle = '#d8172a';
    g.fillRect(0, 0, w, h * 0.42);
    g.fillStyle = '#f7f8fb';
    g.fillRect(0, h * 0.42, w, h * 0.58);
    write(g, 'SON DAKİKA', w / 2, h * 0.225, 54, w - 40, '#fff');
    write(g, 'GOLÜ ATTI, KENDİNE SORDU', w / 2, h * 0.73, 74, w - 40, '#14161c');
  });
  root.add(strip);
  return {
    root,
    update(d, clock, { star, mate, eye }) {
      const show = smooth(-0.05, 0.3, d);
      strip.position.set(0.25, 0.32, 0.95);
      strip.scale.set(show, 1, 1);
      strip.visible = show > 0.01;
      faceEye(strip, root, eye);
      const hand = root.worldToLocal(star('handR', new Vector3(-0.07, 0.01, 0.02)));
      const mouth = root.worldToLocal(star('head', new Vector3(0, 0.02, 0.1)));
      mic.position.copy(hand);
      // Baş hep ağza doğru bakar
      const to = mouth.sub(hand).normalize();
      mic.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), to.lerp(new Vector3(0, 1, 0), 0.35).normalize());
      cam.visible = !!mate;
      if (mate) {
        cam.position.copy(root.worldToLocal(mate('upperArmR').add(new Vector3(0, 0.17, 0))));
        const aim = root.worldToLocal(star('head')).sub(cam.position);
        cam.rotation.set(-Math.atan2(aim.y, Math.hypot(aim.x, aim.z)), Math.atan2(aim.x, aim.z), 0, 'YXZ');
        cam.translateZ(0.1);
      }
      lamp.visible = Math.sin(clock * 9) > -0.2;
    },
  };
}

function donma(): Prop {
  const root = new Group();
  const ring = new Group();
  root.add(ring);
  const dots = Array.from({ length: 10 }, (_, i) => add(ring, new SphereGeometry(0.06, 10, 8), new MeshBasicMaterial({ transparent: true, color: '#d8ff3e' }), 0.32 * Math.cos((i / 10) * TAU), 0.32 * Math.sin((i / 10) * TAU), 0, false));
  const sign = (color: string, text: string) => {
    const s = screen(2.1, 0.4, 330, (g, w, h) => {
      g.fillStyle = '#10131a';
      g.fillRect(0, 0, w, h);
      g.fillStyle = color;
      g.fillRect(0, 0, 14, h);
      write(g, text, w / 2 + 6, h / 2 + 4, 78, w - 56, '#fff');
    });
    root.add(s);
    return s;
  };
  const off = sign('#ff3b4e', 'BAĞLANTI KOPTU');
  const on = sign('#31e06f', 'BAĞLANDI');
  return {
    root,
    update(d, clock, { star, eye }) {
      const lag = d > FREEZE.from + 0.1 && d < FREEZE.back;
      const head = root.worldToLocal(star('head'));
      ring.visible = lag && d < FREEZE.jump;
      ring.position.set(head.x, head.y + 0.62, head.z);
      const step = Math.floor(clock * 12) % 10;
      dots.forEach((m, i) => (m.material as MeshBasicMaterial).opacity = 0.15 + 0.85 * (((i + step) % 10) / 9) ** 2);
      off.visible = lag;
      on.visible = d >= FREEZE.back && d < FREEZE.back + 1.3;
      for (const s of [off, on]) {
        s.position.set(0.15, 0.3, 1.45);
        faceEye(s, root, eye);
      }
      faceEye(ring, root, eye);
    },
  };
}

function varOda(): Prop {
  const root = new Group();
  const desk = new Group();
  desk.rotation.y = DESK;
  root.add(desk);
  box(desk, 1.35, 0.05, 0.62, '#c9ced8', 0, 0.74, 0.72, 0.5);
  for (const x of [-0.6, 0.6]) for (const z of [0.48, 0.96]) box(desk, 0.05, 0.72, 0.05, '#4a505e', x, 0.36, z);
  // Tekrar düğmesi
  box(desk, 0.2, 0.03, 0.2, '#22252d', -0.14, 0.78, 0.5);
  const button = add(desk, new CylinderGeometry(0.065, 0.065, 0.05, 20), paint('#ff2b3a', 0.35, 0, 0.5), -0.14, 0.81, 0.5);
  // Tabure
  add(desk, new CylinderGeometry(0.2, 0.2, 0.06, 20), paint('#22252d', 0.6), 0, 0.4, -0.24);
  add(desk, new CylinderGeometry(0.03, 0.03, 0.38, 10), paint('#8a92a2', 0.3, 0.6), 0, 0.19, -0.24);
  // Demli çay
  add(desk, new CylinderGeometry(0.035, 0.025, 0.09, 14), paint('#a8330f', 0.15, 0, 0.25), 0.02, 0.815, 0.56);
  const tv = new Group();
  tv.position.set(0.34, 1.24, 0.85);
  tv.rotation.y = -Math.PI / 2 - 0.42;
  desk.add(tv);
  box(tv, 1.16, 0.7, 0.06, '#15171d', 0, 0, -0.04, 0.4);
  box(tv, 0.08, 0.2, 0.08, '#15171d', 0, -0.42, -0.04, 0.4);
  let now = 0;
  const shot = screen(1.08, 0.61, 300, (g, w, h) => {
    const n = REWIND.filter((t) => t <= now).length;
    const since = now - (REWIND[n - 1] ?? -0.3);
    const over = now > VERDICT;
    g.fillStyle = over ? '#12803c' : '#1c7a35';
    g.fillRect(0, 0, w, h);
    if (over) {
      write(g, 'KARAR', w / 2, h * 0.24, 54, w, '#ffffff');
      write(g, 'GOL', w / 2, h * 0.63, 150, w, '#ffe14a');
      return;
    }
    // Kale, baraj, topun izi
    g.fillStyle = '#176b2e';
    for (let i = 0; i < 6; i += 2) g.fillRect(0, h * (0.4 + i * 0.1), w, h * 0.1);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 7;
    g.strokeRect(w * 0.3, h * 0.17, w * 0.48, h * 0.33);
    g.fillStyle = '#ffd24a';
    for (let i = 0; i < 4; i++) g.fillRect(w * (0.42 + i * 0.05), h * 0.6, w * 0.036, h * 0.2);
    // Düğmeye basınca geri sarar, sonra yeniden oynar
    const t = n && since < 0.12 ? 1 - since / 0.12 : clamp((since - (n ? 0.12 : 0)) / 0.42, 0, 1);
    const at = (k: number): [number, number] => [w * (0.24 + 0.46 * k), h * (0.9 - 0.65 * k - 0.2 * Math.sin(k * Math.PI))];
    g.strokeStyle = '#ffffffaa';
    g.lineWidth = 4;
    g.beginPath();
    for (let k = 0; k <= t; k += 0.05) g.lineTo(...at(k));
    g.stroke();
    g.fillStyle = '#ff7a1a';
    g.beginPath();
    g.arc(...at(t), lerp(19, 12, t), 0, TAU);
    g.fill();
    g.fillStyle = '#10131ad0';
    g.fillRect(0, 0, w * 0.3, h * 0.14);
    write(g, n ? `TEKRAR ${n}` : 'VAR', w * 0.15, h * 0.075, 34, w * 0.26, '#ffffff');
  }, 0.85);
  tv.add(shot);
  const plate = screen(1.3, 0.2, 300, (g, w, h) => {
    g.fillStyle = '#12315f';
    g.fillRect(0, 0, w, h);
    write(g, 'VAR ODASI · ÇAY SERBEST', w / 2, h / 2 + 3, 50, w - 30, '#fff');
  });
  plate.position.set(-0.69, 0.6, 0.72);
  plate.rotation.y = -Math.PI / 2;
  plate.scale.x = 0.46;
  desk.add(plate);
  let last = -1;
  return {
    root,
    update(d) {
      button.position.y = 0.81 - 0.02 * REWIND.reduce((a, t) => a + (Math.abs(d - t) < 0.07 ? 1 : 0), 0);
      // Ekran saniyede yirmi kez boyanır
      const tick = Math.floor(d * 20);
      if (tick === last) return;
      last = tick;
      now = d;
      shot.redraw();
    },
  };
}

function belediye(): Prop {
  const root = new Group();
  const yellow = '#f7b51c';
  const digger = new Group();
  root.add(digger);
  for (const x of [-0.75, 0.75]) {
    box(digger, 0.4, 0.5, 2.3, '#23262e', x, 0.27, 0, 0.9);
    for (const z of [-0.95, 0.95]) add(digger, new CylinderGeometry(0.25, 0.25, 0.42, 16), paint('#23262e', 0.9), x, 0.27, z).rotation.z = Math.PI / 2;
  }
  const top = new Group();
  top.position.y = 0.55;
  digger.add(top);
  box(top, 1.7, 0.75, 1.9, yellow, 0, 0.42, -0.25, 0.45);
  box(top, 0.75, 0.95, 0.95, yellow, -0.42, 1.22, 0.1, 0.45);
  box(top, 0.62, 0.55, 0.97, '#8fd0ff', -0.42, 1.32, 0.1, 0.15);
  const beacon = add(top, new CylinderGeometry(0.09, 0.09, 0.14, 12), new MeshBasicMaterial({ color: '#ff8a1a' }), -0.42, 1.77, 0.1, false);
  const door = screen(1.5, 0.42, 200, (g, w, h) => {
    g.fillStyle = '#1d2027';
    g.fillRect(0, 0, w, h);
    write(g, '9.15 BELEDİYESİ', w / 2, h / 2 + 3, 58, w - 24, '#ffd23d');
  });
  door.position.set(0, 0.45, 0.71);
  top.add(door);
  const [L1, L2] = [2.1, 1.75];
  const boom = new Group();
  boom.position.set(0.3, 0.75, 0.6);
  top.add(boom);
  box(boom, 0.2, 0.26, L1, yellow, 0, 0, L1 / 2, 0.45);
  const stick = new Group();
  stick.position.z = L1;
  boom.add(stick);
  box(stick, 0.16, 0.2, L2, yellow, 0, 0, L2 / 2, 0.45);
  const bucket = new Group();
  bucket.position.z = L2;
  stick.add(bucket);
  box(bucket, 0.5, 0.34, 0.36, '#3a3f4b', 0, -0.05, 0.05, 0.6);

  const bricks = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ roughness: 0.9 }), WALL.rows * WALL.cols);
  bricks.castShadow = bricks.receiveShadow = true;
  bricks.frustumCulled = false;
  const [bw, bh] = [WALL.wide / WALL.cols, 0.262];
  for (let i = 0; i < bricks.count; i++) bricks.setColorAt(i, new Color().setHSL(0.03 + 0.012 * ((i * 7) % 3), 0.62, 0.36 + 0.03 * ((i * 5) % 4)));
  root.add(bricks);
  const notice = screen(1.35, 0.62, 260, (g, w, h) => {
    g.fillStyle = '#ffd23d';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#15171d';
    g.lineWidth = 12;
    g.strokeRect(12, 12, w - 24, h - 24);
    write(g, 'KALE KAPALI', w / 2, h * 0.36, 78, w - 60, '#15171d');
    write(g, 'VERDİĞİMİZ RAHATSIZLIKTAN MEMNUNUZ', w / 2, h * 0.7, 40, w - 60, '#15171d');
  });
  root.add(notice);
  const cones = [[0.55, 0.75], [1.55, 0.95], [2.5, 0.85]].map(([x, z]) => {
    const c = new Group();
    c.position.set(x!, 0, z!);
    box(c, 0.3, 0.03, 0.3, '#ff5a1f', 0, 0.015, 0);
    add(c, new ConeGeometry(0.11, 0.42, 16), paint('#ff5a1f', 0.6, 0, 0.15), 0, 0.23, 0);
    add(c, new CylinderGeometry(0.052, 0.074, 0.09, 16), paint('#ffffff', 0.6, 0, 0.2), 0, 0.24, 0);
    root.add(c);
    return c;
  });
  // Golcünün bareti
  const hat = new Group();
  root.add(hat);
  add(hat, new SphereGeometry(0.135, 20, 10, 0, TAU, 0, Math.PI / 2), paint('#ffd21f', 0.35, 0, 0.15)).scale.set(1, 1.05, 1.18);
  add(hat, new CylinderGeometry(0.15, 0.15, 0.015, 20), paint('#ffd21f', 0.35, 0, 0.15), 0, 0.005, 0.045);
  const m = new Matrix4();
  const goal = new Vector3();
  const n = bricks.count;
  /** i. tuğlanın duvara oturduğu an; sıralar bir soldan bir sağdan örülür */
  const lands = (i: number) => lerp(WALL.from, WALL.to, i / (n - 1));
  const column = (i: number) => {
    const row = Math.floor(i / WALL.cols);
    const c = i % WALL.cols;
    return { row, x: WALL.x + ((row % 2 ? WALL.cols - 1 - c : c) - (WALL.cols - 1) / 2) * bw };
  };
  return {
    root,
    update(d, clock, { star }) {
      const come = smooth(-0.5, 0.5, d);
      digger.position.set(lerp(-4.5, 0.35, come), 0.015 * Math.sin(clock * 40), -3.45);
      digger.rotation.y = lerp(1.2, 0.12, come);
      (beacon.material as MeshBasicMaterial).color.set('#ff8a1a').multiplyScalar(Math.sin(clock * 14) > 0 ? 2.5 : 0.5);
      // Kepçe, sıradaki tuğlanın üstünde durur
      const f = clamp(((d - WALL.from) / (WALL.to - WALL.from)) * (n - 1), 0, n - 1);
      const [a, b] = [column(Math.floor(f)), column(Math.min(n - 1, Math.floor(f) + 1))];
      const away = smooth(WALL.to, WALL.to + 0.5, d);
      goal.set(lerp(a.x, b.x, f % 1) - 0.6 * away, 2.65 + 0.35 * away, WALL.z - 0.9 * away);
      root.updateMatrixWorld(true);
      const at = digger.worldToLocal(root.localToWorld(goal.clone()));
      at.y -= 0.55;
      top.rotation.y = Math.atan2(at.x, at.z) - Math.asin(clamp(0.3 / Math.hypot(at.x, at.z), -1, 1));
      const flat = Math.sqrt(Math.max(0, at.x * at.x + at.z * at.z - 0.09)) - 0.6;
      const high = at.y - 0.75;
      const r = clamp(Math.hypot(flat, high), 0.5, L1 + L2 - 0.02);
      const lift = Math.atan2(high, flat) + Math.acos(clamp((L1 * L1 + r * r - L2 * L2) / (2 * L1 * r), -1, 1));
      const bend = Math.PI - Math.acos(clamp((L1 * L1 + L2 * L2 - r * r) / (2 * L1 * L2), -1, 1));
      boom.rotation.x = -lift;
      stick.rotation.x = bend;
      bucket.rotation.x = lift - bend + 0.5 * Math.sin(clock * 9);
      for (let i = 0; i < n; i++) {
        const { row, x } = column(i);
        const y = bh * (row + 0.5);
        const t = d - lands(i) + 0.22;
        // Kepçeden düşer, yerine oturunca bir kez zıplar
        const fall = t < 0 ? -9 : t < 0.22 ? lerp(2.5, y, (t / 0.22) ** 2) : y + 0.03 * Math.max(0, Math.sin((t - 0.22) * 28)) * (t < 0.33 ? 1 : 0);
        m.makeScale(bw - 0.02, bh - 0.02, 0.24).setPosition(x + (row % 2 ? 0.04 : -0.04), fall, WALL.z);
        bricks.setMatrixAt(i, m);
      }
      bricks.instanceMatrix.needsUpdate = true;
      const up = smooth(WALL.to + 0.1, WALL.to + 0.28, d);
      notice.visible = up > 0;
      notice.scale.setScalar(up * (1 + 0.25 * Math.sin(Math.PI * up)));
      notice.position.set(WALL.x, 1.12, WALL.z + 0.14);
      notice.rotation.z = -0.05;
      cones.forEach((c, i) => c.scale.setScalar(smooth(-0.2 + i * 0.12, 0.1 + i * 0.12, d)));
      const head = star('head', new Vector3(0, 0.125, 0.01));
      hat.position.copy(root.worldToLocal(head));
      const over = root.worldToLocal(star('head', new Vector3(0, 0.3, 0.01))).sub(hat.position).normalize();
      hat.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), over);
      const face = root.worldToLocal(star('head', new Vector3(0, 0.125, 0.3))).sub(hat.position);
      hat.rotateY(Math.atan2(face.x, face.z));
    },
  };
}

const MAKE: Partial<Record<Legend, () => Prop>> = { ufo, roket, cenaze, haber, donma, var: varOda, belediye };

/** Absürt sevinçlerin eşyaları. Sahne atıştan önce kurulur, sevinç bitince kaldırılır. */
export class Esya {
  readonly group = new Group();
  private readonly made = new Map<Legend, Prop>();
  private on: Prop | null = null;

  /** Eşyayı görünmeden kurar; sevincin ilk karesi takılmaz */
  prepare(kind: string): Group | null {
    const make = MAKE[kind as Legend];
    if (!make || this.made.has(kind as Legend)) return null;
    const p = make();
    this.made.set(kind as Legend, p);
    return p.root;
  }

  /** s: golden beri geçen süre; at: golcünün durduğu yer ve yönü. kind null ise sahnede eşya yoktur */
  update(kind: Legend | null, s: number, at: { x: number; z: number; yaw: number }, clock: number, who: Actors): void {
    if (kind) this.prepare(kind);
    const p = (kind && this.made.get(kind)) ?? null;
    if (p !== this.on) {
      if (this.on) this.group.remove(this.on.root);
      if (p) this.group.add(p.root);
      this.on = p;
    }
    if (!p) return;
    p.root.position.set(at.x, 0, at.z);
    p.root.rotation.y = at.yaw;
    p.root.updateMatrixWorld(true);
    p.update(s - START, clock, who);
  }
}
