// Production replacement for src/testing/fake-store-controls.tsx (metro.config.js, 001 research
// A-34). Same exports; renders nothing (006 FR-032).
import type { StoreSetup } from './fake-store';

/** Not the test-only marker: production bundles must never contain it. */
export const FAKE_STORE_CONTROLS_KIND = 'fake-store-controls-stub';

export const CACHE_POLL_MS = 250;

export interface FakeStoreControlsProps {
  readonly setup: Pick<StoreSetup, 'kind' | 'controls'>;
}

export function FakeStoreControls(_props: FakeStoreControlsProps) {
  return null;
}
