import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync, inflateRawSync } from 'node:zlib';

import { alignedExtra, entryData, listZipEntries, makeElf, makeZip, readElfLoadAligns } from '@facebreak/core';

import { testApkPath } from './checks/build-android.ts';
import { PLANTS, plantDeflated, plantNoLib, plantP4096, runPlants } from './native-16kb-plants.ts';
import { fakeContext } from './test-support/fake-context.ts';
import type { CheckContext } from './types.ts';

const good = makeElf(64, [{ type: 1, align: 16384 }, { type: 1, align: 16384 }]);

/** An APK whose libraries are stored at 16 KB-aligned offsets. */
function apk(entries: Record<string, Uint8Array>): Uint8Array {
  let offset = 0;
  return makeZip(
    Object.entries(entries).map(([name, data]) => {
      const extra = name.endsWith('.so') ? alignedExtra(name, offset) : 0;
      offset += 30 + name.length + extra + data.length;
      return { name, data, extra };
    }),
  );
}

const APK = apk({
  'AndroidManifest.xml': new Uint8Array([1, 2, 3]),
  'lib/x86_64/libapp.so': good,
  'lib/x86_64/libtflite.so': good,
});

describe('native-16kb plants (010 R-3, contracts/ci-validation.md)', () => {
  let root: string;
  let work: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-plants-'));
    work = mkdtempSync(join(tmpdir(), 'facebreak-plants-work-'));
    const path = testApkPath(join(root, 'artifacts'));
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, APK);
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(work, { recursive: true, force: true });
  });

  const aar = () => {
    const path = join(root, 'fbjni.aar');
    writeFileSync(path, makeZip([{ name: 'jni/x86_64/libfbjni.so', data: new Uint8Array(deflateRawSync(good)), method: 8 }]));
    return [{ gav: 'com.facebook.fbjni:fbjni:0.7.0', path }];
  };
  const context = (artifactsDir: string, env: NodeJS.ProcessEnv): CheckContext => ({ ...fakeContext({ id: 'native-16kb', repoRoot: root, env }), artifactsDir, env });

  it('plants p_align 4096 in place, keeping every other byte', () => {
    const planted = plantP4096(APK);
    expect(planted).toHaveLength(APK.length);
    const entries = listZipEntries(planted);
    const lib = entries.find((e) => e.name === 'lib/x86_64/libapp.so');
    expect(lib && readElfLoadAligns(entryData(planted, lib)).loadAligns).toEqual([4096, 4096]);
    const other = entries.find((e) => e.name === 'lib/x86_64/libtflite.so');
    expect(other && readElfLoadAligns(entryData(planted, other)).loadAligns).toEqual([16384, 16384]);
  });

  it('re-writes the same library DEFLATED without moving the other entries', () => {
    const planted = plantDeflated(APK);
    const before = listZipEntries(APK);
    const after = listZipEntries(planted);
    const lib = after.find((e) => e.name === 'lib/x86_64/libapp.so');
    expect(lib?.method).toBe(8);
    expect(lib && new Uint8Array(inflateRawSync(entryData(planted, lib)))).toEqual(good);
    for (const name of ['AndroidManifest.xml', 'lib/x86_64/libtflite.so']) {
      expect(after.find((e) => e.name === name)?.dataOffset).toBe(before.find((e) => e.name === name)?.dataOffset);
    }
  });

  it('removes every lib/ entry', () => {
    expect(listZipEntries(plantNoLib(APK)).map((e) => e.name)).toEqual(['AndroidManifest.xml']);
  });

  it('catches all three plants with the real check, writes plants.md and deletes the copies', async () => {
    const { results, exitCode, markdown } = await runPlants({
      repoRoot: root,
      artifactsDir: join(root, 'artifacts'),
      workDir: work,
      env: {},
      context,
      listAars: () => Promise.resolve(aar()),
    });
    expect(results.map((r) => [r.plant, r.status, r.caught])).toEqual([
      ['p_align 4096', 'fail', true],
      ['deflated', 'fail', true],
      ['no lib/', 'fail', true],
    ]);
    expect(results.map((r) => r.expected)).toEqual(PLANTS.map((p) => p.expected));
    expect(results[0]?.reason).toContain('segment alignment 4096 < 16384');
    expect(results[1]?.reason).toContain('stored compressed in');
    expect(results[2]?.reason).toContain('no native libraries found in');
    expect(exitCode).toBe(0);
    const written = readFileSync(join(root, 'artifacts', 'verify', 'native-16kb', 'plants.md'), 'utf8');
    expect(written).toBe(markdown);
    expect(written).toContain('| plant | expected | status | reason |');
    expect(written).toContain('| p_align 4096 | segment alignment 4096 < 16384 | fail |');
    expect(readdirSync(work)).toEqual([]);
    // The job's own native-16kb report is not touched.
    expect(existsSync(join(root, 'artifacts', 'verify', 'native-16kb', 'report.json'))).toBe(false);
  });

  it('runs the check once per copy with FACEBREAK_RELEASE_PACKAGE pointing at it, listing the AARs once', async () => {
    const seen: string[] = [];
    let listings = 0;
    await runPlants({
      repoRoot: root,
      artifactsDir: join(root, 'artifacts'),
      workDir: work,
      env: { CI: 'true' },
      context,
      listAars: () => {
        listings += 1;
        return Promise.resolve(aar());
      },
      check: async (ctx, listAars) => {
        await listAars(ctx);
        const copy = ctx.env.FACEBREAK_RELEASE_PACKAGE ?? '';
        expect(existsSync(copy)).toBe(true);
        expect(existsSync(testApkPath(ctx.artifactsDir))).toBe(true);
        expect(ctx.env.CI).toBe('true');
        seen.push(copy);
        return { status: 'fail', reason: 'segment alignment 4096 < 16384; stored compressed in; no native libraries found in' };
      },
    });
    expect(new Set(seen).size).toBe(3);
    expect(listings).toBe(1);
  });

  it('exits 1 and marks the row when a plant is not caught with its expected text', async () => {
    const { results, exitCode, markdown } = await runPlants({
      repoRoot: root,
      artifactsDir: join(root, 'artifacts'),
      workDir: work,
      env: {},
      context,
      listAars: () => Promise.resolve(aar()),
      plants: [{ name: 'no-op', expected: 'segment alignment 4096 < 16384', make: (bytes) => bytes }],
    });
    expect(results).toEqual([expect.objectContaining({ plant: 'no-op', status: 'pass', caught: false })]);
    expect(exitCode).toBe(1);
    expect(markdown).toContain('**pass (not caught)**');
    expect(readdirSync(work)).toEqual([]);
  });
});
