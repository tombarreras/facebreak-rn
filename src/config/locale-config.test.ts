// 008 contracts/platform-and-ui.md § App config (FR-027 to FR-029, FR-032): the evaluated
// app.config.ts lists exactly the shipped locales on both platforms, supports RTL and per-app
// language changes, has English as the iOS development region, and never names a pseudo-locale.
import type { ConfigContext } from 'expo/config';

import appConfig from '../../app.config';
import { SHIPPED_LOCALE_TAGS } from '@facebreak/core';

const context = { config: {} } as unknown as ConfigContext;

function evaluate(variant: string) {
  const saved = process.env.APP_VARIANT;
  process.env.APP_VARIANT = variant;
  try {
    return appConfig(context);
  } finally {
    if (saved === undefined) delete process.env.APP_VARIANT;
    else process.env.APP_VARIANT = saved;
  }
}

describe.each(['test', 'production', 'development'])('locale configuration (%s)', (variant) => {
  const config = evaluate(variant);
  const plugin = (config.plugins ?? []).find((p) => Array.isArray(p) && p[0] === 'expo-localization') as [string, Record<string, unknown>] | undefined;

  it('has the expo-localization plugin with RTL support, dynamic Android changes and the shipped list for both platforms', () => {
    expect(plugin?.[1]).toEqual({
      supportsRTL: true,
      allowDynamicLocaleChangesAndroid: true,
      supportedLocales: { ios: [...SHIPPED_LOCALE_TAGS], android: [...SHIPPED_LOCALE_TAGS] },
    });
  });

  it('writes per-locale InfoPlist strings for exactly the shipped tags and keeps English as the development region', () => {
    expect(Object.keys(config.locales ?? {})).toEqual([...SHIPPED_LOCALE_TAGS]);
    expect(config.ios?.infoPlist?.CFBundleDevelopmentRegion).toBe('en');
  });

  it('never names a pseudo-locale', () => {
    expect(JSON.stringify({ plugins: config.plugins, locales: config.locales, ios: config.ios, android: config.android })).not.toMatch(/en-XA|ar-XB/);
  });
});
