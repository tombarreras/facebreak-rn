// The golden runner route (contracts/test-build-launch.md: golden-runner, golden-progress,
// golden-done). Only the test and development variants can run it; production shows nothing
// runnable, and its bundle contains only the stub of src/testing/golden-runner.ts.
import type { AppVariant } from '@facebreak/core';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { readLaunchConfig } from '../src/adapters/launch-args';
import { appVariant } from '../src/config/variant';
import {
  createDeviceGoldenDeps,
  createDeviceShareReferenceDeps,
  createDeviceStillOrientationDeps,
  runGolden,
  runShareReferences,
  runStillOrientation,
} from '../src/testing/golden-runner';

export function GoldenScreen({ variant }: { readonly variant: AppVariant }) {
  const [progress, setProgress] = useState('0/0');
  const [done, setDone] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (variant === 'production') return;
    let cancelled = false;
    const run = async () => {
      const config = readLaunchConfig(variant);
      const golden = config.golden ?? { level: 'all' as const };
      const platform = Platform.OS === 'ios' ? 'ios' : 'android';
      const onProgress = (d: number, t: number) => !cancelled && setProgress(`${d}/${t}`);
      if (golden.level === 'still') {
        // 004 SC-005 device part (golden-device still mode).
        const still = await runStillOrientation({ platform, appVariant: variant }, { ...(await createDeviceStillOrientationDeps()), onProgress });
        if (!cancelled) setDone(still.error === null ? 'ok' : `error: ${still.error}`);
        return;
      }
      if (golden.level === 'share') {
        // 005 SC-003, FR-017 (golden-device share mode).
        const share = await runShareReferences({ platform, appVariant: variant }, { ...(await createDeviceShareReferenceDeps()), onProgress });
        if (!cancelled) setDone(share.error === null ? 'ok' : `error: ${share.error}`);
        return;
      }
      const deps = await createDeviceGoldenDeps();
      const results = await runGolden(
        {
          level: golden.level,
          ...(golden.models ? { models: golden.models } : {}),
          platform,
          appVariant: variant,
        },
        { ...deps, onProgress },
      );
      if (!cancelled) setDone(results.error === null ? 'ok' : `error: ${results.error}`);
    };
    run().catch((e: unknown) => {
      if (!cancelled) setDone(`error: ${e instanceof Error ? e.message : String(e)}`);
    });
    return () => {
      cancelled = true;
    };
  }, [variant]);

  if (variant === 'production') {
    return (
      <View style={styles.root}>
        <Text>Not available in this build.</Text>
      </View>
    );
  }
  return (
    <View testID="golden-runner" style={styles.root}>
      <Text style={styles.title}>Golden runner</Text>
      <Text testID="golden-progress">{progress}</Text>
      {done !== undefined && <Text testID="golden-done">{done}</Text>}
    </View>
  );
}

export default function GoldenRoute() {
  return <GoldenScreen variant={appVariant()} />;
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  title: { fontSize: 20, marginBottom: 12 },
});
