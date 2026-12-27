import { Bone, Group, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { settle } from '../src/actors/moves';
import { ACTS, BEATS, cheer, gatherAt, matePose, PARTIES, partyPose, rod, turnIn } from '../src/actors/party';
import { bier, FREEZE, grow, HOPS, KEEPER, LEGENDS, POP, ROCKET, rocketRise, START, UFO, ufoRise, WALL } from '../src/actors/efsane';
import { Rig } from '../src/actors/rig';

// Projede Node tipleri yok
const { readFileSync } = (await import('node:fs' as string)) as { readFileSync(u: URL): Uint8Array };

/** Oyuncu modelinin iskeleti; ağı ve dokusu okunmaz */
function rig(): Rig {
  const buf = readFileSync(new URL('../public/assets/player-c.glb', import.meta.url));
  const { nodes } = JSON.parse(new TextDecoder().decode(buf.subarray(20, 20 + new DataView(buf.buffer, buf.byteOffset).getUint32(12, true)))) as { nodes: { name?: string; children?: number[]; translation?: [number, number, number] }[] };
  const bones = nodes.map((n) => {
    const b = new Bone();
    b.name = n.name ?? '';
    if (n.translation) b.position.set(...n.translation);
    return b;
  });
  nodes.forEach((n, i) => n.children?.forEach((c) => bones[i]!.add(bones[c]!)));
  const g = new Group();
  g.add(...bones.filter((b) => !b.parent));
  return new Rig(g);
}

/** Halayda omuz omuza duruş bitip ellerin yeniden tutuştuğu an */
const STAMP_END = 2.9;
const DEG = 180 / Math.PI;
/** Eklemin öne arkaya bükümü ve bunun dışına sapması, derece */
function split(q: Quaternion): [bend: number, aside: number] {
  const n = Math.hypot(q.x, q.w) || 1;
  const a = 2 * Math.atan2(q.x, q.w);
  return [Math.atan2(Math.sin(a), Math.cos(a)) * DEG, 2 * Math.acos(Math.min(1, n)) * DEG];
}

function check(r: Rig, what: string): void {
  r.fk();
  for (const s of ['L', 'R']) {
    const [knee, kneeAside] = split(r.local[Rig.id('lowerLeg' + s)]!);
    const [ankle, ankleAside] = split(r.local[Rig.id('foot' + s)]!);
    expect(kneeAside, `${what} diz yana kırık`).toBeLessThan(15);
    expect(knee, `${what} diz tersine`).toBeGreaterThan(-4);
    expect(ankleAside, `${what} bilek yana kırık`).toBeLessThan(28);
    expect(ankle, `${what} ayak ucu fazla yukarıda`).toBeGreaterThan(-42);
    expect(ankle, `${what} ayak ucu fazla aşağıda`).toBeLessThan(66);
    expect(r.pos[Rig.id('toe' + s)]!.y, `${what} ayak çimin altında`).toBeGreaterThan(0);
  }
}

describe('gol sevinci', () => {
  const [a, b] = [rig(), rig()];

  it.each(PARTIES)('%s: ayaklar ve dizler hiçbir karede yamulmaz', (kind) => {
    for (let s = 0; s < 4.2 + (ACTS[kind].extra ?? 0); s += 1 / 30) {
      partyPose(a, b, kind, s);
      check(a, `golcü ${s.toFixed(2)} s`);
      if (ACTS[kind].team === 'halka' || s < ACTS[kind].act) continue;
      for (const who of ['hilal', 'sira', 'sahne'].includes(ACTS[kind].team) ? [1, 2, 3, 4] : [1]) {
        matePose(a, kind, s, who);
        check(a, `arkadaş ${who} ${s.toFixed(2)} s`);
      }
    }
  });

  it("Kırşehir'in gülleri: kollar kalkar, takım çömelir, dipte golcüye döner, ayağa kalkıp biter", () => {
    const at = (s: number, who = 0) => {
      if (who) matePose(a, 'guller', s, who);
      else partyPose(a, b, 'guller', s);
      a.fk();
      return { hips: a.pos[0]!.y, hand: a.pos[Rig.id('handR')]!.y - a.pos[Rig.id('upperArmR')]!.y, foot: a.pos[Rig.id('footR')]!.z - a.pos[Rig.id('footL')]!.z };
    };
    const [up, low, end] = [at(1.85), at(3.1), at(4.9)];
    expect(up.hand).toBeGreaterThan(0.1);
    expect(up.hips - low.hips).toBeGreaterThan(0.45);
    expect(end.hips).toBeGreaterThan(low.hips + 0.3);
    expect(end.foot).toBeGreaterThan(0.25);
    for (const who of [1, 2, 3, 4]) expect(at(3.1, who).hips).toBeLessThan(at(1.85, who).hips - 0.25);
    expect(turnIn('guller', 3.1, 0)).toBeGreaterThan(turnIn('guller', 1.85, 0) + 0.4);
    // Son vuruş, ayağın yere indiği ana denk gelir
    expect(BEATS.guller.at(-1)![1]).toBe('vur');
    expect(at(BEATS.guller.at(-1)![0] + 0.02).foot).toBeGreaterThan(0.25);
  });

  it('kolbastı: kürek çeker, çömelir, hep birlikte sıçrar, davulla iner ve yumruğu havada biter', () => {
    const at = (s: number, who = 0) => {
      if (who) matePose(a, 'kolbasti', s, who);
      else partyPose(a, b, 'kolbasti', s);
      a.fk();
      const y = (n: string) => a.pos[Rig.id(n)]!.y;
      return { hips: a.pos[0]!.y, foot: Math.min(y('footL'), y('footR')) - a.sole, fist: y('handR') - y('head'), left: y('handL') - y('head') };
    };
    const land = BEATS.kolbasti.at(-1)!;
    expect(land[1]).toBe('vur');
    for (const who of [0, 1, 2, 3, 4]) {
      expect(at(3.5, who).hips).toBeLessThan(at(1.9, who).hips - 0.25);
      expect(at(land[0] - 0.24, who).foot, 'sıçramıyor').toBeGreaterThan(0.2);
      expect(at(land[0] + 0.03, who).foot, 'inmiyor').toBeLessThan(0.03);
      const end = at(4.8, who);
      expect(end.fist, 'yumruk inik').toBeGreaterThan(0.1);
      expect(end.left).toBeLessThan(-0.2);
    }
    // Kürekte eller sırayla öne gider
    const front = (s: number) => (partyPose(a, b, 'kolbasti', s), a.fk(), a.pos[Rig.id('handL')]!.z - a.pos[Rig.id('handR')]!.z);
    expect(front(2.0) * front(2.2)).toBeLessThan(0);
  });

  it('topal: golcü elini bacağına koyup seker, tek ayakta duraksar, doğrulup biter; basan ayak kaymaz', () => {
    const at = (s: number) => {
      partyPose(a, b, 'topal', s);
      a.fk();
      const pos = a.pos.map((p) => p.clone());
      return (n: string) => pos[Rig.id(n)]!.clone();
    };
    const drop = at(2.1);
    const thigh = drop('upperLegR').lerp(drop('lowerLegR'), 0.66);
    expect(drop('handR').distanceTo(thigh), 'el bacakta değil').toBeLessThan(0.25);
    const wait = at(3.12);
    expect(wait('footR').y - a.sole, 'tek ayakta durmuyor').toBeGreaterThan(0.18);
    expect(wait('footL').y - a.sole).toBeLessThan(0.02);
    const end = at(4.8);
    expect(end('head').y).toBeGreaterThan(drop('head').y + 0.1);
    for (const h of ['handL', 'handR']) expect(end(h).y).toBeGreaterThan(end('head').y);
    // Davulla basılan sağ ayak, vuruş boyunca olduğu yerde kalır
    for (const n of [1, 2]) expect(at(1.5 + n * 0.5 + 0.03)('footR').distanceTo(at(1.5 + n * 0.5 + 0.18)('footR'))).toBeLessThan(0.03);
  });

  it('halay: tutuşan eller her karede buluşur, birlikte çöküp sıçrarlar, eller havada biter', () => {
    const at = (s: number, who: number) => {
      const r = who % 2 ? b : a;
      matePose(r, 'halay', s, who, who === 4);
      r.fk();
      // Sıradaki yerine kaydırılmış
      const shift = gatherAt({ x: 0, z: 0, yaw: 0 }, 'halay', who - 1).x * (who ? 1 : 0);
      return (n: string) => r.pos[Rig.id(n)]!.clone().add(new Vector3(shift, 0, 0));
    };
    for (let s = 1.3; s < 5; s += 1 / 30) {
      const d = s - 1.2;
      if (d > 1.4 && d < STAMP_END) continue;
      for (const who of [0, 1, 2, 3]) expect(at(s, who)('handL').distanceTo(at(s, who + 1)('handR')), `${s.toFixed(2)} s, ${who}. el kopuk`).toBeLessThan(0.17);
    }
    for (const who of [0, 1, 2, 3, 4]) {
      expect(at(3.05, who)('hips').y).toBeLessThan(at(1.9, who)('hips').y - 0.25);
      expect(Math.min(at(3.95, who)('footL').y, at(3.95, who)('footR').y) - a.sole).toBeGreaterThan(0.1);
      const end = at(4.8, who);
      for (const h of ['handL', 'handR']) expect(end(h).y).toBeGreaterThan(end('head').y);
    }
  });

  it('balık: golcü geriye yaslanıp çeker, balık direnir, yere serilip golcünün önünde kalır; olta elden balığın ağzına uzanır', () => {
    const at = (s: number, who: number) => {
      if (who) matePose(a, 'balik', s, who);
      else partyPose(a, b, 'balik', s);
      a.fk();
      const { x, z } = who ? gatherAt({ x: 0, z: 0, yaw: 0 }, 'balik', who - 1) : { x: 0, z: 0 };
      const pos = a.pos.map((p) => p.clone().add(new Vector3(x, 0, z)));
      return (n: string) => pos[Rig.id(n)]!;
    };
    expect(at(1.4, 1)('hips').y).toBeGreaterThan(0.75);
    for (const s of [4.2, 4.6, 5.2]) {
      expect(at(s, 1)('hips').y, 'yere serilmiyor').toBeLessThan(0.35);
      const head = at(s, 1)('head').clone();
      for (const n of ['footL', 'footR']) expect(head.distanceTo(at(s, 0)(n)), 'balık golcünün ayağının üstünde').toBeGreaterThan(0.35);
    }
    // Sonunda iki elinin arası balığın boyu kadardır
    const end = at(5, 0);
    expect(end('handL').distanceTo(end('handR'))).toBeGreaterThan(0.8);
    expect(rod(0.5)).toBeNull();
    expect(rod(1.3)!.out).toBe(0);
    expect(rod(2.6)!).toMatchObject({ out: 1, bite: 1, drop: 0 });
    expect(rod(5)!.drop).toBe(1);
  });

  it('krampon: boyacı çöker, iki eli de kramponun üstünde gidip gelir, dizleri çime değer, birlikte kalkarlar', () => {
    const at = (r: Rig, s: number, who: number) => {
      if (who) matePose(r, 'krampon', s, who);
      else partyPose(r, b, 'krampon', s);
      r.fk();
      const { x, z } = who ? gatherAt({ x: 0, z: 0, yaw: 0 }, 'krampon', who - 1) : { x: 0, z: 0 };
      const pos = r.pos.map((p) => p.clone().add(new Vector3(x, 0, z)));
      return (n: string) => pos[Rig.id(n)]!;
    };
    for (let s = 2.05; s < 3.7; s += 0.05) {
      const toe = at(a, s, 0)('toeR').clone();
      const man = at(a, s, 1);
      for (const h of ['handL', 'handR']) expect(man(h).distanceTo(toe), `${s.toFixed(2)} s el kramponda değil`).toBeLessThan(0.3);
      for (const k of ['lowerLegL', 'lowerLegR']) {
        expect(man(k).y, 'diz havada').toBeLessThan(0.13);
        expect(man(k).y, 'diz çimin altında').toBeGreaterThan(0.03);
      }
    }
    // Çökerken ayak ucu yerinden oynamaz
    const toe = at(a, 1.4, 1)('toeL').clone();
    for (const s of [1.6, 1.8, 2, 3]) expect(at(a, s, 1)('toeL').distanceTo(toe), `${s} s ayak kayıyor`).toBeLessThan(0.04);
    for (const who of [0, 1, 2, 3, 4]) expect(at(a, 5, who)('hips').y).toBeGreaterThan(0.8);
  });

  describe('absürt sevinçler', () => {
    const star = (kind: Parameters<typeof partyPose>[2], d: number) => {
      partyPose(a, b, kind, d + START);
      a.fk();
      return (n: string) => a.pos[Rig.id(n)]!.clone();
    };
    it('hepsi ayrılan sürede biter', () => {
      for (const [kind, l] of Object.entries(LEGENDS)) {
        expect(ACTS[kind as 'ufo'].extra, kind).toBeLessThanOrEqual(2.2);
        for (const [t] of l.beats) expect(t, kind).toBeLessThan(3.4 + 2.2 - START);
        // Sonunda golcü ayakları yerde, kollarını kaldırmış ya da tribünü selamlıyor
        const end = star(kind as 'ufo', 4.3);
        expect(Math.min(end('footL').y, end('footR').y) - a.sole, `${kind} havada kaldı`).toBeLessThan(0.05);
      }
    });
    it('UFO birkaç metre kaldırır, roket daha yükseğe çıkar, ikisi de yumuşak iner', () => {
      expect(star('ufo', 2.5)('hips').y).toBeGreaterThan(2.6);
      expect(ufoRise(UFO.land)).toBeCloseTo(0, 2);
      expect(star('roket', 2.4)('hips').y).toBeGreaterThan(3.4);
      expect(rocketRise(ROCKET.land)).toBeCloseTo(0, 2);
      expect(grow(-0.4)).toBe(1);
      expect(grow(2)).toBeGreaterThan(2.5);
      expect(grow(3.8)).toBe(1);
    });
    it('bağlantı kopunca kımıldamaz, sonra ışınlanıp yerine döner', () => {
      const [x, y] = [star('donma', FREEZE.from + 0.02), star('donma', FREEZE.jump - 0.05)];
      for (const n of ['hips', 'handL', 'handR', 'footL', 'footR', 'head']) expect(x(n).distanceTo(y(n)), n).toBeLessThan(1e-6);
      expect(star('donma', FREEZE.jump + 0.05)('hips').x).toBeCloseTo(HOPS[0]![1], 1);
      expect(Math.abs(star('donma', 4)('hips').x)).toBeLessThan(0.1);
    });
    it('sandık taşıyanların omzunda durur', () => {
      for (let d = 0; d < POP; d += 0.1) {
        const { x, y } = bier(d);
        for (const who of [0, 1, 2, 3]) {
          matePose(a, 'cenaze', d + START, who);
          a.fk();
          const side = who ? gatherAt({ x: 0, z: 0, yaw: 0 }, 'cenaze', who - 1).x : 0;
          const inner = who === 0 || who === 2 ? 'R' : 'L';
          const hand = a.pos[Rig.id('hand' + inner)]!;
          expect(Math.abs(hand.y - y), `${d.toFixed(1)} s ${who} el sandıkta değil`).toBeLessThan(0.12);
          expect(Math.abs(hand.x + side - x)).toBeLessThan(0.33);
          expect(a.pos[Rig.id('upperArm' + inner)]!.y, 'omuz sandığın içinde').toBeLessThan(y + 0.03);
        }
      }
    });
    it('duvar kaleciyi örter, kaleci arkasından zıplayıp bakar', () => {
      let top = 0;
      for (let d = WALL.to; d < 4.4; d += 0.05) {
        matePose(a, 'belediye', d + START, KEEPER);
        check(a, `kaleci ${d.toFixed(2)}`);
        top = Math.max(top, a.pos[Rig.id('head')]!.y);
      }
      expect(WALL.rows * 0.262).toBeGreaterThan(1.75);
      expect(top).toBeGreaterThan(WALL.rows * 0.262);
    });
  });

  it('omuzun kolla kalkması elleri ve dirseğin yönünü bozmaz', () => {
    for (const kind of PARTIES)
      for (const s of [1, 1.5, 2.2, 3]) {
        partyPose(a, b, kind, s);
        a.fk();
        const want = ['L', 'R'].map((x) => a.pos[Rig.id('hand' + x)]!.clone());
        const local = a.local.map((q) => q.clone());
        a.apply();
        a.local.forEach((q, i) => expect(q.angleTo(local[i]!), 'duruş değişmiş').toBeLessThan(1e-3));
        a.bones.forEach((x, i) => a.local[i]!.copy(x.quaternion));
        a.fk();
        ['L', 'R'].forEach((x, i) => expect(a.pos[Rig.id('hand' + x)]!.distanceTo(want[i]!), `${kind} ${s} el kaymış`).toBeLessThan(0.03));
      }
  });

  it('ayakta duran yere düz basar', () => {
    for (const q of a.local) q.identity();
    a.root.set(0, a.sole + 0.85, 0);
    // Yana yatık ve içe dönük basan ayak
    a.local[Rig.id('footL')]!.set(0.1, 0.3, 0.3, 0.9).normalize();
    settle(a);
    check(a, 'duruş');
    for (const s of ['L', 'R']) expect(a.pos[Rig.id('foot' + s)]!.y).toBeCloseTo(a.sole, 1);
  });

  it.each(['zipla', 'adim', 'diz'] as const)('çevredeki arkadaş %s: bacaklar açık durur, dizler bükülür, en az bir ayak yerdedir', (how) => {
    let bent = 0;
    for (let t = 0; t < 3; t += 1 / 60) {
      const up = cheer(a, how, t);
      check(a, `${how} ${t.toFixed(2)} s`);
      const [l, r] = ['L', 'R'].map((s) => a.pos[Rig.id('foot' + s)]!) as [Vector3, Vector3];
      expect(l.x - r.x, 'ayaklar bitişik').toBeGreaterThan(0.22);
      if (!up) expect(Math.min(l.y, r.y) - a.sole, 'havada asılı').toBeLessThan(0.02);
      bent = Math.max(bent, split(a.local[Rig.id('lowerLegL')]!)[0]);
    }
    expect(bent, 'diz hiç bükülmüyor').toBeGreaterThan(30);
  });
});
