// The fake source's preview (002 FR-040, research §8): draws the fixture frame the fake source
// emitted last, with cover fit, mirrored for the front lens like a real front camera. Test-only:
// production builds replace this module with src/testing-stub/fake-preview.tsx.
import type { FrameSource } from '@facebreak/core';
import { useCallback, useSyncExternalStore } from 'react';
import { Image, StyleSheet } from 'react-native';

import type { FixtureFrameRef } from './fake-frame-source';
import { FIXTURE_ASSETS } from './fixtures.generated';

/** Release-guard marker (scripts/verify/release-guard/surfaces.json): a runtime value. Do not remove or rename. */
export const FAKE_PREVIEW_KIND = 'FACEBREAK_FAKE_PREVIEW';

export interface FakePreviewProps {
  readonly source: FrameSource;
  readonly mirrored: boolean;
  /** Asset module IDs per fixture frame; defaults to the bundled fixtures. */
  readonly assets?: Readonly<Record<string, readonly number[]>>;
}

function currentRef(source: FrameSource): FixtureFrameRef | undefined {
  return (source as { currentFrame?: FixtureFrameRef }).currentFrame;
}

/** The asset of the frame the source emitted last, or undefined (a stable snapshot value). */
function currentAsset(source: FrameSource, assets: Readonly<Record<string, readonly number[]>>): number | undefined {
  const ref = currentRef(source);
  return ref ? assets[ref.fixtureId]?.[ref.frameIndex] : undefined;
}

export function FakePreview({ source, mirrored, assets = FIXTURE_ASSETS }: FakePreviewProps) {
  const subscribe = useCallback((listener: () => void) => source.subscribe(listener), [source]);
  const asset = useSyncExternalStore(subscribe, () => currentAsset(source, assets));
  if (asset === undefined) return null;
  return (
    <Image
      testID="fake-preview"
      nativeID={FAKE_PREVIEW_KIND}
      source={asset}
      resizeMode="cover"
      style={[StyleSheet.absoluteFill, mirrored ? styles.mirrored : null]}
    />
  );
}

const styles = StyleSheet.create({
  mirrored: { transform: [{ scaleX: -1 }] },
});
