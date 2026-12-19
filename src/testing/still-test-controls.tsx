// Test-only still diagnostics and viewport presets (004 contracts/test-launch.md § Still diagnostics,
// FR-020). Production builds replace this module with src/testing-stub/still-test-controls.tsx,
// which renders nothing. Counts and times only: never image data or result text.
import type { Size, StillView, Viewport } from '@facebreak/core';
import { frameBoxToView, PRESET_REFERENCE_VIEW, relayout } from '@facebreak/core';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { countCacheFiles } from '../adapters/still/still-files';
import type { StillControlsProps } from '../ui/still/use-still-session';

/** Release-guard marker (scripts/verify/release-guard/surfaces.json): a runtime value. Do not remove or rename. */
export const STILL_TEST_CONTROLS_KIND = 'FACEBREAK_STILL_TEST_CONTROLS';

/** `still-box-centred`: the box centre within this fraction of the view size from the view centre. */
export const BOX_CENTRED_TOLERANCE = 0.15;

export function boxCentred(view: Pick<StillView, 'box'>, viewSize: Size | null): 'yes' | 'no' {
  if (!view.box || !viewSize) return 'no';
  const rect = frameBoxToView(view.box.rect, { frameWidth: view.box.frameSize.width, frameHeight: view.box.frameSize.height }, viewSize);
  if (!rect) return 'no';
  const dx = Math.abs((rect.left + rect.right) / 2 - viewSize.width / 2);
  const dy = Math.abs((rect.top + rect.bottom) / 2 - viewSize.height / 2);
  return dx <= BOX_CENTRED_TOLERANCE * viewSize.width && dy <= BOX_CENTRED_TOLERANCE * viewSize.height ? 'yes' : 'no';
}

const ms = (value: number | null) => (value === null ? '-' : String(Math.round(value)));

/** A preset is written for PRESET_REFERENCE_VIEW; it is carried over to this view (research A-28). */
export function presetFor(preset: Viewport, image: Size | null, view: Size | null): Viewport {
  return image && view ? relayout(preset, image, PRESET_REFERENCE_VIEW, view) : preset;
}

function Diagnostic({ id, value }: { id: string; value: string }) {
  return (
    <Text testID={id} style={styles.text}>
      {value}
    </Text>
  );
}

export function StillTestControls({ state, view, requests, libraryWrites, missingFixtures, appliedSeq, metrics, premiumRequests, presets, onViewport }: StillControlsProps) {
  return (
    <View nativeID={STILL_TEST_CONTROLS_KIND} style={styles.strip}>
      <Diagnostic id="still-requests" value={`library=${requests?.library ?? 0} camera=${requests?.camera ?? 0}`} />
      <Diagnostic id="still-library-writes" value={String(libraryWrites)} />
      <Diagnostic id="still-missing-fixtures" value={String(missingFixtures)} />
      <Diagnostic id="still-seq" value={String(appliedSeq)} />
      <Diagnostic id="still-box-centred" value={boxCentred(view, state.viewSize)} />
      <Diagnostic id="still-first-result-ms" value={ms(metrics.firstResultMs)} />
      <Diagnostic id="still-last-result-ms" value={ms(metrics.lastResultMs)} />
      <Diagnostic id="still-cache-files" value={String(countCacheFiles())} />
      <Diagnostic id="premium-requests" value={String(premiumRequests)} />
      {presets.map((preset, n) => (
        <Pressable
          key={`preset-${n}`}
          testID={`still-viewport-${n}`}
          accessibilityRole="button"
          accessibilityLabel={`viewport preset ${n}`}
          onPress={() => onViewport(presetFor(preset, state.image, state.viewSize))}
          style={styles.button}
        >
          <Text style={styles.text}>{`vp${n}`}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** `still-cache-files` on the live screen, after the still screen closed (FR-022, US1 step 6, US5). */
export function StillCacheFiles() {
  return <Diagnostic id="still-cache-files" value={String(countCacheFiles())} />;
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: 'rgba(0,0,0,0.6)' },
  text: { color: '#FFFFFF', fontSize: 12 },
  button: { minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.2)' },
});
