import type { FrameSourceError } from '@facebreak/core';
import { Redirect } from 'expo-router';
import { useMemo } from 'react';

import { createFrameSource } from '../src/adapters/frame-source-factory';
import { readLaunchConfig } from '../src/adapters/launch-args';
import { appVariant } from '../src/config/variant';
import { FrameSourceErrorScreen } from '../src/ui/FrameSourceErrorScreen';
import { MainScreen } from '../src/ui/MainScreen';

type Startup =
  | { readonly kind: 'main'; readonly source: ReturnType<typeof createFrameSource> }
  | { readonly kind: 'golden' }
  | { readonly kind: 'error'; readonly error: FrameSourceError };

function startup(): Startup {
  const variant = appVariant();
  try {
    const config = readLaunchConfig(variant);
    if (config.mode === 'golden') return { kind: 'golden' };
    return { kind: 'main', source: createFrameSource(config.frameSource, variant) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { kind: 'error', error: { code: 'camera-unavailable', message } };
  }
}

export default function Index() {
  const state = useMemo(() => startup(), []);
  if (state.kind === 'golden') return <Redirect href="/golden" />;
  if (state.kind === 'error') return <FrameSourceErrorScreen error={state.error} />;
  return <MainScreen source={state.source} />;
}
