// What every Settings route shares (007 contracts/settings-ui.md § Routes): the environment, built
// once per route from the launch configuration, and Back (to the previous screen, or the camera when
// there is none). The system back gesture and button are expo-router's own.
import { useRouter } from 'expo-router';
import type { Localization } from '@facebreak/core';
import { useCallback, useMemo } from 'react';

import { readLaunchConfig } from '../../adapters/launch-args';
import { appVariant } from '../../config/variant';
import { useLocalization } from '../localization/use-localization';
import type { SettingsEnvironment } from './settings-environment';
import { createSettingsEnvironment } from './settings-environment';

export type SettingsStartup = { readonly kind: 'ready'; readonly env: SettingsEnvironment } | { readonly kind: 'error'; readonly message: string };

export function settingsStartup(localization?: Localization): SettingsStartup {
  try {
    const variant = appVariant();
    return { kind: 'ready', env: createSettingsEnvironment(readLaunchConfig(variant), variant, localization) };
  } catch (error) {
    return { kind: 'error', message: error instanceof Error ? error.message : String(error) };
  }
}

export function useSettingsRoute() {
  const router = useRouter();
  const localization = useLocalization();
  const startup = useMemo(() => settingsStartup(localization), [localization]);
  const onBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);
  return { router, startup, onBack };
}
