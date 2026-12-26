import type { Outfit } from './kit';

/** Rakipler sırayla gelir: her biri beş atış kalır. fans: deplasman tribününün rengi */
export const RIVALS: { team: Outfit; keeper: Outfit; fans: string }[] = [
  {
    team: { shirt: '#c4122f', trim: '#ffffff', shorts: '#14161c', socks: '#14161c', boots: '#ffffff', ink: '#ffffff', pattern: 'stripes', accent: '#14161c', sleeve: '#c4122f' },
    keeper: { shirt: '#b8ff2e', trim: '#14161c', shorts: '#14161c', socks: '#b8ff2e', boots: '#ffffff', ink: '#14161c', gloves: '#ffffff', pattern: 'chevron', accent: '#7fd000' },
    fans: '#c4122f',
  },
  {
    team: { shirt: '#ffc916', trim: '#15161a', shorts: '#15161a', socks: '#ffc916', boots: '#15161a', ink: '#15161a', pattern: 'chevron', accent: '#15161a', sleeve: '#15161a' },
    keeper: { shirt: '#ff3f97', trim: '#15161a', shorts: '#15161a', socks: '#ff3f97', boots: '#ffffff', ink: '#15161a', gloves: '#ffffff', pattern: 'halves', accent: '#d81f76' },
    fans: '#f2b90a',
  },
  {
    team: { shirt: '#0b7c45', trim: '#ffffff', shorts: '#ffffff', socks: '#0b7c45', boots: '#14161c', ink: '#ffffff', pattern: 'hoops', accent: '#e9f2ec', sleeve: '#0b7c45' },
    keeper: { shirt: '#ff7a1a', trim: '#14161c', shorts: '#14161c', socks: '#ff7a1a', boots: '#ffffff', ink: '#14161c', gloves: '#d8ff3e', pattern: 'chevron', accent: '#d95a00' },
    fans: '#0b8a4c',
  },
  {
    team: { shirt: '#5a1f9c', trim: '#ff8a1f', shorts: '#5a1f9c', socks: '#ff8a1f', boots: '#ffffff', ink: '#ffffff', pattern: 'halves', accent: '#ff7a14', sleeve: '#5a1f9c' },
    keeper: { shirt: '#22c7ff', trim: '#0f1a33', shorts: '#0f1a33', socks: '#22c7ff', boots: '#ffffff', ink: '#0f1a33', gloves: '#ff5a2a', pattern: 'chevron', accent: '#0a93cc' },
    fans: '#6a2bb5',
  },
  {
    team: { shirt: '#17181e', trim: '#ff2f45', shorts: '#17181e', socks: '#17181e', boots: '#ff2f45', ink: '#ffffff', pattern: 'sash', accent: '#ff2f45', sleeve: '#17181e' },
    keeper: { shirt: '#ffd21f', trim: '#1b2f7a', shorts: '#1b2f7a', socks: '#ffd21f', boots: '#ffffff', ink: '#1b2f7a', gloves: '#ffffff', pattern: 'halves', accent: '#f2a900' },
    fans: '#ff2f45',
  },
];

const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

/** Formalar karışacak kadar yakın renkte mi */
export const clash = (a: Outfit, b: Outfit): boolean => {
  const [p, q] = [rgb(a.shirt), rgb(b.shirt)];
  return Math.hypot(...p.map((x, i) => x - q[i]!)) < 105;
};

/** Bu formayla karşılaşılabilecek rakipler, sırayla */
export const rivalsFor = (home: Outfit): number[] => RIVALS.flatMap((r, i) => (clash(home, r.team) ? [] : [i]));
