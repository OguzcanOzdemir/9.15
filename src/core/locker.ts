import type { Boot, Outfit } from '../actors/kit';
import { BALLS } from './progress';

/** Soyunma odasındaki her şey: formalar ve kramponlar seviyeyle açılır, görünüş serbesttir. */
interface Item {
  id: string;
  name: string;
  /** Açıldığı seviye */
  level: number;
}

export interface KitSkin extends Item {
  outfit: Outfit;
}

export interface BootSkin extends Item {
  boot: Boot;
}

export const KITS: KitSkin[] = [
  {
    id: 'klasik', name: 'Klasik', level: 1,
    outfit: { shirt: '#f3f5fa', trim: '#e0ab2b', shorts: '#13225a', socks: '#f3f5fa', boots: '#e0ab2b', ink: '#13225a', pattern: 'pinstripes', accent: '#d3dbea', sleeve: '#13225a', sponsor: '9.15' },
  },
  {
    id: 'cubuklu', name: 'Çubuklu', level: 1,
    outfit: { shirt: '#f4fbfb', trim: '#0b3f4a', shorts: '#0b3f4a', socks: '#f4fbfb', boots: '#12a5a0', ink: '#0b3f4a', pattern: 'stripes', accent: '#25b8b0', sleeve: '#0b3f4a', sponsor: '9.15' },
  },
  {
    id: 'albeyaz', name: 'Al Beyaz', level: 2,
    outfit: { shirt: '#d8122a', trim: '#ffffff', shorts: '#ffffff', socks: '#d8122a', boots: '#ffffff', ink: '#ffffff', pattern: 'band', accent: '#ffffff', sleeve: '#d8122a' },
  },
  {
    id: 'seker', name: 'Pamuk Şeker', level: 3,
    outfit: { shirt: '#ffb0dc', trim: '#ffffff', shorts: '#ffffff', socks: '#8fd6ff', boots: '#ffffff', ink: '#7a2470', pattern: 'fade', accent: '#8fd6ff', sleeve: '#ffb0dc', sponsor: '9.15' },
  },
  {
    id: 'ekose', name: 'Ekose', level: 3,
    outfit: { shirt: '#1f5a4a', trim: '#f2d27a', shorts: '#14342c', socks: '#1f5a4a', boots: '#f2d27a', ink: '#ffffff', pattern: 'ekose', accent: '#c8402f', sleeve: '#14342c', sponsor: '9.15' },
  },
  {
    id: 'karpuz', name: 'Karpuz', level: 4,
    outfit: { shirt: '#1f7a35', trim: '#f4fbe8', shorts: '#e2324a', socks: '#1f7a35', boots: '#e2324a', ink: '#ffffff', pattern: 'karpuz', accent: '#0d4a1f', sleeve: '#e2324a', sponsor: '9.15' },
  },
  {
    id: 'karadeniz', name: 'Karadeniz', level: 5,
    outfit: { shirt: '#2a9fd0', trim: '#f2fbff', shorts: '#0b2f52', socks: '#2a9fd0', boots: '#f2fbff', ink: '#ffffff', pattern: 'dalga', accent: '#0b5a8c', sleeve: '#0b2f52', sponsor: '9.15' },
  },
  {
    id: 'gece', name: 'Gece', level: 6,
    outfit: { shirt: '#10162a', trim: '#d8ff3e', shorts: '#10162a', socks: '#10162a', boots: '#d8ff3e', ink: '#d8ff3e', pattern: 'pinstripes', accent: '#2b3860', sleeve: '#10162a', sponsor: '9.15' },
  },
  {
    id: 'dama', name: 'Dama', level: 7,
    outfit: { shirt: '#ffffff', trim: '#5a22c8', shorts: '#5a22c8', socks: '#ffffff', boots: '#5a22c8', ink: '#2b0f6b', pattern: 'dama', accent: '#8d5cf2', sleeve: '#5a22c8', sponsor: '9.15' },
  },
  {
    id: 'kilim', name: 'Kilim', level: 8,
    outfit: { shirt: '#8c1c22', trim: '#f0c25a', shorts: '#1f2340', socks: '#8c1c22', boots: '#f0c25a', ink: '#fff3d6', pattern: 'kilim', accent: '#1f5f6b', sleeve: '#1f2340' },
  },
  {
    id: 'limon', name: 'Limon', level: 9,
    outfit: { shirt: '#ffed5a', trim: '#2f9a3a', shorts: '#ffffff', socks: '#ffed5a', boots: '#2f9a3a', ink: '#1d5f27', pattern: 'limon', accent: '#f4c81a', sleeve: '#2f9a3a', sponsor: '9.15' },
  },
  {
    id: 'gunbatimi', name: 'Günbatımı', level: 10,
    outfit: { shirt: '#ff8a3c', trim: '#ffe2a8', shorts: '#4a1a6b', socks: '#c02a6e', boots: '#ffe2a8', ink: '#ffffff', pattern: 'fade', accent: '#8a1f8f', sleeve: '#ff8a3c', sponsor: '9.15' },
  },
  {
    id: 'kamuflaj', name: 'Kamuflaj', level: 11,
    outfit: { shirt: '#6c7a45', trim: '#1f2618', shorts: '#2c351f', socks: '#2c351f', boots: '#1f2618', ink: '#f6f3df', pattern: 'kamuflaj', accent: '#3f4c2a', sleeve: '#6c7a45', sponsor: '9.15' },
  },
  {
    id: 'cini', name: 'Çini', level: 12,
    outfit: { shirt: '#f6f8fb', trim: '#0f3f9e', shorts: '#0f3f9e', socks: '#f6f8fb', boots: '#12a5b8', ink: '#0c2f7a', pattern: 'cini', accent: '#12a5b8', sleeve: '#0f3f9e' },
  },
  {
    id: 'nazar', name: 'Nazar', level: 13,
    outfit: { shirt: '#1450c8', trim: '#ffffff', shorts: '#0c2f86', socks: '#1450c8', boots: '#ffffff', ink: '#ffffff', pattern: 'nazar', accent: '#8fd8ff', sleeve: '#0c2f86' },
  },
  {
    id: 'kaplan', name: 'Kaplan', level: 14,
    outfit: { shirt: '#ff9326', trim: '#1a120c', shorts: '#1a120c', socks: '#ff9326', boots: '#1a120c', ink: '#1a120c', pattern: 'kaplan', accent: '#1a120c', sleeve: '#ff9326', sponsor: '9.15' },
  },
  {
    id: 'buz', name: 'Buz', level: 15,
    outfit: { shirt: '#e8f8ff', trim: '#29d3ff', shorts: '#e8f8ff', socks: '#29d3ff', boots: '#29d3ff', ink: '#0b4a86', pattern: 'fade', accent: '#5cc8ff', sleeve: '#e8f8ff', sponsor: '9.15' },
  },
  {
    id: 'alev', name: 'Alev', level: 16,
    outfit: { shirt: '#1b1210', trim: '#ff8a1f', shorts: '#1b1210', socks: '#ff4a12', boots: '#ff8a1f', ink: '#ffffff', pattern: 'alev', accent: '#ff4a12', sleeve: '#1b1210', sponsor: '9.15' },
  },
  {
    id: 'lale', name: 'Lale', level: 17,
    outfit: { shirt: '#7a1238', trim: '#ffd9e4', shorts: '#3d0a1e', socks: '#7a1238', boots: '#ffd9e4', ink: '#ffffff', pattern: 'lale', accent: '#ff5c86', sleeve: '#3d0a1e', sponsor: '9.15' },
  },
  {
    id: 'altin', name: 'Altın', level: 18,
    outfit: { shirt: '#ffd76a', trim: '#1a1408', shorts: '#1a1408', socks: '#e2a72a', boots: '#1a1408', ink: '#1a1408', pattern: 'fade', accent: '#c4820f', sleeve: '#1a1408', sponsor: '9.15' },
  },
  {
    id: 'simsek', name: 'Şimşek', level: 19,
    outfit: { shirt: '#2a1060', trim: '#5ff2ff', shorts: '#170838', socks: '#2a1060', boots: '#5ff2ff', ink: '#ffffff', pattern: 'simsek', accent: '#5ff2ff', sleeve: '#170838', sponsor: '9.15' },
  },
  {
    id: 'senlik', name: 'Şenlik', level: 20,
    outfit: { shirt: '#ffffff', trim: '#ff3f8e', shorts: '#2a3bd0', socks: '#ffffff', boots: '#ff3f8e', ink: '#1b2478', pattern: 'senlik', accent: '#ffc21a', sleeve: '#2a3bd0', sponsor: '9.15' },
  },
  {
    id: 'neon', name: 'Neon', level: 21,
    outfit: { shirt: '#0a0a18', trim: '#ff2fd0', shorts: '#0a0a18', socks: '#0a0a18', boots: '#2ff3ff', ink: '#2ff3ff', pattern: 'izgara', accent: '#ff2fd0', sleeve: '#0a0a18', sponsor: '9.15' },
  },
  {
    id: 'galaksi', name: 'Galaksi', level: 22,
    outfit: { shirt: '#160a3a', trim: '#ff5fd2', shorts: '#160a3a', socks: '#5a1fa8', boots: '#ff5fd2', ink: '#ffffff', pattern: 'galaksi', accent: '#7a2bd6', sleeve: '#160a3a', sponsor: '9.15' },
  },
  {
    id: 'ejder', name: 'Ejderha', level: 24,
    outfit: { shirt: '#0c6b52', trim: '#f5c451', shorts: '#06382b', socks: '#0c6b52', boots: '#f5c451', ink: '#fff3cf', pattern: 'pul', accent: '#2fd39a', sleeve: '#06382b', sponsor: '9.15' },
  },
  {
    id: 'elmas', name: 'Elmas', level: 27,
    outfit: { shirt: '#d9f3ff', trim: '#3a7bd8', shorts: '#ffffff', socks: '#d9f3ff', boots: '#3a7bd8', ink: '#143a7a', pattern: 'elmas', accent: '#8fcdf5', sleeve: '#ffffff', sponsor: '9.15' },
  },
  {
    id: 'efsane', name: 'Efsane', level: 30,
    outfit: { shirt: '#0d0d10', trim: '#ffd257', shorts: '#0d0d10', socks: '#0d0d10', boots: '#ffd257', ink: '#ffd257', pattern: 'galaksi', accent: '#7a5510', sleeve: '#0d0d10', sponsor: '9.15' },
  },
];

