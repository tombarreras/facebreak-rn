import { spawnSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import type { BoundaryViolation } from '../../scripts/verify/checks/cruise-core.ts';

const repoRoot = resolve(__dirname, '..', '..');
const probe = join(repoRoot, 'packages', 'core', 'src', '__boundary_probe__.ts');
const cruiser = join(repoRoot, 'scripts', 'verify', 'checks', 'cruise-core.ts');

// dependency-cruiser is ESM-only, so its JS API runs in a Node child process
// (scripts/verify/checks/cruise-core.ts) rather than inside Jest's CommonJS runtime.
function cruise(): BoundaryViolation[] {
  const run = spawnSync(process.execPath, [cruiser, repoRoot], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`cruise-core failed: ${run.stderr}`);
  return JSON.parse(run.stdout) as BoundaryViolation[];
}

function probeViolations(): BoundaryViolation[] {
  return cruise().filter((v) => v.from.endsWith('__boundary_probe__.ts'));
}

describe('core-boundary (dependency-cruiser)', () => {
  afterEach(() => {
    rmSync(probe, { force: true });
  });

  it('reports a react-native import in core, naming the file and the module', () => {
    writeFileSync(probe, "import { View } from 'react-native';\nexport const probe = View;\n");
    const hits = probeViolations();
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((v) => v.to.includes('react-native'))).toBe(true);
  }, 60_000);

  it('reports an expo import in core', () => {
    writeFileSync(probe, "import { File } from 'expo-file-system';\nexport const probe = File;\n");
    expect(probeViolations().some((v) => v.to.includes('expo-file-system'))).toBe(true);
  }, 60_000);

  it('reports a relative import that leaves packages/core', () => {
    writeFileSync(probe, "import { x } from '../../../src/ui/x';\nexport const probe = x;\n");
    const hits = probeViolations();
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((v) => v.to.includes('src/ui/x'))).toBe(true);
  }, 60_000);

  it('reports a Node built-in import in core', () => {
    writeFileSync(probe, "import { readFileSync } from 'node:fs';\nexport const probe = readFileSync;\n");
    expect(probeViolations().some((v) => v.rule === 'core-no-node-builtins')).toBe(true);
  }, 60_000);

  it('finds no violations in a clean packages/core', () => {
    expect(cruise()).toEqual([]);
  }, 60_000);
});
