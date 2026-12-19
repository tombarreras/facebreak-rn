// Every src/testing/ module imported from outside src/testing/ needs a production stub with the
// same exports in src/testing-stub/ (research A-34), because metro.config.js redirects those
// imports in production builds.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize, relative, resolve, sep } from 'node:path';

const repoRoot = resolve(__dirname, '..', '..');
const testingDir = join(repoRoot, 'src', 'testing');
const stubDir = join(repoRoot, 'src', 'testing-stub');

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const isSource = (f: string) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) && !/\.generated\.ts$/.test(f);

function resolveModule(fromFile: string, specifier: string): string | undefined {
  const base = normalize(join(dirname(fromFile), specifier));
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return undefined;
}

/** src/testing modules imported from app/ or src/ (outside src/testing/), as paths relative to src/testing/. */
function importedTestingModules(): string[] {
  const files = [...walk(join(repoRoot, 'app')), ...walk(join(repoRoot, 'src'))]
    .filter(isSource)
    .filter((f) => !f.startsWith(testingDir + sep));
  const found = new Set<string>();
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/(?:import|export)[^'"]*?from\s*['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)|require\(\s*['"](\.[^'"]+)['"]\s*\)/g)) {
      const specifier = match[1] ?? match[2] ?? match[3];
      if (!specifier) continue;
      const target = resolveModule(file, specifier);
      if (target?.startsWith(testingDir + sep)) found.add(relative(testingDir, target));
    }
  }
  return [...found].sort();
}

/** Names of the runtime exports of a module (types and interfaces are ignored). */
function runtimeExports(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  const names = new Set<string>();
  for (const m of text.matchAll(/^export\s+(?:async\s+)?(?:const|let|var|function\*?|class)\s+([A-Za-z_$][\w$]*)/gm)) {
    if (m[1]) names.add(m[1]);
  }
  for (const m of text.matchAll(/^export\s+\{([^}]*)\}/gm)) {
    for (const part of (m[1] ?? '').split(',')) {
      const trimmed = part.trim();
      if (!trimmed || trimmed.startsWith('type ')) continue;
      const alias = trimmed.split(/\s+as\s+/).pop();
      if (alias) names.add(alias.trim());
    }
  }
  if (/^export\s+default\b/m.test(text)) names.add('default');
  return [...names].sort();
}

describe('production stubs for src/testing/ (research A-34)', () => {
  const modules = importedTestingModules();

  it('finds the src/testing modules the app imports', () => {
    expect(modules).toContain('fake-frame-source.ts');
  });

  it.each(modules.length > 0 ? modules : ['(none)'])('%s has a stub with the same exports', (module) => {
    const stub = join(stubDir, module);
    if (!existsSync(stub)) {
      throw new Error(`missing stub: src/testing-stub/${module.split(sep).join('/')} (for src/testing/${module})`);
    }
    expect(runtimeExports(stub)).toEqual(runtimeExports(join(testingDir, module)));
  });
});

// 004 contracts/test-launch.md § Test-only surfaces (FR-020): each is registered with the release
// guard, its module (with the marker) is under src/testing/, and it has a production stub without it.
const STILL_SURFACES: readonly { name: string; marker: string; module: string }[] = [
  { name: 'scripted-image-source', marker: 'FACEBREAK_SCRIPTED_IMAGE_SOURCE', module: 'scripted-image-source.ts' },
  { name: 'still-test-controls', marker: 'FACEBREAK_STILL_TEST_CONTROLS', module: 'still-test-controls.tsx' },
];

