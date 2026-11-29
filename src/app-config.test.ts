// app.config.ts: the release-build R8 rules reach expo-build-properties in every variant.
import appConfig, { ANDROID_PROGUARD_RULES } from '../app.config';

describe('app.config.ts', () => {
  const saved = process.env.APP_VARIANT;
  afterEach(() => {
    if (saved === undefined) delete process.env.APP_VARIANT;
    else process.env.APP_VARIANT = saved;
  });

  it('keeps the ML Kit registrars that R8 would otherwise strip', () => {
    expect(ANDROID_PROGUARD_RULES).toContain('-keep class com.google.mlkit.** { *; }');
    expect(ANDROID_PROGUARD_RULES).toContain('com.google.firebase.components.ComponentRegistrar');
  });

  it.each(['production', 'test', 'development'])('passes the rules to expo-build-properties in %s', (variant) => {
    process.env.APP_VARIANT = variant;
    const config = appConfig({ config: {} } as never);
    const entry = config.plugins?.find((p) => Array.isArray(p) && p[0] === 'expo-build-properties') as [string, { android: { extraProguardRules?: string } }] | undefined;
    expect(entry?.[1].android.extraProguardRules).toBe(ANDROID_PROGUARD_RULES);
  });
});
