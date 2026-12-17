import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { classifyIosRun, SIMULATOR_STEPS } from './ios-failure-kind.ts';

const check = (id: string, status: 'pass' | 'fail' | 'flaky' | 'not-run', reason?: string) => ({ id, status, reason, durationMs: 1, attempts: 1, details: [] });

describe('classifyIosRun (001 FR-020, amended 2026-12-17)', () => {
  it('is none when no check failed', () => {
    expect(classifyIosRun({ checks: [check('build-ios', 'pass'), check('e2e-ios', 'flaky')] })).toBe('none');
  });

  it('is infra when every failure is a simulator command timing out (run 48303090244)', () => {
    const run = { checks: [check('build-ios', 'pass'), check('golden-ios', 'fail', 'launch: timed out after 1m'), check('e2e-ios', 'fail', 'install: timed out after 2m')] };
    expect(classifyIosRun(run)).toBe('infra');
  });

  it('is test when any failure is a real result', () => {
    expect(classifyIosRun({ checks: [check('golden-ios', 'fail', 'launch: timed out after 1m'), check('e2e-ios', 'fail', 'flow 02-capture: Assertion is false: "Results" is visible')] })).toBe('test');
    expect(classifyIosRun({ checks: [check('golden-ios', 'fail', 'HairStyleModel4  gender/model-01  model  top-label-mismatch')] })).toBe('test');
  });

  it('keeps golden and flow timeouts as test failures: the app itself may hang', () => {
    expect(classifyIosRun({ checks: [check('golden-ios', 'fail', 'golden run timed out after 10m (no golden-results.json on ios)')] })).toBe('test');
    expect(classifyIosRun({ checks: [check('e2e-ios', 'fail', 'timed out after 6m')] })).toBe('test');
  });

  it('is test when the build fails or the summary is missing or unreadable', () => {
    expect(classifyIosRun({ checks: [check('build-ios', 'fail', 'xcodebuild exit code 65')] })).toBe('test');
    expect(classifyIosRun(undefined)).toBe('test');
    expect(classifyIosRun({})).toBe('test');
  });

  it('names exactly the simulator steps scripts/verify/device/ios.ts runs', () => {
    const source = readFileSync(join(__dirname, '..', 'verify', 'device', 'ios.ts'), 'utf8');
    const steps = new Set([...source.matchAll(/this\.xcrun\('([^']+)'/g)].map((m) => m[1]));
    expect([...steps].sort()).toEqual([...SIMULATOR_STEPS].sort());
  });
});
