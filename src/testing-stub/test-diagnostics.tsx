// Production replacement for src/testing/test-diagnostics.tsx (metro.config.js, 001 research A-34).
// Same exports; renders nothing.
import type { Lens, LiveMetricsSnapshot } from '@facebreak/core';

/** Not the test-only marker: production bundles must never contain it. */
export const TEST_DIAGNOSTICS_KIND = 'test-diagnostics-stub';

export interface TestDiagnosticsProps {
  readonly sourceId: string;
  readonly frameCount: number;
  readonly lens: Lens | null;
  readonly premiumRequests: number;
  readonly metrics: LiveMetricsSnapshot;
}

export function TestDiagnostics(_props: TestDiagnosticsProps) {
  return null;
}
