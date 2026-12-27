import type { ShotResult } from './game';
import type { BonusId } from './scoring';

/** Seviye n'den n+1'e geçmek için gereken deneyim */
const need = (level: number): number => 250 + 150 * (level - 1);

export function levelOf(xp: number): { level: number; into: number; need: number } {
  let level = 1;
  while (xp >= need(level)) xp -= need(level++);
  return { level, into: xp, need: need(level) };
}

export interface BallSkin {
  id: string;
  name: string;
  /** Açıldığı seviye */
  level: number;
  /** Altıgen, beşgen ve halka renkleri */
  hex: string;
  pent: string;
  ring: string;
  /** Kendi ışığı: beşgenler ve dikişler parlar */
  glow?: string;
  metal?: number;
  /** Panel yerine baştan çizilen desen; renkler sırayla hex, pent, ring ve more */
  art?: 'plaj' | 'basket' | 'tenis' | 'benek' | 'goz' | 'mermer' | 'petek' | 'dunya' | 'disko' | 'susam' | 'gozenek';
  more?: string[];
  /** İz rengi */
  trail: string;
}

export const BALLS: BallSkin[] = [
  { id: 'klasik', name: 'Klasik', level: 1, hex: '#f1f2ee', pent: '#141b26', ring: '#eceeea', trail: '#dff6ff' },
  { id: 'retro', name: 'Retro', level: 1, hex: '#f6efe0', pent: '#c23b22', ring: '#2b4a8a', trail: '#ffd9c2' },
  { id: 'volt', name: 'Volt', level: 2, hex: '#d8ff3e', pent: '#10151d', ring: '#d8ff3e', trail: '#d8ff3e' },
  { id: 'mercan', name: 'Mercan', level: 3, hex: '#ff6b5e', pent: '#fff4ea', ring: '#ff6b5e', trail: '#ff9a7a' },
  { id: 'plaj', name: 'Plaj Topu', level: 3, hex: '#ffffff', pent: '#ff4d6d', ring: '#ffffff', more: ['#ffd23f', '#29b6ff', '#3ccf7e'], art: 'plaj', trail: '#ffe27a' },
  { id: 'patates', name: 'Niğde Patatesi', level: 4, hex: '#b98d56', pent: '#a0743f', ring: '#cda56c', trail: '#e8c98a' },
  { id: 'portakal', name: 'Finike Portakalı', level: 4, hex: '#ff9a1f', pent: '#e97c08', ring: '#5a8f2a', art: 'gozenek', trail: '#ffb85a' },
  { id: 'gece', name: 'Gece', level: 5, hex: '#141a2c', pent: '#29d3ff', ring: '#0b1020', glow: '#29d3ff', trail: '#29d3ff' },
  { id: 'ugur', name: 'Uğur Böceği', level: 5, hex: '#e01b2b', pent: '#15151a', ring: '#e01b2b', art: 'benek', trail: '#ff6b75' },
  { id: 'karpuz', name: 'Karpuz', level: 6, hex: '#1f7a35', pent: '#ec3450', ring: '#f4fbe8', trail: '#ff6b81' },
  { id: 'basket', name: 'Basket Topu', level: 6, hex: '#d9702a', pent: '#1c1512', ring: '#b85a1e', art: 'basket', trail: '#ffa45c' },
  { id: 'altin', name: 'Altın', level: 7, hex: '#f3b73c', pent: '#7a4a08', ring: '#ffe3a0', metal: 0.85, trail: '#ffd166' },
  { id: 'simit', name: 'Simit', level: 7, hex: '#b5651d', pent: '#f7e2ae', ring: '#8a4512', art: 'susam', trail: '#e8b878' },
  { id: 'tenis', name: 'Tenis Topu', level: 8, hex: '#d6f03c', pent: '#ffffff', ring: '#b9d62a', art: 'tenis', trail: '#e6ff6a' },
  { id: 'ceviz', name: 'Kaman Cevizi', level: 9, hex: '#a5733f', pent: '#6d4521', ring: '#c39258', trail: '#d9a866' },
  { id: 'inek', name: 'Benekli', level: 9, hex: '#fbfaf6', pent: '#1c1a1a', ring: '#f2b8b8', more: ['#fbfaf6'], art: 'dunya', trail: '#ffffff' },
  { id: 'lav', name: 'Lav', level: 10, hex: '#1c1210', pent: '#ff4a12', ring: '#2a1512', glow: '#ff4a12', trail: '#ff6a1f' },
  { id: 'nazar', name: 'Nazar Boncuğu', level: 11, hex: '#1450c8', pent: '#0b1020', ring: '#8fd8ff', more: ['#ffffff'], art: 'goz', trail: '#6fb6ff' },
  { id: 'mermer', name: 'Marmara Mermeri', level: 12, hex: '#f3f2ee', pent: '#6f7680', ring: '#c9ccd0', art: 'mermer', trail: '#f0f4f8' },
  { id: 'krom', name: 'Krom', level: 13, hex: '#dfe6ee', pent: '#8b97a6', ring: '#f7fbff', metal: 1, trail: '#ffffff' },
  { id: 'petek', name: 'Bal Peteği', level: 14, hex: '#ffb81f', pent: '#a85a06', ring: '#ffd566', art: 'petek', trail: '#ffcf5a' },
  { id: 'dunya', name: 'Dünya', level: 15, hex: '#1767c4', pent: '#3f9a45', ring: '#c9a45c', more: ['#ffffff'], art: 'dunya', trail: '#7ec8ff' },
  { id: 'cini', name: 'Çini', level: 16, hex: '#f6f8fb', pent: '#0f3f9e', ring: '#12a5b8', trail: '#4fd8e6' },
  { id: 'galaksi', name: 'Galaksi', level: 17, hex: '#2a1450', pent: '#ff5fd2', ring: '#40207a', glow: '#ff5fd2', trail: '#c78bff' },
  { id: 'disko', name: 'Disko', level: 18, hex: '#e9eef5', pent: '#ff5fd2', ring: '#8fa0b5', more: ['#5ff2ff', '#ffe14a'], art: 'disko', metal: 0.9, trail: '#ffc6f2' },
  { id: 'buz', name: 'Buz', level: 19, hex: '#bfeaff', pent: '#ffffff', ring: '#6cc4f0', art: 'mermer', glow: '#3aa8e8', trail: '#c6f1ff' },
  { id: 'zehir', name: 'Zehir', level: 21, hex: '#0f1a12', pent: '#5dff3a', ring: '#17301c', art: 'mermer', glow: '#5dff3a', trail: '#8dff6a' },
  { id: 'efsane', name: 'Efsane', level: 25, hex: '#121216', pent: '#ffd257', ring: '#ffd257', metal: 0.7, glow: '#d99a1a', trail: '#ffe08a' },
];

