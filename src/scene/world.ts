import { Frustum, Matrix4, Quaternion, Raycaster, Vector2, Vector3, type Texture } from 'three';
import { Character, type Look } from '../actors/character';
import { fieldSpots } from '../actors/field';
import { FREEZE, HOPS, ROCKET, rocketRise, START } from '../actors/efsane';
import { Esya } from '../actors/esya';
import { isJoke, sceneOf, type Skit } from '../actors/saka';
import { Mendil } from '../actors/mendil';
import { Olta } from '../actors/olta';
import { ACTS, BEATS, danceOf, Deck, PARTIES, THUD, type Album, type Beat, type Party } from '../actors/party';
import { arrive, boneAt, FieldMan, guest, Keeper, Kicker, WallMan, type Celebration } from '../actors/players';
import { clash, RIVALS, rivalsFor } from '../actors/teams';
import type { Game } from '../core/game';
import { backName, BOOTS, byId, HAIR_COLORS, HAIRS, KITS, SKINS, type Look as Style } from '../core/locker';
import type { BallSkin } from '../core/progress';
import { BALL_R } from '../physics/constants';
import type { Setup } from '../physics/setup';
import { goalDir } from '../physics/strike';
import { clamp, smooth, type Vec3 } from '../physics/vec';
import type { View } from '../input/stroke';
import { RUNUP } from '../core/rules';
import { FIRE } from '../core/scoring';
import { sampleFlight, type Flight, type FlightEvent } from '../physics/simulate';
import type { Assets } from './assets';
import { makeBallMesh, type BallView } from './ball';
import { CameraRig } from './camera';
import { makeGoal, type Goal } from './goal';
import { ShotGuide } from './guide';
import { makeConfetti, makeWind, Particles, Target, Trail } from './juice';
import { makePitch, type Pitch } from './pitch';
import { makeStadium, type Stadium } from './stadium';
import { setShow, SHOW_TAIL, STEPS } from './show';
import type { Stage } from './stage';

const NUMBERS = [5, 8, 6, 9, 4, 3];
/** Sahadaki öteki oyuncular: önce ikinci duran top ustası, sonra eşli hücumcu ve savunmacılar */
const EXTRAS: { look: Look; home: boolean; number: number }[] = [
  { look: 'a', home: true, number: 8 }, { look: 'b', home: true, number: 9 }, { look: 'a', home: false, number: 2 }, { look: 'c', home: true, number: 11 },
  { look: 'c', home: false, number: 14 }, { look: 'a', home: true, number: 7 }, { look: 'b', home: false, number: 17 },
];
/** Bir rakibin kaldığı atış sayısı */
const STAY = 5;
const HOME = KITS[0]!.outfit;
/** Rakibin gol sevinçleri: eşyasız ve kısa olanlar */
const BRIEF = PARTIES.filter((k) => !danceOf(k));
/** Oyuncunun seçtiği forma, krampon ve sırtındaki ad */
const printed = (s: Style, name: string) => ({ ...byId(KITS, s.kit).outfit, number: s.number, boot: byId(BOOTS, s.boots).boot, ...(name.trim() && { name: backName(name) }) });
/** Yan hakem */
const REFEREE = { shirt: '#ffd21f', trim: '#14161c', shorts: '#14161c', socks: '#14161c', boots: '#14161c', ink: '#14161c', number: 4 };
/** Soyunma odasında bakılan yer */
export type Closeup = 'sirt' | 'ayak' | 'top' | 'yuz';

