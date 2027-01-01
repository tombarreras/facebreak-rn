// `node scripts/release/build-android.ts` (011 FR-004 to FR-006): builds the production app bundle and an
// APK of the same code, inspects them, and leaves the bundle in artifacts/release/. It never sees the
// upload key: Expo's template signs with the public debug key, and the publish job signs again.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseSurfaceRegistry } from '@facebreak/core';

import { readGoldenInputs } from '../assets/fetch.ts';
import { generateFixtureMap } from '../fixtures/generate-map.ts';
import { findAapt2 } from '../verify/checks/permissions.ts';
import { nodeTool } from '../verify/checks/tool.ts';
import { REGISTRY_FILE } from '../verify/release-guard/release-guard.ts';
import type { Expected } from './inspect.ts';
import { RELEASE_ABIS, releaseProblems } from './inspect.ts';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const androidDir = join(repoRoot, 'android');
const env: NodeJS.ProcessEnv = { ...process.env, APP_VARIANT: 'production', CI: '1' };

function run(command: string, args: readonly string[], cwd = repoRoot): void {
  const result = spawnSync(command, args, { cwd, env, stdio: 'inherit' });
  if (result.status !== 0) throw new Error(`${args[0] ?? command} failed (exit ${String(result.status ?? result.error?.message)})`);
}

function capture(command: string, args: readonly string[]): string {
  const result = spawnSync(command, args, { cwd: repoRoot, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`${args.slice(0, 2).join(' ')} failed: ${result.stderr}`);
  return result.stdout;
}

/** SHA-256 to repo path of every fixture file, private and synthetic. */
function fixtureHashes(): Map<string, string> {
  const root = join(repoRoot, 'fixtures');
  const files = readdirSync(root, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && /\.(jpe?g|png|webp|heic)$/i.test(f.name));
  return new Map(
    files.map((f) => {
      const path = join(f.parentPath, f.name);
      return [createHash('sha256').update(readFileSync(path)).digest('hex'), relative(repoRoot, path)];
    }),
  );
}

function main(): void {
  if (!process.env.FACEBREAK_VERSION_CODE) throw new Error('FACEBREAK_VERSION_CODE must be set for a release build (011 FR-006)');
  const aapt2 = findAapt2(process.env.ANDROID_HOME);
  if (!aapt2) throw new Error('aapt2 not found: set ANDROID_HOME');

  const expo = nodeTool(repoRoot, 'expo/bin/cli');
  const config = JSON.parse(capture(process.execPath, [expo, 'config', '--json', '--type', 'public'])) as { version: string; android: { package: string; versionCode: number } };
  const expected: Expected = { packageName: config.android.package, versionCode: config.android.versionCode, versionName: config.version };
  if (String(expected.versionCode) !== process.env.FACEBREAK_VERSION_CODE) throw new Error(`the app config has version code ${expected.versionCode}, not FACEBREAK_VERSION_CODE`);

  // npm ci wrote the bundled-models map before assets:fetch had downloaded any model, so it is empty.
  generateFixtureMap(repoRoot);
  run(process.execPath, [expo, 'prebuild', '--platform', 'android', '--no-install', '--clean']);
  run(join(androidDir, 'gradlew'), [':app:bundleRelease', ':app:assembleRelease', `-PreactNativeArchitectures=${RELEASE_ABIS.join(',')}`, '--console=plain'], androidDir);

  const outputs = join(androidDir, 'app', 'build', 'outputs');
  const aab = join(outputs, 'bundle', 'release', 'app-release.aab');
  const apk = join(outputs, 'apk', 'release', 'app-release.apk');
  for (const file of [aab, apk]) if (!existsSync(file)) throw new Error(`Gradle succeeded but ${relative(repoRoot, file)} is missing`);

  const { lock } = readGoldenInputs(repoRoot);
  const registry = parseSurfaceRegistry(JSON.parse(readFileSync(join(repoRoot, ...REGISTRY_FILE), 'utf8')));
  const fixtures = fixtureHashes();
  const problems = releaseProblems(
    {
      apk: readFileSync(apk),
      aab: readFileSync(aab),
      badging: capture(aapt2, ['dump', 'badging', apk]),
      manifestTree: capture(aapt2, ['dump', 'xmltree', '--file', 'AndroidManifest.xml', apk]),
      models: new Map(lock.models.map((m) => [m.fileName, m.sha256])),
      fixtures,
      markers: registry.surfaces.flatMap((s) => s.markers),
    },
    expected,
  );
  if (fixtures.size === 0) problems.push('no fixture file on disk to compare with (run npm run assets:fetch)');
  if (problems.length > 0) throw new Error(`the release build failed its checks:\n- ${problems.join('\n- ')}`);

  const out = join(repoRoot, 'artifacts', 'release', 'app-release.aab');
  mkdirSync(dirname(out), { recursive: true });
  copyFileSync(aab, out);
  const summary = `Release build ${expected.versionName} (${expected.versionCode}), ${expected.packageName}: every check passed, ${lock.models.length} models, ${RELEASE_ABIS.join(' and ')}.`;
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