export interface MissionSpec {
  id: string;
  text: string;
  goal: number;
  xp: number;
  /** Bu atışın katkısı; 'best' olanlar toplanmaz, en iyisi sayılır */
  count: (r: ShotResult, streak: number, total: number) => number;
  best?: boolean;
}

const has = (id: BonusId) => (r: ShotResult) => Number(r.score.bonuses.some((b) => b.id === id));
const goal = (r: ShotResult) => Number(r.flight.outcome === 'goal');

export const MISSIONS: MissionSpec[] = [
  { id: 'gol10', text: '10 gol at', goal: 10, xp: 120, count: goal },
  { id: 'hedef3', text: 'Hedefi 3 kez vur', goal: 3, xp: 150, count: has('hedef') },
  { id: 'parmak2', text: 'Kalecinin parmak ucundan 2 gol at', goal: 2, xp: 150, count: has('parmak') },
  { id: 'doksan2', text: 'Doksana 2 gol at', goal: 2, xp: 180, count: has('doksan') },
  { id: 'seri3', text: 'Üst üste 3 gol at', goal: 3, xp: 150, count: (_, s) => s, best: true },
  { id: 'alt1', text: 'Barajın altından gol at', goal: 1, xp: 220, count: has('alt') },
  { id: 'falso4', text: 'Falsolu 4 gol at', goal: 4, xp: 160, count: has('falso') },
  { id: 'puan3000', text: 'Bir oyunda 3.000 puan topla', goal: 3000, xp: 220, count: (_r, _s, t) => t, best: true },
  { id: 'sert3', text: '120 km/s üstünde 3 gol at', goal: 3, xp: 160, count: has('sert') },
  { id: 'usta2', text: 'Usta kaleciye 2 gol at', goal: 2, xp: 200, count: (r) => Number(r.flight.setup.twist === 'boss') * goal(r) },
  { id: 'direk1', text: 'Direkten gol at', goal: 1, xp: 220, count: has('direk') },
  { id: 'seri5', text: 'Üst üste 5 gol at', goal: 5, xp: 260, count: (_, s) => s, best: true },
  { id: 'altin2', text: 'Altın topla 2 gol at', goal: 2, xp: 200, count: (r) => Number(r.flight.setup.twist === 'gold') * goal(r) },
  { id: 'carpan3', text: 'Çarpanı ×3 yap', goal: 3, xp: 220, count: (r) => r.score.mult, best: true },
  { id: 'puan8000', text: 'Bir oyunda 8.000 puan topla', goal: 8000, xp: 360, count: (_r, _s, t) => t, best: true },
];

export interface MissionState {
  id: string;
  done: number;
}

export const missionOf = (m: MissionState): MissionSpec => MISSIONS.find((x) => x.id === m.id)!;

/** Listeyi üç göreve tamamlar; sıradaki görev en son verilenin ardından gelir. */
export function fillMissions(list: MissionState[], next: number): number {
  while (list.length < 3) {
    const m = MISSIONS[next++ % MISSIONS.length]!;
    if (!list.some((x) => x.id === m.id)) list.push({ id: m.id, done: 0 });
  }
  return next;
}

/** Atışı görevlere işler, bitenleri döndürür. Biten görev oyun sonuna kadar listede kalır. */
export function trackMissions(list: MissionState[], r: ShotResult, streak: number, total: number): MissionSpec[] {
  const out: MissionSpec[] = [];
  for (const m of list) {
    const spec = missionOf(m);
    if (m.done >= spec.goal) continue;
    const n = spec.count(r, streak, total);
    m.done = Math.min(spec.goal, spec.best ? Math.max(m.done, n) : m.done + n);
    if (m.done >= spec.goal) out.push(spec);
  }
  return out;
}
