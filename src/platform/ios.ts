import { registerPlugin } from '@capacitor/core';
import type { AppleId } from '../net/online';
import { app } from './app';
import type { Platform } from './platform';

/** ios/App/App/AppleGiris.swift */
const AppleGiris = registerPlugin<{ ask(): Promise<AppleId> }>('AppleGiris');

export const platform: Platform = {
  ...app,
  update: 'App Store\'dan güncelle',
  // App Store 4.8: Google ile giriş ancak yanında Apple da varsa gösterilir
  logins: (open) => (open.includes('apple') ? (['apple', 'google'] as const).filter((p) => open.includes(p)) : []),
  apple: () =>
    AppleGiris.ask().catch((e: { code?: string }) => {
      if (e.code === 'vazgecti') return null;
      throw e;
    }),
};