export const BOOTS: BootSkin[] = [
  { id: 'klasik', name: 'Klasik', level: 1, boot: { base: '#e0ab2b', trim: '#13225a', sole: '#14161a', lace: '#ffffff' } },
  { id: 'lastik', name: 'Kara Lastik', level: 2, boot: { base: '#17181b', trim: '#26282d', sole: '#0a0b0d', lace: '#17181b' } },
  { id: 'volt', name: 'Volt', level: 3, boot: { base: '#d8ff3e', trim: '#10151d', sole: '#10151d', lace: '#10151d' } },
  { id: 'nar', name: 'Nar', level: 5, boot: { base: '#e01f3d', trim: '#ffffff', sole: '#ffffff', lace: '#ffffff' } },
  { id: 'gok', name: 'Gökyüzü', level: 7, boot: { base: '#29b6ff', trim: '#ffffff', sole: '#ff7a1a', lace: '#ffffff' } },
  { id: 'kar', name: 'Kar', level: 9, boot: { base: '#f7fafc', trim: '#c2ccd8', sole: '#29d3ff', lace: '#29d3ff' } },
  { id: 'lav', name: 'Lav', level: 11, boot: { base: '#1c1210', trim: '#ff4a12', sole: '#ff4a12', lace: '#ff8a2a' } },
  { id: 'turkuaz', name: 'Turkuaz', level: 14, boot: { base: '#0fb5a8', trim: '#f6f8fb', sole: '#0f3f9e', lace: '#f6f8fb' } },
  { id: 'altin', name: 'Saf Altın', level: 16, boot: { base: '#ffc93c', trim: '#fff3c4', sole: '#a8690a', lace: '#fff3c4' } },
  { id: 'galaksi', name: 'Galaksi', level: 20, boot: { base: '#2a1450', trim: '#ff5fd2', sole: '#29d3ff', lace: '#ff5fd2' } },
];

