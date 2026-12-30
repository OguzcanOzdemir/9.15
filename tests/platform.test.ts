import { describe, expect, it } from 'vitest';
import { platform as android } from '../src/platform/android';
import { platform as ios } from '../src/platform/ios';
import { platform as web } from '../src/platform/web';

describe('giriş yolları', () => {
  it('uygulamada Google ancak Apple da açıksa görünür, Apple üstte durur', () => {
    expect(ios.logins(['google'])).toEqual([]);
    expect(ios.logins(['google', 'apple'])).toEqual(['apple', 'google']);
    expect(ios.logins(['apple'])).toEqual(['apple']);
  });

  it('Android\'de yalnızca Google görünür', () => {
    expect(android.logins(['google', 'apple'])).toEqual(['google']);
    expect(android.logins([])).toEqual([]);
    expect(android.apple).toBeUndefined();
  });

  it('tarayıcıda Apple düğmesi çıkmaz: orada çalışması için ayrı ayar gerekir', () => {
    expect(web.logins(['google', 'apple'])).toEqual(['google']);
    expect(web.apple).toBeUndefined();
  });
});
