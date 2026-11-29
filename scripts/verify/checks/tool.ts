// Helpers shared by the check runners. Tools run through `node <package bin>` so no shell or npx
// is needed on any OS.
import { join } from 'node:path';

export const TEN_MINUTES = 10 * 60_000;

export function nodeTool(repoRoot: string, binPath: string): string {
  return join(repoRoot, 'node_modules', ...binPath.split('/'));
}

export function exited(code: number | null, timedOut: boolean, spawnError?: string): string {
  if (spawnError) return `could not start: ${spawnError}`;
  if (timedOut) return 'timed out';
  return `exited with code ${String(code)}`;
}
