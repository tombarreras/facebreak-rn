// Sets this repository's core.hooksPath to .githooks (repo-local config only, research A-22).
// Runs from `npm install` via the `prepare` script. Outside a git work tree it does nothing.
import { spawnSync } from 'node:child_process';

export function installHooks(cwd: string = process.cwd()): { installed: boolean; message: string } {
  const inside = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd, encoding: 'utf8' });
  if (inside.status !== 0 || inside.stdout.trim() !== 'true') {
    return { installed: false, message: 'install-hooks: not inside a git work tree, skipping' };
  }
  const set = spawnSync('git', ['config', '--local', 'core.hooksPath', '.githooks'], { cwd, encoding: 'utf8' });
  if (set.status !== 0) {
    throw new Error(`install-hooks: git config failed: ${set.stderr}`);
  }
  return { installed: true, message: 'install-hooks: core.hooksPath set to .githooks' };
}

if (import.meta.main) {
  const result = installHooks();
  console.log(result.message);
}