/** Bütün sahne: tek bir "atış zamanı"ndan her şeyin duruşunu üretir. */
export class World {
  readonly ball: BallView;
  readonly rig: CameraRig;
  private readonly pitch: Pitch;
  private readonly goal: Goal;
  private readonly stadium: Stadium;
  /** O an vuran; düelloda sıra rakipteyse onun oyuncusu */
  private kicker: Kicker;
  private readonly own: Kicker;
  /** Düellodaki rakibin oyuncusu ve takım arkadaşlarının iki forması */
  private guest: { kicker: Kicker; theirs: Texture[]; ours: Texture[] } | null = null;
  /** Rakibin kısa sevinci; oyuncunun sevinç sırasını tüketmez */
  private brief: Party | null = null;
  private readonly wall: WallMan[];
  private readonly keeper: Keeper;
  private readonly field: FieldMan[];
  private readonly mendil = new Mendil();
  private readonly olta = new Olta();
  private readonly esya = new Esya();
  /** Yan hakem yalnızca bir sevinçte görünür, sırası gelince kurulur */
  private referee: Character | null = null;
  /** Golcünün forması ve kramponunun rengi */
  private tint = { shirt: '#ffffff', boot: '#ffd21f' };
  /** Rakip formasını giyenler: baraj, kaleci, sahadaki rakipler */
  private readonly rivals: { c: Character; keeper: boolean; number: number }[];
  /** Kamera golcüye döndü mü */
  private starred = false;
  /** Yöre oyunlarının davulu, kaşığı ve alkışı */
  beat: (b: Beat) => void = () => {};
  private readonly deck: Deck;
  /** Sevincin geçen karedeki saniyesi; yere vurma anı bununla yakalanır */
  private partyAt = 0;
  /** Açılış gösterisinin saniyesi; null ise bitti */
  private intro: number | null = null;
  private readonly guide = new ShotGuide();
  private readonly target = new Target();
  private readonly trail = new Trail();
  private readonly confetti: ReturnType<typeof makeConfetti>;
  private readonly wind = makeWind();
  private readonly bits: Particles;
  private clock = 0;
  private flight: Flight | null = null;
  private readonly at = { p: { x: 0, y: BALL_R, z: 20 }, q: [0, 0, 0, 1] as [number, number, number, number] };
  private readonly spinRest = new Quaternion();
  private hype = 0;
  private hypeTo = 0;
  private yaw = 0;
  /** Mercek durumları: hız, ağır çekim ve çarpma */
  private rush = 0;
  private drama = 0;
  private jolt = 0;
  private party = 0;
  private partyTint = '#d8ff3e';
  private ember = 0;
  private readonly ray = new Raycaster();
  private readonly frustum = new Frustum();
  /** Sahadaki rakip ve bu oyunun ilk rakibi */
  private rival = 0;
  private first = -1;
  /** Sıradaki rakibin önceden dikilen formaları */
  private readonly sewn = new Map<number, Texture>();
  private sewnFor = -1;
  private home = HOME;
  private foes = rivalsFor(HOME);
  /** Üstündeki forma ve takım arkadaşlarınınki; aynıysa yeniden dikilmez */
  private worn = '';
  private mates = '';
  private styled = '';
  /** Soyunma odası açıksa oyuncunun neresine bakıldığı ve çevresinde dönülen açı */
  private closeup: { at: Closeup; spin: number } | null = null;

  constructor(private readonly stage: Stage, private readonly assets: Assets, private readonly calm: boolean, album?: Album) {
    this.deck = new Deck(Math.random, album);
    const { scene, q } = stage;
    this.pitch = makePitch(assets.texture('grass'), assets.texture('grass-normal'), q.tufts);
    this.goal = makeGoal();
    this.stadium = makeStadium(q.puffs, stage.renderer);
    this.ball = makeBallMesh(q.name === 'low' ? 512 : 1024);
    scene.add(this.pitch.group, this.goal.group, this.stadium.group, this.ball.mesh);
    this.kicker = this.own = new Kicker(new Character(assets, 'c', { ...HOME, number: 10 }));
    const looks: Look[] = ['b', 'a', 'c', 'b', 'a', 'c'];
    this.wall = looks.map((l, i) => new WallMan(new Character(assets, l, { ...RIVALS[0]!.team, number: NUMBERS[i]! }, 512)));
    this.keeper = new Keeper(new Character(assets, 'keeper', { ...RIVALS[0]!.keeper, number: 1 }));
    this.field = EXTRAS.slice(0, q.extras).map((e, i) => new FieldMan(new Character(assets, e.look, { ...(e.home ? HOME : RIVALS[0]!.team), number: e.number }, 512), e.home, i, EXTRAS.slice(0, i).filter((x) => x.home).length, !EXTRAS.slice(i + 1, q.extras).some((x) => x.home)));
    this.rivals = [
      ...this.wall.map((w, i) => ({ c: w.c, keeper: false, number: NUMBERS[i]! })), { c: this.keeper.c, keeper: true, number: 1 },
      ...this.field.flatMap((m, i) => (m.home ? [] : [{ c: m.c, keeper: false, number: EXTRAS[i]!.number }])),
    ];
    scene.add(this.mendil.mesh, this.olta.mesh, this.esya.group, this.kicker.c.group, ...this.rivals.map((r) => r.c.group), ...this.field.filter((m) => m.home).map((m) => m.c.group));
    this.confetti = makeConfetti(calm ? 0 : q.name === 'low' ? 120 : 260);
    this.bits = new Particles(q.particles);
    scene.add(this.guide.group, this.target.mesh, this.trail.mesh, this.confetti.mesh, this.wind.mesh, this.bits.points);
    this.rig = new CameraRig(stage.camera, calm);
    this.stadium.away(RIVALS[0]!.fans);
  }

