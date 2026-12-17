// Production replacement for src/testing/fake-preview.tsx (metro.config.js, 001 research A-34).
// Same exports; renders nothing.
import type { FrameSource } from '@facebreak/core';

/** Not the test-only marker: production bundles must never contain it. */
export const FAKE_PREVIEW_KIND = 'fake-preview-stub';

export interface FakePreviewProps {
  readonly source: FrameSource;
  readonly mirrored: boolean;
  readonly assets?: Readonly<Record<string, readonly number[]>>;
}

export function FakePreview(_props: FakePreviewProps) {
  return null;
}
