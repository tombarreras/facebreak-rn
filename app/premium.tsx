// The Premium screen (006 contracts/premium-ui.md): `/premium?from=<classifier>`. Opened by the
// status indicator, a locked classifier, and 007's Settings entry (research A-27). Back and the
// system back return to the previous screen.
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';

import type { Localization } from '@facebreak/core';
import { readLaunchConfig } from '../src/adapters/launch-args';
import { appVariant } from '../src/config/variant';
import { FrameSourceErrorScreen } from '../src/ui/FrameSourceErrorScreen';
import { useLocalization } from '../src/ui/localization/use-localization';
import { createPremiumEnvironment } from '../src/ui/premium/premium-environment';
import type { PremiumRouteEnvironment } from '../src/ui/premium/PremiumRoute';
import { PremiumRoute } from '../src/ui/premium/PremiumRoute';

type Startup = { readonly kind: 'premium'; readonly env: PremiumRouteEnvironment } | { readonly kind: 'error'; readonly message: string };

function startup(localization: Localization): Startup {
  try {
    const variant = appVariant();
    return { kind: 'premium', env: createPremiumEnvironment(readLaunchConfig(variant), variant, localization) };
  } catch (error) {
    return { kind: 'error', message: error instanceof Error ? error.message : String(error) };
  }
}

export default function Premium() {
  const params = useLocalSearchParams<{ from?: string }>();
  const router = useRouter();
  const localization = useLocalization();
  const state = useMemo(() => startup(localization), [localization]);
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const onBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);
  if (state.kind === 'error') return <FrameSourceErrorScreen error={{ code: 'camera-unavailable', message: state.message }} />;
  return <PremiumRoute env={state.env} {...(params.from ? { from: params.from } : {})} focused={focused} onBack={onBack} />;
}