  /** Sıradaki gol sevinci */
  get act(): Party {
    return this.brief ?? this.deck.next;
  }

  dress(skin: BallSkin): void {
    this.ball.dress(skin);
    this.trail.dress(skin.trail);
    this.partyTint = skin.trail;
  }

  lookAt(at: Closeup | null, spin: number): void {
    this.closeup = at && { at, spin };
    this.stage.fill(at === 'yuz');
    this.pitch.fine(!!at);
  }

  /** Vuranı giydirir. full: takım arkadaşları ve karışan rakip de değişir (soyunma odasında gezerken beklenir). */
  wear(s: Style, name: string, full = true): void {
    if (this.kicker !== this.own) this.side(true);
    const kit = byId(KITS, s.kit);
    const boot = byId(BOOTS, s.boots).boot;
    this.tint = { shirt: kit.outfit.shirt, boot: boot.base };
    const worn = [s.kit, s.boots, s.number, name].join('|');
    if (worn !== this.worn) {
      this.worn = worn;
      const c = this.kicker.c;
      c.wear(c.sew(printed(s, name)));
    }
    const styled = [s.skin, s.hair, s.hairColor, !!this.assets.model('hair')].join('|');
    if (styled !== this.styled) {
      this.styled = styled;
      this.kicker.c.style(byId(SKINS, s.skin), byId(HAIRS, s.hair), byId(HAIR_COLORS, s.hairColor).color);
    }
    const mates = `${s.kit}|${s.number}`;
    if (!full || mates === this.mates) return;
    this.mates = mates;
    this.home = kit.outfit;
    this.foes = rivalsFor(this.home);
    // Aynı numara iki kişide olmaz
    this.field.forEach((m, i) => {
      const n = EXTRAS[i]!.number;
      if (m.home) m.c.wear(m.c.sew({ ...this.home, number: n === s.number ? 20 : n }));
    });
    if (this.guest) this.guest.ours = this.team.map(({ m }) => m.c.kit);
    if (clash(this.home, RIVALS[this.rival]!.team)) this.change(this.foes[0]!);
  }

  /** Düellodaki rakip kendi oyuncusuyla gelir. Formalar maçtan önce dikilir, sıra değişirken oyun takılmaz. */
  invite(s: Style, name: string): void {
    this.dismiss();
    const kit = byId(KITS, s.kit).outfit;
    const kicker = new Kicker(new Character(this.assets, 'c', printed(s, name)));
    kicker.c.style(byId(SKINS, s.skin), byId(HAIRS, s.hair), byId(HAIR_COLORS, s.hairColor).color);
    kicker.c.group.visible = false;
    this.stage.scene.add(kicker.c.group);
    const theirs = this.team.map(({ m, n }) => m.c.sew({ ...kit, number: n === s.number ? 20 : n }));
    for (const t of [kicker.c.kit, ...theirs]) this.stage.renderer.initTexture(t);
    this.guest = { kicker, theirs, ours: this.team.map(({ m }) => m.c.kit) };
    void this.stage.warm(kicker.c.group);
    // Baraj iki takımla da karışmasın
    const both = this.foes.filter((i) => !clash(kit, RIVALS[i]!.team));
    if (both.length) this.foes = both;
    const next = this.foes[(this.first + 1) % this.foes.length]!;
    if (next !== this.rival) this.change(next);
  }

  get invited(): boolean {
    return !!this.guest;
  }

  /** Rakip gider, sahne oyuncunundur. */
  dismiss(): void {
    if (!this.guest) return;
    this.side(true);
    const { kicker, theirs } = this.guest;
    kicker.c.group.removeFromParent();
    kicker.c.dispose();
    for (const t of theirs) t.dispose();
    this.guest = null;
    this.foes = rivalsFor(this.home);
  }

