import type { ConfigContext, ExpoConfig } from 'expo/config';

// Build variants (research §3). The default is production so that a build without APP_VARIANT
// can never contain test-only code.
export type AppVariant = 'development' | 'test' | 'production';

export const BASE_APP_ID = 'com.thomasjbarrerasconsulting.faces';

/** Floor for Android versionCode: the native app shipped up to 54 (constitution, Release & Migration). */
export const ANDROID_VERSION_CODE = 55;

const VARIANTS: Record<AppVariant, { name: string; idSuffix: string }> = {
  development: { name: 'FaceBreak (dev)', idSuffix: '.dev' },
  test: { name: 'FaceBreak (test)', idSuffix: '.test' },
  production: { name: 'FaceBreak', idSuffix: '' },
};

export function resolveVariant(value: string | undefined): AppVariant {
  if (value === undefined || value === '') return 'production';
  if (value === 'development' || value === 'test' || value === 'production') return value;
  throw new Error(`APP_VARIANT must be development, test or production (got "${value}")`);
}

export default function appConfig({ config }: ConfigContext): ExpoConfig {
  // Expo's and Node's ProcessEnv declarations conflict and make indexed access `any`, so read
  // the environment through an explicit record type.
  const env = process.env as Record<string, string | undefined>;
  const variant = resolveVariant(env.APP_VARIANT);
  const { name, idSuffix } = VARIANTS[variant];
  const appId = `${BASE_APP_ID}${idSuffix}`;
  // Inlined into the JS bundle by Expo as process.env.EXPO_PUBLIC_APP_VARIANT.
  env.EXPO_PUBLIC_APP_VARIANT = variant;

  const plugins: NonNullable<ExpoConfig['plugins']> = [
    'expo-router',
    ['expo-build-properties', { android: {}, ios: {} }],
    'react-native-fast-tflite',
  ];
  if (variant === 'development') plugins.push('expo-dev-client');

  return {
    ...config,
    name,
    slug: 'facebreak',
    scheme: 'facebreak',
    version: '1.55.0',
    orientation: 'portrait',
    userInterfaceStyle: 'automatic',
    android: {
      package: appId,
      versionCode: ANDROID_VERSION_CODE,
      permissions: ['android.permission.CAMERA'],
    },
    ios: {
      bundleIdentifier: appId,
      supportsTablet: false,
      infoPlist: {
        NSCameraUsageDescription: 'FaceBreak uses the camera to analyse faces on this device.',
      },
    },
    plugins,
    extra: {
      ...config.extra,
      appVariant: variant,
    },
  };
}
