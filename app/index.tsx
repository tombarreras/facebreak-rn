// The launcher screen: FaceBreak's live camera screen (002), or the golden runner in test builds.
import type { ImageSourceKind, Localization } from '@facebreak/core';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { readLaunchConfig } from '../src/adapters/launch-args';
import { appVariant } from '../src/config/variant';
import { FrameSourceErrorScreen } from '../src/ui/FrameSourceErrorScreen';
import { createLiveEnvironment } from '../src/ui/live/live-environment';
import { useLocalization } from '../src/ui/localization/use-localization';
import { LiveScreen } from '../src/ui/live/LiveScreen';
import { premiumHref, setPremiumNavigator } from '../src/ui/premium/premium-services';
import type { LiveEnvironment } from '../src/ui/live/use-live-session';

type Startup =
  | { readonly kind: 'live'; readonly env: LiveEnvironment }
  | { readonly kind: 'golden' }
  | { readonly kind: 'error'; readonly message: string };

function startup(localization: Localization): Startup {
  const variant = appVariant();
  try {
    const config = readLaunchConfig(variant);
    if (config.mode === 'golden') return { kind: 'golden' };
    return { kind: 'live', env: createLiveEnvironment(config, variant, localization) };
  } catch (error) {
    return { kind: 'error', message: error instanceof Error ? error.message : String(error) };
  }
}

function FocusedLiveScreen({ env }: { readonly env: LiveEnvironment }) {
  // FR-036: the camera is released while another screen covers this one.
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  // 004: Gallery and Take Picture push the still screen; the camera is released while it is on top.
  const router = useRouter();
  const openStill = useCallback((source: ImageSourceKind) => router.push(`/still?source=${source}`), [router]);
  // 007: the gear opens Settings (FR-001); the camera is released while it is on top.
  const openSettings = useCallback(() => router.push('/settings'), [router]);
  // 006: the premium entry point (indicator, locked classifier on either screen) opens /premium.
  useEffect(() => {
    setPremiumNavigator((requestedId) => router.push(premiumHref(requestedId)));
    return () => setPremiumNavigator(null);
  }, [router]);
  return <LiveScreen env={env} focused={focused} onOpenStill={openStill} onOpenSettings={openSettings} />;
}

export default function Index() {
  const localization = useLocalization();
  const state = useMemo(() => startup(localization), [localization]);
  if (state.kind === 'golden') return <Redirect href="/golden" />;
  if (state.kind === 'error') return <FrameSourceErrorScreen error={{ code: 'camera-unavailable', message: state.message }} />;
  return <FocusedLiveScreen env={state.env} />;
}