  /** Vuruş sırası: vuran ve takım arkadaşları değişir. */
  private side(mine: boolean, seed = 0): void {
    this.brief = mine ? null : BRIEF[seed % BRIEF.length]!;
    const g = this.guest;
    const now = mine || !g ? this.own : g.kicker;
    if (now === this.kicker) return;
    this.kicker.c.group.visible = false;
    this.kicker = now;
    this.team.forEach(({ m }, i) => m.c.swap((mine ? g!.ours : g!.theirs)[i]!));
  }

  /** Sahadaki takım arkadaşları ve numaraları */
  private get team(): { m: FieldMan; n: number }[] {
    return this.field.flatMap((m, i) => (m.home ? [{ m, n: EXTRAS[i]!.number }] : []));
  }

  private get cast(): Character[] {
    return [this.kicker.c, ...this.wall.map((w) => w.c), this.keeper.c, ...this.field.map((m) => m.c), ...(this.referee ? [this.referee] : [])];
  }

  /** Herkesi bir kez çizdirir: gölgelerin gölgelendiricileri oyun sırasında değil açılışta derlenir. */
  rehearse(): void {
    const was = this.cast.map((c) => c.group.visible);
    this.cast.forEach((c) => {
      c.group.visible = true;
      c.reveal();
    });
    this.stage.render();
    this.cast.forEach((c, i) => (c.group.visible = was[i]!));
  }

  /** Topun ekrandaki yeri, piksel */
  ballOnScreen(): { x: number; y: number } {
    const p = this.ball.mesh.position.clone().project(this.stage.camera);
    return { x: (p.x * 0.5 + 0.5) * innerWidth, y: (0.5 - p.y * 0.5) * innerHeight };
  }

  /** Fiskeyi okumak için o anki bakış */
  get view(): View {
    return {
      goal: (x, y) => this.goalPoint(x, y),
      screen: (p: Vec3) => {
        const q = new Vector3(p.x, p.y, p.z).project(this.stage.camera);
        return { x: (q.x * 0.5 + 0.5) * innerWidth, y: (0.5 - q.y * 0.5) * innerHeight };
      },
      height: innerHeight,
    };
  }

