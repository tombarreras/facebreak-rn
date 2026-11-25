// The build variant inlined by app.config.ts as EXPO_PUBLIC_APP_VARIANT (research §3).
import type { AppVariant } from '@facebreak/core';

export function parseVariant(value: string | undefined): AppVariant {
  return value === 'development' || value === 'test' ? value : 'production';
}

/** The variant of this build. Anything unexpected is treated as production. */
export function appVariant(): AppVariant {
  return parseVariant(process.env.EXPO_PUBLIC_APP_VARIANT);
}
