import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Gh } from './run-metrics.ts';
import { findIosTimings, metricsMarkdown, readRun } from './run-metrics.ts';

const fixture = (name: string) => readFileSync(join(__dirname, '__fixtures__', 'run-metrics', name), 'utf8');

/** A recorded `gh`: answers from the fixtures, writes the artifact on download, and logs each call. */
function recordedGh(options: { failView?: boolean; noArtifact?: boolean } = {}) {
  const calls: string[][] = [];
  const gh: Gh = (args) => {
    calls.push([...args]);
    if (args[0] === 'run' && args[1] === 'view' && args.includes('--json')) return options.failView ? { status: 1, stdout: '' } : { status: 0, stdout: fixture('run.json') };
    if (args.includes('--log')) return { status: 0, stdout: fixture(args.at(-1) === '101' ? 'android-build-log.txt' : 'ios-log.txt') };
    if (args[1] === 'download') {
      if (options.noArtifact) return { status: 1, stdout: '' };
      const dir = args[args.indexOf('-D') + 1] ?? '';
      // upload-artifact keeps paths below the common root (artifacts/).
      mkdirSync(join(dir, 'e2e', 'ios'), { recursive: true });
      writeFileSync(join(dir, 'e2e', 'ios', 'timings.json'), fixture('timings.json'));
      return { status: 0, stdout: '' };
    }
    return { status: 1, stdout: '' };
  };
  return { gh, calls };
}

describe('run-metrics (010 R-7, contracts/ci-validation.md)', () => {
  let work: string;
  beforeEach(() => {
    work = mkdtempSync(join(tmpdir(), 'facebreak-run-metrics-'));
  });
  afterEach(() => rmSync(work, { recursive: true, force: true }));

  it('reads one run with four gh calls: job list, two job logs, the verify-ios artifact', () => {
    const { gh, calls } = recordedGh();
    const inputs = readRun('4242', gh, work);
    expect(calls).toEqual([
      ['run', 'view', '4242', '--json', 'databaseId,createdAt,headSha,event,status,conclusion,jobs'],
      ['run', 'view', '4242', '--log', '--job', '101'],
      ['run', 'view', '4242', '--log', '--job', '202'],
      ['run', 'download', '4242', '-n', 'verify-ios', '-D', expect.stringContaining('run-metrics-4242-') as unknown as string],
    ]);
    expect(inputs?.iosTimings?.flows[0]?.flow).toBe('smoke');
    expect(inputs?.androidBuildLog).toContain('Cache restored from key: gradle-Linux-abc');
  });

  it('prints the SC-005, SC-007 and US4 tables', () => {
    const { gh } = recordedGh();
    const { markdown, runs } = metricsMarkdown(['4242'], gh, work);
    expect(runs[0]?.counted).toBe(true);
    expect(markdown).toContain('Runs: 4242 (1 counted).');
    expect(markdown).toContain('| 4242 | 2026-12-02 | exact | prefix | yes | 21.5 | yes |');
    expect(markdown).toContain('| 4242 | 2026-12-02 | 27 | 90% | yes |');
    expect(markdown).toContain('| 4242 | smoke | 1 | 142 | driver 61 s, launch 38 s, cold start 40 s, rest 3 s |');
    expect(markdown).toContain('SC-007: 1 of 1 iOS jobs within the 45-minute limit: met');
  });

  it('lists an unreadable run without counting it, and a run without timings with a note', () => {
    const failing = recordedGh({ failView: true });
    expect(metricsMarkdown(['1'], failing.gh, work).markdown).toContain('Unreadable (not counted): 1.');
    const noTimings = recordedGh({ noArtifact: true });
    const { markdown } = metricsMarkdown(['4242'], noTimings.gh, work);
    expect(markdown).toContain('- 4242: iOS timings.json unreadable');
    expect(markdown).toContain('| 4242 | unreadable | | | |');
  });

  it('finds timings.json only in an ios folder', () => {
    mkdirSync(join(work, 'e2e', 'android'), { recursive: true });
    writeFileSync(join(work, 'e2e', 'android', 'timings.json'), '{}');
    expect(findIosTimings(work)).toBeUndefined();
    mkdirSync(join(work, 'e2e', 'ios'), { recursive: true });
    writeFileSync(join(work, 'e2e', 'ios', 'timings.json'), '{}');
    expect(findIosTimings(work)).toBe(join(work, 'e2e', 'ios', 'timings.json'));
  });
});