/** model boşsa kel; gain: dokunun koyuluğunu eşitler */
export interface Hair {
  id: string;
  name: string;
  model?: string;
  gain: number;
}

export const HAIRS: Hair[] = [
  { id: 'dalgali', name: 'Dalgalı', model: 'short02', gain: 4.3 },
  { id: 'kisa', name: 'Kısa', model: 'short04', gain: 12 },
  { id: 'dik', name: 'Dik', model: 'short01', gain: 17 },
  { id: 'percem', name: 'Perçem', model: 'short03', gain: 1 },
  { id: 'kivircik', name: 'Kıvırcık', model: 'afro01', gain: 1 },
  { id: 'kut', name: 'Küt', model: 'bob02', gain: 1 },
  { id: 'topuz', name: 'At kuyruğu', model: 'ponytail01', gain: 1 },
  { id: 'kel', name: 'Kel', gain: 1 },
];

export interface Tint {
  id: string;
  name: string;
  color: string;
}

export const HAIR_COLORS: Tint[] = [
  { id: 'siyah', name: 'Siyah', color: '#1b1919' },
  { id: 'kahve', name: 'Kahverengi', color: '#4a2f1f' },
  { id: 'kumral', name: 'Kumral', color: '#8a6038' },
  { id: 'sari', name: 'Sarı', color: '#d9ac55' },
  { id: 'kizil', name: 'Kızıl', color: '#a8401c' },
  { id: 'kir', name: 'Kır', color: '#b9bcc2' },
  { id: 'mavi', name: 'Mavi', color: '#2a6cf0' },
  { id: 'pembe', name: 'Pembe', color: '#f05aa8' },
];