  /** Ekrandaki noktanın kale düzlemindeki karşılığı. Kalenin önüne, yere düşen nokta topun oradan geçip gideceği yere uzatılır. */
  private goalPoint(px: number, py: number): { x: number; y: number; short: number } | null {
    const { x, z } = this.at.p;
    this.ray.setFromCamera(new Vector2((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2), this.stage.camera);
    const { origin: o, direction: d } = this.ray.ray;
    if (d.z > -0.01) return null;
    const k = -o.z / d.z;
    const y = o.y + d.y * k;
    if (y >= 0.12) return { x: o.x + d.x * k, y, short: 0 };
    const g = -o.y / d.y;
    const gz = o.z + d.z * g;
    if (z - gz < 0.5) return null;
    return { x: x + ((o.x + d.x * g - x) * z) / (z - gz), y: 0.11, short: clamp(gz / z, 0, 1) };
  }

  /** i. rakip oyuncunun o takımdaki forması */
  private sew(rival: number, i: number): Texture {
    if (this.sewnFor !== rival) {
      for (const t of this.sewn.values()) t.dispose();
      this.sewn.clear();
      this.sewnFor = rival;
    }
    let t = this.sewn.get(i);
    if (!t) {
      const r = RIVALS[rival]!;
      const man = this.rivals[i]!;
      t = man.c.sew({ ...(man.keeper ? r.keeper : r.team), number: man.number });
      this.stage.renderer.initTexture(t);
      this.sewn.set(i, t);
    }
    return t;
  }

  private change(now: number): void {
    this.rivals.forEach((m, i) => m.c.wear(this.sew(now, i)));
    // Giyilen dokular artık oyuncuların malıdır
    this.sewn.clear();
    this.rival = now;
    this.stadium.away(RIVALS[now]!.fans);
  }

  /** Her oyun başka rakiple başlar, her beş atışta rakip değişir. Formalar takılma olmasın diye atış atış hazırlanır. */
  private meet(index: number): void {
    if (index === 0) this.first++;
    const turn = Math.max(0, this.first) + Math.floor(index / STAY);
    const foe = (k: number) => this.foes[k % this.foes.length]!;
    if (foe(turn) !== this.rival) this.change(foe(turn));
    const next = foe(turn + 1);
    const step = index % STAY;
    for (let i = 0; i < this.rivals.length; i++) if (i % STAY === step) this.sew(next, i);
  }

  /** mult: hedef vurulursa gelecek çarpan. Düelloda mine: sıra oyuncuda, again: aynı frikiğin ikinci vuruşu */
  setSetup(s: Setup, mult: number, mine = true, again = false): void {
    this.flight = null;
    if (!again) this.meet(s.index);
    this.stadium.change();
    this.pitch.setup(s);
    this.stage.focus(s.ball);
    this.keeper.place(s);
    this.target.setup(s, mult);
    this.wall.forEach((w, i) => w.place(s, i));
    // Sevinç bitince ya da geçilince hemen yeni atış gelir; görüldüğü burada da yazılmazsa hep aynısı oynar
    if (this.starred && !this.brief) this.deck.shown();
    this.starred = false;
    this.side(mine, s.seed);
    // Zorlanan cihazda saha seyrelir; yöre oyunları eksik takımla oynanmaz
    const few = this.stage.strained && !danceOf(this.act);
    const prop = this.esya.prepare(this.act);
    if (!this.referee && sceneOf(this.act)?.guest?.who === 'hakem') {
      this.referee = new Character(this.assets, 'b', REFEREE, 512);
      this.stage.scene.add(this.referee.group);
    }
    if (this.referee) this.referee.group.visible = false;
    if (prop) void this.stage.warm(prop);
    const spots = fieldSpots(s, few ? 2 : this.field.length);
    this.field.forEach((m, i) => m.place(spots[i]));
    this.goal.net.reset();
    this.at.p = { x: s.ball.x, y: BALL_R, z: s.ball.z };
    this.spinRest.setFromAxisAngle(new Vector3(0.4, 0.8, 0.45).normalize(), (s.seed % 628) / 100);
    this.hypeTo = 0.16;
    this.party = 0;
    this.rig.snap();
  }

  /** age: vuruş anında ekrandaki dizilişin yaşı */
  shoot(f: Flight, age: number): void {
    this.flight = f;
    this.target.shift(age, f.age - RUNUP, this.clock);
    for (const m of this.field) m.follow(f);
    this.yaw = f.path.yaw;
    this.hypeTo = 0.45;
  }

  startReplay(f: Flight): void {
    this.goal.net.reset();
    this.rig.chooseReplay(f);
  }

  /** Çarpma anlarının görüntüsü: çim, kıvılcım, sarsıntı */
  impact(e: FlightEvent, replay: boolean, fire: boolean): void {
    // Sakin vuruşta 0, en sert vuruşta 1
    const hard = clamp((e.speed - 25) / 13, 0, 1);
    const back = { x: 0, y: 0.6, z: 0.5 };
    if (e.type === 'kick') {
      this.bits.burst('grass', e.p, 40 + Math.round(40 * hard), { x: -e.p.x / 40, y: 0.8, z: -0.7 });
      if (fire) this.bits.burst('spark', e.p, 30, back, '#ff8a2a');
      if (hard > 0.4) this.bits.burst('spark', e.p, Math.round(40 * hard), back);
      if (!replay) {
        this.rig.kick(0.05 + 0.1 * hard, 4 + 9 * hard);
        this.jolt = 0.25 + 0.75 * hard;
      }
      this.rush = 0.7 + 0.35 * hard;
    } else if (e.type === 'post') {
      this.bits.burst('spark', e.p, 60, back);
      this.rig.kick(0.09, 3);
      this.jolt = 1;
    } else if (e.type === 'wall' || e.type === 'keeper') {
      this.bits.burst('hit', e.p, 14, back, '#cfe6ff');
      this.rig.kick(0.03);
    } else if (e.type === 'goal') {
      this.bits.burst('spark', e.p, fire ? 70 : 36, { x: 0, y: 0.5, z: 0.7 }, fire ? '#ff8a2a' : this.partyTint);
      this.rig.kick(0.07, 4);
      this.jolt = 0.8;
      this.cheer(1);
      this.party = 1;
    } else if (e.type === 'land') {
      this.bits.burst('grass', e.p, 26, { x: 0, y: 0.9, z: 0.5 });
      this.rig.kick(0.02);
    } else if (e.type === 'ground' && e.speed > 3) this.bits.burst('grass', e.p, 8);
  }

  /** Açılış gösterisini s anına getirir; null bitirir ve her şeyi yerine koyar. */
  opening(s: number | null): void {
    if (s !== null && s >= SHOW_TAIL) s = null;
    if (s === null && this.intro === null) return;
    this.intro = s;
    setShow(s);
    this.goal.light(0.12 + 0.88 * this.stage.power());
    this.hypeTo = s === null ? 0.16 : s < STEPS[1].at ? 0 : s < STEPS[2].at ? 0.3 : 0.75;
    if (s === null) {
      this.stage.power();
      this.keeper.c.group.visible = true;
    }
  }

  /** Sahneli sevinçlerin eşyaları, parıltıları ve konuğu */
  private legend(party: Celebration | null, at: { x: number; z: number; yaw: number } | null, clock: number, eye: Vector3, sdt: number): void {
    const scene = party && sceneOf(party.kind);
    const kind = scene ? (party.kind as Skit) : null;
    const mates = this.field.filter((m) => m.home).sort((a, b) => a.rank - b.rank).map((m) => (n: string, o?: Vector3) => m.bone(n, o));
    const invited = scene?.guest ? (scene.guest.who === 'kaleci' ? this.keeper.c : this.referee) : null;
    if (this.referee) this.referee.group.visible = invited === this.referee;
    if (invited && at) {
      const { side, front, look } = scene!.guest!;
      const [sin, cos] = [Math.sin(at.yaw), Math.cos(at.yaw)];
      invited.group.visible = true;
      guest(invited, party!.kind, { x: at.x + sin * front + cos * side, z: at.z + cos * front - sin * side, yaw: at.yaw }, party!.s, eye, look);
    }
    this.esya.update(kind, party?.s ?? 0, at ?? { x: 0, z: 0, yaw: 0 }, clock, { star: (n, o) => this.kicker.bone(n, o), mate: mates[0] ?? null, mates, guest: invited && ((n, o) => boneAt(invited, n, o)), eye, ...this.tint });
    if (!kind || !at) return;
    const d = party!.s - START;
    const [sin, cos] = [Math.sin(at.yaw), Math.cos(at.yaw)];
    const spot = (side: number, front: number, y: number) => ({ x: at.x + sin * front + cos * side, y, z: at.z + cos * front - sin * side });
    if (sdt <= 0) return;
    if (kind === 'roket' && d > 0.3 && d < ROCKET.land && this.bits) for (const s of ['L', 'R']) this.bits.burst('ember', this.kicker.bone('foot' + s), rocketRise(d) > 0.05 ? 2 : 1, { x: 0, y: -2.5, z: 0 });
    // Işınlandığı yerde mavi parıltı kalır
    if (kind === 'donma' && d < FREEZE.back + 0.1) for (const [t, side, front] of HOPS) if (d >= t && d - sdt < t) this.bits.burst('spark', spot(side, front, 1.1), 26, { x: 0, y: 0.1, z: 0 }, '#5ad1ff');
  }

  private enter(s: number): void {
    const t = s - STEPS[3].at;
    const run = (c: Character, way: number, late: number) => {
      c.group.visible &&= t > 0;
      if (c.group.visible) arrive(c, way, t - late);
    };
    run(this.kicker.c, 1, 0);
    this.wall.forEach((w, i) => run(w.c, -1, 0.05 * i));
    this.keeper.c.group.visible = true;
    run(this.keeper.c, -1, 0.1);
    // Vuranın yanındaki oyuncu sağdan gelir, kameranın önünden geçmez
    this.field.forEach((m, i) => run(m.c, m.home && i ? 1 : -1, 0.06 * i));
  }

  scoreboard(big: string, small: string): void {
    this.stadium.board(big, small);
  }

  celebrate(bullseye: boolean): void {
    this.confetti.fire(this.clock);
    if (bullseye) this.target.hit(this.clock);
  }

  cheer(level: number): void {
    this.hypeTo = level;
  }

  /** dt gerçek zaman, sdt sahne zamanı (ağır çekimde daha küçük) */
  update(game: Game, dt: number, sdt: number, clock: number): void {
    const { phase, setup, t } = game;
    this.clock = clock;
    const f = this.flight;
    const ball = this.ball.mesh;
    const eye = this.stage.camera.position;
    if (f && t >= 0) sampleFlight(f, t, this.at);
    else {
      this.at.p = { x: setup.ball.x, y: BALL_R, z: setup.ball.z };
      this.at.q = [0, 0, 0, 1];
    }
    const { p, q } = this.at;
    ball.position.set(p.x, p.y, p.z);
    ball.quaternion.set(...q).multiply(this.spinRest);

    // Çizim sürerken oyuncu gövdesini nişana çevirir
    const aimX = game.strike ? game.strike.x : 0;
    const want = Math.atan2(aimX - setup.ball.x, setup.ball.z) - Math.atan2(-setup.ball.x, setup.ball.z);
    if (!f) this.yaw += (want - this.yaw) * (1 - Math.exp(-dt * 18));
    this.kicker.shift = 0.66 * clamp((1 - this.stage.camera.aspect) / 0.3, 0, 1);
    this.kicker.place(setup, this.yaw);
    const scored = !!f && f.outcome === 'goal' && t > f.decided;
    // Golcü barajın olmadığı yandaki köşeye doğru koşar
    const d = goalDir(setup.ball);
    const side = -setup.wallSide;
    // Kale önü sahneleri kamera golcüye dönünce kaleye taşınır
    const place = game.party ? sceneOf(this.act)?.at : undefined;
    const party: Celebration | null = scored && phase !== 'replay' ? {
      kind: this.act, s: t - f.decided, decided: f.decided, at: place, yaw: place ? 0 : Math.atan2(d.x * 0.42 - d.z * side * 0.9, d.z * 0.42 + d.x * side * 0.9),
    } : null;
    this.kicker.c.smile(party ? smooth(0.2, 0.7, party.s) : 0);
    if (party) this.kicker.celebrate(t, clock, party, eye);
    else if (f) this.kicker.update(t, clock, phase === 'replay', phase === 'replay');
    else this.kicker.aim(game.armed, dt, clock);
    this.mendil.update(party?.kind === 'halay' && game.party ? this.kicker.fingers() : null, sdt);
    // Yakından bakılırken bekleme hareketinin birkaç santimlik boşluğu görünmesin
    if (this.closeup) this.kicker.c.rig.ground();
    // Kamera topun peşine takılırken vuranın içinden geçmez
    const k = this.kicker.c.group;
    k.visible = !f || !!party || t < 0.12 || Math.hypot(eye.x - k.position.x, eye.z - k.position.z) > 5;
    const pre = f ? t : -9;
    const lost = f?.outcome === 'goal' ? t - f.decided : -1;
    for (const w of this.wall) w.update(pre, clock, ball.position, eye, lost);
    const end = party && { ...this.kicker.star(party, 9), kind: party.kind };
    for (const m of this.field) m.update(pre, clock, ball.position, eye, end, game.party);
    const fish = party?.kind === 'balik' && game.party ? this.field.find((m) => m.first) : null;
    if (fish) this.olta.update(party!.s, party!.yaw, this.kicker.fingers(), fish.mouth());
    else this.olta.mesh.visible = false;
    const star = party && game.party ? { ...this.kicker.star(party), s: party.s, cam: ACTS[party.kind].cam } : null;
    if (star) {
      const { act, thud, drag } = ACTS[party!.kind];
      const u = party!.s - act;
      const at = { x: star.x, y: 0.04, z: star.z };
      if (drag && u > (thud ?? 0.12) && u < drag && sdt > 0) this.bits.burst('grass', at, 3, { x: Math.sin(star.yaw) * 0.8, y: 0.5, z: Math.cos(star.yaw) * 0.8 });
      if (thud && u >= thud && this.partyAt < thud) {
        this.bits.burst('grass', at, 24, { x: 0, y: 0.8, z: 0 });
        this.rig.kick(0.05);
      }
      const dance = danceOf(party!.kind);
      if (dance)
        for (const [at, beat] of BEATS[dance])
          if (this.partyAt + act < at && u + act >= at) {
            this.beat(beat);
            if (beat !== 'vur') continue;
            const [front, side] = THUD[dance];
            const [sin, cos] = [Math.sin(star.yaw), Math.cos(star.yaw)];
            const spot = { x: star.x + sin * front + cos * side, y: 0.04, z: star.z + cos * front - sin * side };
            // Parlatılan krampon ışıldar, ötekilerde çim kalkar
            if (dance === 'donma' || (isJoke(dance) && !sceneOf(dance)!.thud)) continue;
            if (dance === 'krampon') this.bits.burst('spark', { ...spot, y: 0.2 }, 26, { x: 0, y: 0.6, z: 0 }, '#fff3b0');
            else this.bits.burst('grass', spot, 24, { x: 0, y: 0.8, z: 0 });
            if (dance !== 'krampon') this.rig.kick(dance === 'dev' ? 0.16 : 0.05);
          }
      this.partyAt = u;
    } else {
      if (this.starred && !this.brief) this.deck.shown();
      this.partyAt = 0;
    }
    if (star && !this.starred && !sceneOf(party!.kind)?.quiet) this.confetti.fire(clock, star.x - Math.sin(star.yaw) * 4, star.z - Math.cos(star.yaw) * 4, 3.6);
    this.starred = !!star;
    this.keeper.follow(f);
    this.keeper.update(pre, clock, dt, game.armed, ball.position);
    this.legend(party && game.party ? party : null, end, clock, eye, sdt);
    if (this.intro !== null) this.enter(this.intro);
    this.goal.net.update(sdt, p);

    // Rakibin çizgisi gösterilmez
    this.guide.update(game.mine && (phase === 'aim' || phase === 'run') ? game.path : null, clock, eye);
    this.target.update(clock, f ? f.age + t : game.age);
    if (this.intro !== null) this.target.mesh.visible = false;
    const fire = game.fire || (phase === 'replay' && game.who.streak > FIRE);
    this.trail.update(f, t, fire, clock, eye);
    this.confetti.update(clock);
    this.wind.update(clock, setup.wind);
    if (fire && f && t > 0 && t < f.decided && sdt > 0) {
      this.ember += sdt * 130;
      const n = Math.floor(this.ember);
      this.ember -= n;
      // Korlar topun bu karede geçtiği yola eşit dağılır
      const spot = { p: { x: 0, y: 0, z: 0 }, q: [0, 0, 0, 1] as typeof this.at.q };
      for (let i = 0; i < n; i++) {
        sampleFlight(f, Math.max(0, t - (sdt * i) / n), spot);
        this.bits.burst('ember', spot.p, 1);
      }
    }
    this.bits.update(sdt);
    this.hype += (this.hypeTo - this.hype) * (1 - Math.exp(-dt * 3));
    this.stadium.update(clock, this.hype);
    this.party = Math.max(0, this.party - dt * 0.5);
    this.stadium.party(Math.min(1, this.party * 2), fire ? '#ff5a1f' : this.partyTint);
    this.pitch.update(clock);
    const root = this.kicker.c.rig.root.clone().applyAxisAngle(new Vector3(0, 1, 0), k.rotation.y).add(k.position);
    const closeup = this.closeup && { ...this.closeup, x: this.closeup.at === 'top' ? p.x : root.x, z: this.closeup.at === 'top' ? p.z : root.z, yaw: k.rotation.y };
    this.rig.update({ phase, setup, t, time: f?.path.time ?? 1, ball: ball.position, dramatic: game.dramatic, scored, star, intro: this.intro, closeup }, dt, clock);

    const cam = this.stage.camera;
    cam.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const zoom = Math.tan((cam.fov * Math.PI) / 360);
    for (const c of this.cast) c.detail(this.frustum, cam.position, zoom);
    for (const m of this.field) {
      m.cull(this.frustum);
      if (this.closeup) m.c.group.visible = false;
    }

    // Mercek: uçuşta hız, kıl payı anda ağır zaman, çarpmada renk saçılması
    const flying = phase === 'flight' && !!f && t < f.decided && !game.dramatic;
    this.rush += ((flying ? 0.45 : 0) - this.rush) * (1 - Math.exp(-dt * 6));
    this.drama += ((game.dramatic ? 1 : 0) - this.drama) * (1 - Math.exp(-dt * 14));
    this.jolt *= Math.exp(-dt * 6);
    const c = ball.position.clone().project(this.stage.camera);
    const calm = this.calm ? 0 : 1;
    this.stage.lens.set(this.rush * calm, this.drama * 0.6, this.jolt * calm, { x: clamp(c.x * 0.5 + 0.5, 0.2, 0.8), y: clamp(c.y * 0.5 + 0.5, 0.2, 0.8) });
  }

  resize(): void {
    this.bits.resize(this.stage.renderer.domElement.height);
  }
}
