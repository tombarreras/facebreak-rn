// The still-image screen (004 contracts/still-screen.md): `/still?source=library|camera`. The session
// lives in an app-wide store, so re-mounting this route (rotation, returning from another screen)
// shows the same image and result (FR-019). Leaving it any way goes through `live-tapped` (FR-009):
// the iOS swipe-back is off (it would also compete with the pan gesture), and any removal the screen
// did not start discards the image as a backstop.
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useCallback, useLayoutEffect, useMemo, useState } from 'react';

import type { Localization } from '@facebreak/core';
import { readLaunchConfig } from '../src/adapters/launch-args';
import { appVariant } from '../src/config/variant';
import { FrameSourceErrorScreen } from '../src/ui/FrameSourceErrorScreen';
import { useLocalization } from '../src/ui/localization/use-localization';
import { createStillEnvironment } from '../src/ui/still/still-environment';
import { StillScreen } from '../src/ui/still/StillScreen';
import type { RemovalSubscription } from '../src/ui/still/use-still-session';
import { getStillController, StillController } from '../src/ui/still/use-still-session';

type Startup = { readonly kind: 'still'; readonly controller: StillController } | { readonly kind: 'error'; readonly message: string };

function startup(localization: Localization): Startup {
  try {
    const controller = getStillController(() => new StillController(createStillEnvironment(readLaunchConfig(appVariant()), localization)));
    // 008 FR-035: the process-wide controller follows a language change on its next classification.
    controller.setLocalization(localization);
    return { kind: 'still', controller };
  } catch (error) {
    return { kind: 'error', message: error instanceof Error ? error.message : String(error) };
  }
}

export default function Still() {
  const params = useLocalSearchParams<{ source?: string }>();
  const source = params.source === 'camera' ? 'camera' : params.source === 'library' ? 'library' : null;
  const router = useRouter();
  const navigation = useNavigation();
  const localization = useLocalization();
  const state = useMemo(() => startup(localization), [localization]);
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  useLayoutEffect(() => {
    navigation.setOptions({ gestureEnabled: false });
  }, [navigation]);
  // `removed` fires after the route's component unmounts (its effect cleanup has already run), so the
  // unsubscribe waits a microtask to still hear it.
  const subscribeRemoval = useCallback<RemovalSubscription>(
    (onRemoved) => {
      const unsubscribe = navigation.addListener('removed', onRemoved);
      return () => queueMicrotask(unsubscribe);
    },
    [navigation],
  );
  const onExit = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);
  // 007: the gear opens Settings over the still screen; the image stays (004 §9).
  const onOpenSettings = useCallback(() => router.push('/settings'), [router]);
  if (state.kind === 'error') return <FrameSourceErrorScreen error={{ code: 'camera-unavailable', message: state.message }} />;
  return <StillScreen controller={state.controller} source={source} onExit={onExit} focused={focused} subscribeRemoval={subscribeRemoval} onOpenSettings={onOpenSettings} />;
}
