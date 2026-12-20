// Production replacement for src/testing/test-diagnostics.tsx (metro.config.js, 001 research A-34).
// Same exports; renders nothing.
import type { Lens, LiveMetricsSnapshot, LiveSettings, Localization } from '@facebreak/core';

/** Not the test-only marker: production bundles must never contain it. */
export const TEST_DIAGNOSTICS_KIND = 'test-diagnostics-stub';

export interface TestDiagnosticsProps {
  readonly sourceId: string;
  readonly frameCount: number;
  readonly lens: Lens | null;
  readonly premiumRequests: number;
  readonly metrics: LiveMetricsSnapshot;
  /** 007 A-24: the settings in use (overlay-style, detector-mode, averaging-window-s). */
  readonly settings?: LiveSettings;
  readonly localization?: Pick<Localization, 'tag' | 'direction' | 'genderedLocale'>;
}

export function TestDiagnostics(_props: TestDiagnosticsProps) {
  return null;
}
