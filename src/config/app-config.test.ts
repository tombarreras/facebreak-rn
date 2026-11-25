import type { ConfigContext } from 'expo/config';

import appConfig, { ANDROID_VERSION_CODE, BASE_APP_ID } from '../../app.config';

const context = { config: {} } as unknown as ConfigContext;

function evaluate(variant: string | undefined) {
  const saved = process.env.APP_VARIANT;
  if (variant === undefined) delete process.env.APP_VARIANT;
  else process.env.APP_VARIANT = variant;
  try {
    return appConfig(context);
  } finally {
    if (saved === undefined) delete process.env.APP_VARIANT;
    else process.env.APP_VARIANT = saved;
  }
}

describe('app.config.ts', () => {
  it.each([
    ['development', `${BASE_APP_ID}.dev`],
    ['test', `${BASE_APP_ID}.test`],
    ['production', BASE_APP_ID],
  ])('variant %s uses application ID %s on both platforms', (variant, id) => {
    const config = evaluate(variant);
    expect(config.android?.package).toBe(id);
    expect(config.ios?.bundleIdentifier).toBe(id);
    expect(config.extra?.appVariant).toBe(variant);
  });

  it('keeps the Play Store ID for production', () => {
    expect(BASE_APP_ID).toBe('com.thomasjbarrerasconsulting.faces');
  });

  it('defaults to the production variant', () => {
    const config = evaluate(undefined);
    expect(config.android?.package).toBe('com.thomasjbarrerasconsulting.faces');
    expect(config.extra?.appVariant).toBe('production');
  });

  it('rejects an unknown variant', () => {
    expect(() => evaluate('staging')).toThrow(/APP_VARIANT/);
  });

  it('sets an integer android.versionCode greater than 54', () => {
    for (const variant of ['development', 'test', 'production']) {
      const versionCode = evaluate(variant).android?.versionCode;
      expect(Number.isInteger(versionCode)).toBe(true);
      expect(versionCode).toBeGreaterThan(54);
    }
    expect(ANDROID_VERSION_CODE).toBeGreaterThan(54);
  });

  it('adds expo-dev-client only to the development variant', () => {
    const names = (variant: string) =>
      (evaluate(variant).plugins ?? []).map((p) => (Array.isArray(p) ? (p[0] as string) : p));
    expect(names('development')).toContain('expo-dev-client');
    expect(names('test')).not.toContain('expo-dev-client');
    expect(names('production')).not.toContain('expo-dev-client');
  });

  it('exposes the variant as EXPO_PUBLIC_APP_VARIANT', () => {
    evaluate('test');
    expect(process.env.EXPO_PUBLIC_APP_VARIANT).toBe('test');
  });
});
