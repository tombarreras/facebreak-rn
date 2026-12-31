import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { DRIVER_NOT_STARTED } from '../verify/e2e/maestro-runner.ts';
import { classifyIosRun, ranOutOfTime, SIMULATOR_STEPS } from './ios-failure-kind.ts';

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

  it('is infra when the verify step ran out of its time limit without a summary (010 A-50)', () => {
    expect(classifyIosRun(undefined, true)).toBe('infra');
    expect(classifyIosRun({}, true)).toBe('infra');
    expect(classifyIosRun({ checks: [check('golden-ios', 'fail', 'HairStyleModel4  gender/model-01  model  top-label-mismatch')] }, true)).toBe('test');
  });

  it('is test when a check or flow had really failed before the time limit (010 A-53)', () => {
    const golden = { checks: [check('golden-ios', 'fail', 'HairStyleModel4  gender/model-01  model  top-label-mismatch')] };
    expect(classifyIosRun(undefined, true, golden)).toBe('test');
    expect(classifyIosRun(undefined, true, { flows: [{ flow: 'smoke', status: 'fail', reason: 'smoke.yaml: Assertion is false: frame-count increases' }] })).toBe('test');
    expect(classifyIosRun(undefined, true, { flows: [{ flow: 'smoke', status: 'fail', reason: 'smoke.yaml: timed out after 6m' }] })).toBe('test');
    expect(classifyIosRun(undefined, true, { checks: [check('golden-ios', 'pass')], flows: [{ flow: 'smoke', status: 'pass' }] })).toBe('infra');
  });

  it("is infra when Maestro's iOS driver did not start (010 A-53)", () => {
    const reason = `share-live.yaml: ${DRIVER_NOT_STARTED}`;
    expect(classifyIosRun({ checks: [check('e2e-ios', 'fail', reason)] })).toBe('infra');
    expect(classifyIosRun(undefined, true, { flows: [{ flow: 'share-live', status: 'fail', reason }] })).toBe('infra');
  });

  it('counts a step as out of time only within a minute of its limit (010 A-50)', () => {
    expect(ranOutOfTime(1000, 38, 1000 + 38 * 60)).toBe(true);
    expect(ranOutOfTime(1000, 38, 1000 + 37 * 60)).toBe(true);
    expect(ranOutOfTime(1000, 38, 1000 + 30 * 60)).toBe(false);
    expect(ranOutOfTime(undefined, 38, 5000)).toBe(false);
    expect(ranOutOfTime(1000, undefined, 5000)).toBe(false);
  });

  it('names exactly the simulator steps scripts/verify/device/ios.ts runs', () => {
    const source = readFileSync(join(__dirname, '..', 'verify', 'device', 'ios.ts'), 'utf8');
    const steps = new Set([...source.matchAll(/this\.xcrun\('([^']+)'/g)].map((m) => m[1]));
    expect([...steps].sort()).toEqual([...SIMULATOR_STEPS].sort());
  });
});
