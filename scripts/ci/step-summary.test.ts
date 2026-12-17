import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { VerifyRun } from '@facebreak/core';

import { annotations, ccacheLine, flowTimingsLines, nativeLine, parseCcacheStats, summaryMarkdown } from './step-summary.ts';

const run: VerifyRun = {
  mode: 'fast',
  gate: false,
  host: { os: 'linux', iosAvailable: false, androidAvailable: false },
  startedAt: '2026-11-25T00:00:00Z',
  finishedAt: '2026-11-25T00:01:00Z',
  exitCode: 1,
  checks: [
    { id: 'typecheck', status: 'pass', durationMs: 14_000, attempts: 1, details: ['artifacts/verify/typecheck.log'] },
    { id: 'unit', status: 'fail', reason: 'core > sums | adds: expected 2', durationMs: 21_000, attempts: 1, details: ['artifacts/verify/junit/jest.xml'] },
    { id: 'e2e-android', status: 'flaky', reason: 'smoke.yaml passed on retry 2/2', durationMs: 100_000, attempts: 2, details: ['artifacts/e2e/android/smoke'] },
    { id: 'build-ios', status: 'not-run', reason: 'iOS unavailable on this host', durationMs: 0, attempts: 1, details: [] },
  ],
};

describe('step summary', () => {
  it('turns summary.json into a Markdown table', () => {
    const md = summaryMarkdown(run, 'static');
    expect(md).toContain('## static (fast) - linux');
    expect(md).toContain('| Check | Status | Time | Details |');
    expect(md).toContain('| typecheck | pass | 14s | `artifacts/verify/typecheck.log` |');
    expect(md).toContain('| unit | **FAIL** | 21s | core > sums \\| adds: expected 2 `artifacts/verify/junit/jest.xml` |');
    expect(md).toContain('| build-ios | not-run |  | iOS unavailable on this host |');
  });

  it('writes one ::error per failed check and one ::warning per flaky check, with the reason and details path', () => {
    expect(annotations(run)).toEqual([
      '::error title=verify unit::core > sums | adds: expected 2 (details: artifacts/verify/junit/jest.xml)',
      '::warning title=verify e2e-android::smoke.yaml passed on retry 2/2 (details: artifacts/e2e/android/smoke)',
    ]);
  });

  it('escapes newlines and percent signs in annotations', () => {
    const [line] = annotations({ ...run, checks: [{ id: 'lint', status: 'fail', reason: '100%\nbad', durationMs: 0, attempts: 1, details: [] }] });
    expect(line).toBe('::error title=verify lint::100%25%0Abad');
  });
});

describe('native-16kb line (009 contracts/native-16kb.md)', () => {
  it('names the number of libraries, the ABIs and the verdict', () => {
    const lib = { name: 'a.so' } as never;
    expect(nativeLine({ libraries: [lib, lib, lib], abis: ['arm64-v8a', 'x86_64'], verdict: 'pass' })).toBe('native-16kb: 3 libraries, arm64-v8a x86_64, pass');
    expect(nativeLine({ libraries: [], abis: [], verdict: 'fail' })).toBe('native-16kb: 0 libraries, no ABIs, fail');
  });
});

describe('iOS ccache line (009 FR-040)', () => {
  const stats = readFileSync(join(__dirname, '__fixtures__', 'ccache-stats.txt'), 'utf8');

  it('parses hits and misses from ccache --show-stats --verbose', () => {
    expect(parseCcacheStats(stats)).toEqual({ hits: 2301, misses: 111 });
  });

  it('writes hits, misses, hit rate and whether the cache was restored', () => {
    expect(ccacheLine(parseCcacheStats(stats) ?? { hits: -1, misses: -1 }, true)).toBe('iOS ccache: 2301 hits, 111 misses (95.4%), cache restored');
    expect(ccacheLine({ hits: 0, misses: 900 }, false)).toBe('iOS ccache: 0 hits, 900 misses (0.0%), cache missed');
    expect(ccacheLine({ hits: 0, misses: 0 }, false)).toBe('iOS ccache: 0 hits, 0 misses (0.0%), cache missed');
  });

  it('returns undefined for output without statistics', () => {
    expect(parseCcacheStats('ccache: command not found')).toBeUndefined();
  });
});

describe('flow timings line (010 contracts/flow-timings.md)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'facebreak-summary-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const timings = (platform: 'android' | 'ios', durations: number[][]) => ({
    platform,
    limitMs: platform === 'ios' ? 360_000 : 180_000,
    flows: durations.map((ds, i) => ({ flow: `f${i}`, attempts: ds.map((durationMs, j) => ({ attempt: j + 1, startedAt: '2026-12-01T00:00:00Z', durationMs, status: 'pass' })) })),
  });

  it('prints no line when no timings.json exists', () => {
    expect(flowTimingsLines(dir)).toEqual([]);
  });

  it('prints one line per E2E folder with a timings.json', () => {
    mkdirSync(join(dir, 'e2e', 'ios'), { recursive: true });
    writeFileSync(join(dir, 'e2e', 'ios', 'timings.json'), JSON.stringify(timings('ios', [[142_000], [100_000], [90_000]])));
    mkdirSync(join(dir, 'e2e', 'android'), { recursive: true });
    writeFileSync(join(dir, 'e2e', 'android', 'timings.json'), JSON.stringify(timings('android', [[200_000, 60_000]])));
    expect(flowTimingsLines(dir)).toEqual([
      'Android flows: 1 flow, 2 attempts, longest 3 min 20 s, all under 3 min: no',
      'iOS flows: 3 flows, 3 attempts, longest 2 min 22 s, all under 3 min: yes',
    ]);
  });
});