describe('004 test-only surfaces', () => {
  const registry = JSON.parse(readFileSync(join(repoRoot, 'scripts', 'verify', 'release-guard', 'surfaces.json'), 'utf8')) as {
    surfaces: { name: string; spec: string; requirement: string; markers: string[]; modules: string[] }[];
  };

  it.each(STILL_SURFACES)('$name is registered, has its marker and a stub', ({ name, marker, module }) => {
    const entry = registry.surfaces.find((s) => s.name === name);
    expect(entry).toMatchObject({ spec: '004-still-image-analysis', requirement: 'FR-020', markers: [marker], modules: [module] });
    expect(readFileSync(join(testingDir, module), 'utf8')).toContain(`'${marker}'`);
    const stub = join(stubDir, module);
    expect(existsSync(stub)).toBe(true);
    expect(readFileSync(stub, 'utf8')).not.toContain(marker);
  });
});

// 005 contracts/test-launch.md § Test-only surface (FR-024, FR-028): the recording share target and
// its diagnostics are one surface; the marker is in the target module, and neither stub has it.
describe('005 test-only surface recording-share-target', () => {
  const registry = JSON.parse(readFileSync(join(repoRoot, 'scripts', 'verify', 'release-guard', 'surfaces.json'), 'utf8')) as {
    surfaces: { name: string; spec: string; requirement: string; markers: string[]; modules: string[] }[];
  };
  const marker = 'FACEBREAK_RECORDING_SHARE_TARGET';
  const modules = ['recording-share-target.ts', 'share-test-diagnostics.tsx'];

  it('is registered with its requirement, marker and both modules', () => {
    expect(registry.surfaces.find((s) => s.name === 'recording-share-target')).toMatchObject({
      spec: '005-share-result',
      requirement: '005 FR-024, FR-028',
      markers: [marker],
      modules,
    });
    expect(readFileSync(join(testingDir, 'recording-share-target.ts'), 'utf8')).toContain(`'${marker}'`);
  });

  it.each(modules)('%s has a stub with the same exports and without the marker', (module) => {
    const stub = join(stubDir, module);
    expect(existsSync(stub)).toBe(true);
    expect(readFileSync(stub, 'utf8')).not.toContain(marker);
    expect(runtimeExports(stub)).toEqual(runtimeExports(join(testingDir, module)));
  });
});

// 006 contracts/test-launch.md § Test-only surfaces (FR-031 to FR-033): the fake store and its
// controls are one surface with two markers; neither stub has either marker. It replaces 003's
// test-entitlement surface (research A-15), whose module and stub are deleted.
describe('006 test-only surface fake-store', () => {
  const registry = JSON.parse(readFileSync(join(repoRoot, 'scripts', 'verify', 'release-guard', 'surfaces.json'), 'utf8')) as {
    surfaces: { name: string; spec: string; requirement: string; markers: string[]; modules: string[] }[];
  };
  const modules: Record<string, string> = { 'fake-store.ts': 'FACEBREAK_FAKE_STORE', 'fake-store-controls.tsx': 'FACEBREAK_FAKE_STORE_CONTROLS' };

  it('is registered with its requirement, both markers and both modules', () => {
    expect(registry.surfaces.find((s) => s.name === 'fake-store')).toMatchObject({
      spec: '006-premium-purchase-restore',
      requirement: 'FR-031, FR-032, FR-033',
      markers: ['FACEBREAK_FAKE_STORE', 'FACEBREAK_FAKE_STORE_CONTROLS'],
      modules: Object.keys(modules),
    });
    expect(registry.surfaces.find((s) => s.name === 'test-entitlement')).toBeUndefined();
    expect(existsSync(join(testingDir, 'test-entitlement.ts'))).toBe(false);
    expect(existsSync(join(stubDir, 'test-entitlement.ts'))).toBe(false);
  });

  it.each(Object.entries(modules))('%s has its marker, and a stub with the same exports and no marker', (module, marker) => {
    expect(readFileSync(join(testingDir, module), 'utf8')).toContain(`'${marker}'`);
    const stub = join(stubDir, module);
    expect(existsSync(stub)).toBe(true);
    expect(readFileSync(stub, 'utf8')).not.toContain('FACEBREAK_FAKE_STORE');
    expect(runtimeExports(stub)).toEqual(runtimeExports(join(testingDir, module)));
  });
});
