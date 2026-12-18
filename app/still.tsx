// The still-image screen (004 contracts/still-screen.md): `/still?source=library|camera`. The session
// lives in an app-wide store, so re-mounting this route (rotation, returning from another screen)
// shows the same image and result (FR-019).
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';

import { readLaunchConfig } from '../src/adapters/launch-args';
import { appVariant } from '../src/config/variant';
import { FrameSourceErrorScreen } from '../src/ui/FrameSourceErrorScreen';
import { createStillEnvironment } from '../src/ui/still/still-environment';
import { StillScreen } from '../src/ui/still/StillScreen';
import { getStillController, StillController } from '../src/ui/still/use-still-session';

type Startup = { readonly kind: 'still'; readonly controller: StillController } | { readonly kind: 'error'; readonly message: string };

function startup(): Startup {
  try {
    const controller = getStillController(() => new StillController(createStillEnvironment(readLaunchConfig(appVariant()))));
    return { kind: 'still', controller };
  } catch (error) {
    return { kind: 'error', message: error instanceof Error ? error.message : String(error) };
  }
}

export default function Still() {
  const params = useLocalSearchParams<{ source?: string }>();
  const source = params.source === 'camera' ? 'camera' : params.source === 'library' ? 'library' : null;
  const router = useRouter();
  const state = useMemo(() => startup(), []);
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const onExit = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);
  if (state.kind === 'error') return <FrameSourceErrorScreen error={{ code: 'camera-unavailable', message: state.message }} />;
  return <StillScreen controller={state.controller} source={source} onExit={onExit} focused={focused} />;
}