/** map: ten dokusu; mul: dokunun üstüne çarpılan renk (doğrusal) */
export interface SkinTone extends Tint {
  map: 'skin-light1' | 'skin-light2' | 'skin-dark';
  mul: [number, number, number];
}

export const SKINS: SkinTone[] = [
  { id: 'acik', name: 'Açık', color: '#f1c9ae', map: 'skin-light1', mul: [1.12, 1.12, 1.12] },
  { id: 'bugday', name: 'Buğday', color: '#dda883', map: 'skin-light2', mul: [1, 1, 1] },
  { id: 'esmer', name: 'Esmer', color: '#b9825b', map: 'skin-light2', mul: [0.68, 0.6, 0.53] },
  { id: 'bronz', name: 'Bronz', color: '#96623f', map: 'skin-light2', mul: [0.44, 0.36, 0.29] },
  { id: 'kahve', name: 'Kahverengi', color: '#6b4229', map: 'skin-dark', mul: [1.25, 1.2, 1.15] },
  { id: 'koyu', name: 'Koyu', color: '#3f281b', map: 'skin-dark', mul: [0.6, 0.58, 0.57] },
];

/** Oyuncunun seçtikleri; kayıtta kimlikleriyle durur */
export interface Look {
  kit: string;
  boots: string;
  skin: string;
  hair: string;
  hairColor: string;
  number: number;
}

export const byId = <T extends { id: string }>(list: readonly T[], id: unknown): T => list.find((x) => x.id === id) ?? list[0]!;
const open = <T extends Item>(list: readonly T[], id: unknown, level: number): string => {
  const x = byId(list, id);
  return x.level <= level ? x.id : list[0]!.id;
};

/** Okunan görünüşü onarır; açılmamış forma ve krampon giyilemez. */
export function repairLook(raw: unknown, level: number): Look {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const n = o.number;
  return {
    kit: open(KITS, o.kit, level), boots: open(BOOTS, o.boots, level),
    skin: byId(SKINS, o.skin ?? 'bugday').id, hair: byId(HAIRS, o.hair).id, hairColor: byId(HAIR_COLORS, o.hairColor ?? 'kahve').id,
    number: typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 99 ? n : 10,
  };
}

/** Bu seviyede açılanların adları */
export const unlocksAt = (level: number): string[] => [
  ...KITS.filter((x) => x.level === level).map((x) => `${x.name} forma`),
  ...BOOTS.filter((x) => x.level === level).map((x) => `${x.name} krampon`),
  ...BALLS.filter((x) => x.level === level).map((x) => `${x.name} top`),
];

/** from'dan sonra açılmış, to seviyesine kadar olan her şeyin sayısı */
export const newBetween = (from: number, to: number): number => [...KITS, ...BOOTS, ...BALLS].filter((x) => x.level > from && x.level <= to).length;

/** Sırttaki ad: Türkçe büyük harfle, i → İ ve ı → I */
export const backName = (name: string): string => name.trim().replace(/\s+/g, ' ').toLocaleUpperCase('tr-TR');
