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
    id: 'albeyaz', name: 'Al Beyaz', level: 2,
    outfit: { shirt: '#d8122a', trim: '#ffffff', shorts: '#ffffff', socks: '#d8122a', boots: '#ffffff', ink: '#ffffff', pattern: 'band', accent: '#ffffff', sleeve: '#d8122a' },
  },
  {
    id: 'karpuz', name: 'Karpuz', level: 4,
    outfit: { shirt: '#1f7a35', trim: '#f4fbe8', shorts: '#e2324a', socks: '#1f7a35', boots: '#e2324a', ink: '#ffffff', pattern: 'karpuz', accent: '#0d4a1f', sleeve: '#e2324a', sponsor: '9.15' },
  },
  {
    id: 'gece', name: 'Gece', level: 6,
    outfit: { shirt: '#10162a', trim: '#d8ff3e', shorts: '#10162a', socks: '#10162a', boots: '#d8ff3e', ink: '#d8ff3e', pattern: 'pinstripes', accent: '#2b3860', sleeve: '#10162a', sponsor: '9.15' },
  },
  {
    id: 'kilim', name: 'Kilim', level: 8,
    outfit: { shirt: '#8c1c22', trim: '#f0c25a', shorts: '#1f2340', socks: '#8c1c22', boots: '#f0c25a', ink: '#fff3d6', pattern: 'kilim', accent: '#1f5f6b', sleeve: '#1f2340' },
  },
  {
    id: 'gunbatimi', name: 'Günbatımı', level: 10,
    outfit: { shirt: '#ff8a3c', trim: '#ffe2a8', shorts: '#4a1a6b', socks: '#c02a6e', boots: '#ffe2a8', ink: '#ffffff', pattern: 'fade', accent: '#8a1f8f', sleeve: '#ff8a3c', sponsor: '9.15' },
  },
  {
    id: 'cini', name: 'Çini', level: 12,
    outfit: { shirt: '#f6f8fb', trim: '#0f3f9e', shorts: '#0f3f9e', socks: '#f6f8fb', boots: '#12a5b8', ink: '#0c2f7a', pattern: 'cini', accent: '#12a5b8', sleeve: '#0f3f9e' },
  },
  {
    id: 'buz', name: 'Buz', level: 15,
    outfit: { shirt: '#e8f8ff', trim: '#29d3ff', shorts: '#e8f8ff', socks: '#29d3ff', boots: '#29d3ff', ink: '#0b4a86', pattern: 'fade', accent: '#5cc8ff', sleeve: '#e8f8ff', sponsor: '9.15' },
  },
  {
    id: 'altin', name: 'Altın', level: 18,
    outfit: { shirt: '#ffd76a', trim: '#1a1408', shorts: '#1a1408', socks: '#e2a72a', boots: '#1a1408', ink: '#1a1408', pattern: 'fade', accent: '#c4820f', sleeve: '#1a1408', sponsor: '9.15' },
  },
  {
    id: 'galaksi', name: 'Galaksi', level: 22,
    outfit: { shirt: '#160a3a', trim: '#ff5fd2', shorts: '#160a3a', socks: '#5a1fa8', boots: '#ff5fd2', ink: '#ffffff', pattern: 'galaksi', accent: '#7a2bd6', sleeve: '#160a3a', sponsor: '9.15' },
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
