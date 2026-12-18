// Test-only diagnostics strip (002 research A-20, contracts/live-screen.md): 001's frame-source-id
// and frame-count, plus active-lens, premium-requests and the live metrics. Production builds
// replace this module with src/testing-stub/test-diagnostics.tsx, which renders nothing.
import type { Lens, LiveMetricsSnapshot } from '@facebreak/core';
import { StyleSheet, Text, View } from 'react-native';

/** Release-guard marker (scripts/verify/release-guard/surfaces.json): a runtime value. Do not remove or rename. */
export const TEST_DIAGNOSTICS_KIND = 'FACEBREAK_TEST_DIAGNOSTICS';

export interface TestDiagnosticsProps {
  readonly sourceId: string;
  readonly frameCount: number;
  readonly lens: Lens | null;
  readonly premiumRequests: number;
  readonly metrics: LiveMetricsSnapshot;
}

export function TestDiagnostics({ sourceId, frameCount, lens, premiumRequests, metrics }: TestDiagnosticsProps) {
  return (
    <View nativeID={TEST_DIAGNOSTICS_KIND} style={styles.strip} pointerEvents="none">
      <Text testID="frame-source-id" style={styles.text}>
        {sourceId}
      </Text>
      <Text testID="frame-count" style={styles.text}>
        {String(frameCount)}
      </Text>
      <Text testID="active-lens" style={styles.text}>
        {lens ?? 'none'}
      </Text>
      <Text testID="premium-requests" style={styles.text}>
        {String(premiumRequests)}
      </Text>
      <Text testID="first-result-ms" style={styles.text}>
        {metrics.firstResultMs === null ? '-' : String(Math.round(metrics.firstResultMs))}
      </Text>
      <Text testID="results-per-second" style={styles.text}>
        {metrics.resultsPerSecond.toFixed(1)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: 'rgba(0,0,0,0.6)' },
  text: { color: '#FFFFFF', fontSize: 12 },
});
