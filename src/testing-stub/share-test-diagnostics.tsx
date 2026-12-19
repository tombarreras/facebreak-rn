// Production replacement for src/testing/share-test-diagnostics.tsx (metro.config.js, 001 research
// A-34). Same exports; renders nothing.
import type { ShareServices } from '../ui/share/share-services';

export const SHARE_FILES_POLL_MS = 250;

export function ShareTestDiagnostics(_props: { services: ShareServices }) {
  return null;
}
