// .github/workflows/ci.yml against contracts/ci-gate.md (parsed with `yaml`, research A-28).
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { parse } from 'yaml';

interface Step {
  uses?: string;
  run?: string;
  if?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
}
interface Job {
  'runs-on': string;
  'timeout-minutes': number;
  if?: string;
  needs?: string[];
  steps: Step[];
}
interface Workflow {
  on: Record<string, unknown>;
  concurrency: { group: string; 'cancel-in-progress': boolean };
  jobs: Record<string, Job>;
}

const text = readFileSync(join(resolve(__dirname, '..', '..'), '.github', 'workflows', 'ci.yml'), 'utf8');
const workflow = parse(text) as Workflow;

describe('.github/workflows/ci.yml', () => {
  it('has the contract triggers and concurrency', () => {
    expect(workflow.on).toEqual({
      pull_request: { branches: ['main'], types: ['opened', 'synchronize', 'reopened', 'ready_for_review'] },
      push: { 'branches-ignore': ['main'] },
      workflow_dispatch: {},
    });
    expect(workflow.concurrency).toEqual({ group: 'ci-${{ github.ref }}', 'cancel-in-progress': true });
  });

  it.each([
    ['static', 'ubuntu-24.04', 15],
    ['android', 'ubuntu-24.04', 30],
    ['ios', 'macos-15', 30],
    ['gate', 'ubuntu-24.04', 2],
  ])('has job %s on %s with a %d-minute timeout', (name, runner, timeout) => {
    expect(workflow.jobs[name]?.['runs-on']).toBe(runner);
    expect(workflow.jobs[name]?.['timeout-minutes']).toBe(timeout);
  });

  it('has exactly the four jobs', () => {
    expect(Object.keys(workflow.jobs).sort()).toEqual(['android', 'gate', 'ios', 'static']);
  });

  it('runs ios only on manual runs and ready pull requests (exact expression)', () => {
    expect(workflow.jobs.ios?.if).toBe(
      "github.event_name == 'workflow_dispatch' || (github.event_name == 'pull_request' && !github.event.pull_request.draft)",
    );
  });

  it('makes gate need all three jobs and always run', () => {
    expect(workflow.jobs.gate?.needs).toEqual(['static', 'android', 'ios']);
    expect(workflow.jobs.gate?.if).toBe('always()');
    expect(workflow.jobs.gate?.steps.some((s) => s.run?.includes('scripts/ci/gate.ts'))).toBe(true);
  });

  it('uploads artifacts with if: always() and retention-days: 14 in every job that uploads (FR-022)', () => {
    const uploads = Object.entries(workflow.jobs).flatMap(([name, job]) =>
      job.steps.filter((s) => s.uses?.startsWith('actions/upload-artifact@')).map((s) => [name, s] as const),
    );
    expect(uploads.map(([name, s]) => [name, s.with?.name])).toEqual([
      ['static', 'verify-static'],
      ['android', 'verify-android'],
      ['ios', 'verify-ios'],
    ]);
    for (const [, step] of uploads) {
      expect(step.if).toBe('always()');
      expect(step.with?.['retention-days']).toBe(14);
    }
  });

  it('pins every third-party action to a 40-hex commit SHA with a version comment', () => {
    const lines = text.split('\n').filter((l) => /^\s*-?\s*uses:/.test(l));
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      // owner/repo or owner/repo/subdir (e.g. actions/cache/restore), always at a full commit SHA
      expect(line).toMatch(/uses:\s+[\w.-]+\/[\w.-]+(?:\/[\w.-]+)*@[0-9a-f]{40}\s+#\s+v\d+\.\d+\.\d+\s*$/);
    }
  });

  it('passes FACEBREAK_ASSETS_TOKEN only to the android and ios jobs', () => {
    const using = Object.entries(workflow.jobs)
      .filter(([, job]) => JSON.stringify(job).includes('FACEBREAK_ASSETS_TOKEN'))
      .map(([name]) => name);
    expect(using).toEqual(['android', 'ios']);
    expect(text.split('\n').filter((l) => l.includes('secrets.')).every((l) => l.includes('secrets.FACEBREAK_ASSETS_TOKEN'))).toBe(true);
  });

  it('writes a step summary in every verify job and runs the android checks in an API 35 x86_64 google_apis emulator', () => {
    for (const name of ['static', 'android', 'ios']) {
      expect(workflow.jobs[name]?.steps.some((s) => s.run?.includes('scripts/ci/step-summary.ts') && s.if === 'always()')).toBe(true);
    }
    const emulator = workflow.jobs.android?.steps.find((s) => s.uses?.startsWith('ReactiveCircus/android-emulator-runner@'));
    expect(emulator?.with).toMatchObject({ 'api-level': 35, arch: 'x86_64', target: 'google_apis' });
    expect(String(emulator?.with?.script)).toContain('golden-android');
    expect(String(emulator?.with?.script)).toContain('e2e-android');
  });

  it('builds the Android APK (x86_64 only) before the emulator starts, not while it runs', () => {
    const steps = workflow.jobs.android?.steps ?? [];
    const build = steps.findIndex((s) => s.run?.includes('build-android'));
    const emulator = steps.findIndex((s) => s.uses?.startsWith('ReactiveCircus/android-emulator-runner@'));
    expect(build).toBeGreaterThanOrEqual(0);
    expect(build).toBeLessThan(emulator);
    expect(steps[build]?.env?.FACEBREAK_ANDROID_ARCHS).toBe('x86_64');
    expect(String(steps[emulator]?.with?.script)).not.toContain('build-android');
  });

  it('checks out the full history for the static job and installs gitleaks with a checksum', () => {
    const checkout = workflow.jobs.static?.steps[0];
    expect(checkout?.with?.['fetch-depth']).toBe(0);
    expect(workflow.jobs.static?.steps.some((s) => s.run?.includes('scripts/ci/install-gitleaks.ts'))).toBe(true);
    expect(workflow.jobs.static?.steps.some((s) => s.run?.includes('secrets'))).toBe(true);
  });
});
