import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const repoRoot = resolve(__dirname, '..', '..');
const script = join(repoRoot, 'scripts', 'setup', 'install-hooks.ts');

describe('scripts/setup/install-hooks.ts', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'facebreak-hooks-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('sets core.hooksPath to .githooks in the repo-local config', () => {
    expect(spawnSync('git', ['init'], { cwd: dir }).status).toBe(0);
    const run = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
    expect(run.status).toBe(0);
    const value = spawnSync('git', ['config', '--local', '--get', 'core.hooksPath'], { cwd: dir, encoding: 'utf8' });
    expect(value.stdout.trim()).toBe('.githooks');
  });

  it('exits 0 with a skip message outside a git work tree', () => {
    const run = spawnSync(process.execPath, [script], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, GIT_CEILING_DIRECTORIES: resolve(dir, '..') },
    });
    expect(run.status).toBe(0);
    expect(run.stdout).toMatch(/skip/i);
  });
});

// 007 contracts/licenses-build.md § Script (T079): `prepare` writes the js-only licence list so Jest
// and `expo start` work; `licenses:generate` is the same command.
describe('package.json prepare (007)', () => {
  const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')) as { scripts: Record<string, string> };

  it('runs the js-only licence generator', () => {
    expect(pkg.scripts.prepare?.split('&&').map((s) => s.trim())).toContain('node scripts/licenses/generate.ts --platform js-only');
    expect(pkg.scripts['licenses:generate']).toBe('node scripts/licenses/generate.ts --platform js-only');
  });
});
