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
  needs?: string[] | string;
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
      push: { branches: ['main'] },
      workflow_dispatch: {},
    });
    expect(workflow.concurrency).toEqual({ group: 'ci-${{ github.ref }}', 'cancel-in-progress': true });
  });

  it.each([
    ['changes', 'ubuntu-24.04', 5],
    ['static', 'ubuntu-24.04', 15],
    ['android-build', 'ubuntu-24.04', 30],
    ['android', 'ubuntu-24.04', 30],
    ['ios', 'macos-26', 30],
    ['gate', 'ubuntu-24.04', 2],
  ])('has job %s on %s with a %d-minute timeout', (name, runner, timeout) => {
    expect(workflow.jobs[name]?.['runs-on']).toBe(runner);
    expect(workflow.jobs[name]?.['timeout-minutes']).toBe(timeout);
  });

  it('has exactly the six jobs', () => {
    expect(Object.keys(workflow.jobs).sort()).toEqual(['android', 'android-build', 'changes', 'gate', 'ios', 'static']);
  });

  it('runs ios only on manual runs and ready pull requests that change more than documentation (exact expression)', () => {
    expect(workflow.jobs.ios?.needs).toBe('changes');
    expect(workflow.jobs.ios?.if).toBe(
      "needs.changes.outputs.docs_only != 'true' && (github.event_name == 'workflow_dispatch' || (github.event_name == 'pull_request' && !github.event.pull_request.draft))",
    );
  });

  it('skips the Android build (and so the emulator job) for documentation-only changes, never static', () => {
    expect(workflow.jobs['android-build']?.needs).toBe('changes');
    expect(workflow.jobs['android-build']?.if).toBe("needs.changes.outputs.docs_only != 'true'");
    expect(workflow.jobs.android?.needs).toBe('android-build');
    expect(workflow.jobs.static?.needs).toBeUndefined();
    expect(workflow.jobs.static?.if).toBeUndefined();
  });

  it('classifies the change with scripts/ci/docs-only.ts on the full history', () => {
    const steps = workflow.jobs.changes?.steps ?? [];
    expect(steps[0]?.with?.['fetch-depth']).toBe(0);
    const classify = steps.find((s) => s.run?.includes('scripts/ci/docs-only.ts'));
    expect(classify?.env).toEqual({ BASE_REF: '${{ github.base_ref }}', BEFORE: '${{ github.event.before }}', SHA: '${{ github.sha }}' });
    expect((workflow.jobs.changes as unknown as { outputs?: Record<string, string> }).outputs).toEqual({ docs_only: '${{ steps.classify.outputs.docs_only }}' });
  });

  it('makes gate need every job and always run', () => {
    expect(workflow.jobs.gate?.needs).toEqual(['changes', 'static', 'android-build', 'android', 'ios']);
    expect(workflow.jobs.gate?.if).toBe('always()');
    expect(workflow.jobs.gate?.steps.some((s) => s.run?.includes('scripts/ci/gate.ts'))).toBe(true);
  });

  it('uploads verify artifacts with if: always() and retention-days: 14 in every verify job (FR-022)', () => {
    const uploads = Object.entries(workflow.jobs).flatMap(([name, job]) =>
      job.steps.filter((s) => s.uses?.startsWith('actions/upload-artifact@')).map((s) => [name, s] as const),
    );
    expect(uploads.map(([name, s]) => [name, s.with?.name])).toEqual([
      ['static', 'verify-static'],
      ['android-build', 'verify-android-build'],
      ['android-build', 'android-apk'],
      ['android', 'verify-android'],
      ['ios', 'verify-ios'],
    ]);
    for (const [, step] of uploads.filter(([, s]) => String(s.with?.name).startsWith('verify-'))) {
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

  it('passes FACEBREAK_ASSETS_TOKEN only to android-build, android (APK decryption) and ios', () => {
    const using = Object.entries(workflow.jobs)
      .filter(([, job]) => JSON.stringify(job).includes('FACEBREAK_ASSETS_TOKEN'))
      .map(([name]) => name);
    expect(using).toEqual(['android-build', 'android', 'ios']);
    expect(text.split('\n').filter((l) => l.includes('secrets.')).every((l) => l.includes('secrets.FACEBREAK_ASSETS_TOKEN'))).toBe(true);
  });

  it('writes a step summary in every verify job and runs the android checks in an API 35 x86_64 google_apis emulator', () => {
    for (const name of ['static', 'android-build', 'android', 'ios']) {
      expect(workflow.jobs[name]?.steps.some((s) => s.run?.includes('scripts/ci/step-summary.ts') && s.if === 'always()')).toBe(true);
    }
    const emulator = workflow.jobs.android?.steps.find((s) => s.uses?.startsWith('ReactiveCircus/android-emulator-runner@'));
    expect(emulator?.with).toMatchObject({ 'api-level': 35, arch: 'x86_64', target: 'google_apis' });
    expect(String(emulator?.with?.script)).toContain('golden-android');
    expect(String(emulator?.with?.script)).toContain('e2e-android');
  });

  it('builds the APK (x86_64 only, through ccache) in android-build and hands it to the android job', () => {
    const build = workflow.jobs['android-build']?.steps.find((s) => s.run?.includes('build-android'));
    expect(build?.env).toMatchObject({ FACEBREAK_ANDROID_ARCHS: 'x86_64', CMAKE_CXX_COMPILER_LAUNCHER: 'ccache' });
    const apk = workflow.jobs['android-build']?.steps.find((s) => s.with?.name === 'android-apk');
    expect(apk?.with?.path).toBe('${{ runner.temp }}/app-test.apk.enc');

    const android = workflow.jobs.android;
    expect(android?.needs).toBe('android-build');
    const steps = android?.steps ?? [];
    const download = steps.findIndex((s) => s.uses?.startsWith('actions/download-artifact@'));
    const emulator = steps.findIndex((s) => s.uses?.startsWith('ReactiveCircus/android-emulator-runner@'));
    expect(steps[download]?.with).toEqual({ name: 'android-apk', path: '${{ runner.temp }}/android-apk' });
    const decrypt = steps.findIndex((s) => s.run?.includes('openssl enc -d -aes-256-cbc'));
    expect(decrypt).toBeGreaterThan(download);
    expect(decrypt).toBeLessThan(emulator);
    expect(steps[decrypt]?.run).toContain('-out artifacts/build/android/app-test.apk');
    expect(download).toBeLessThan(emulator);
    expect(String(steps[emulator]?.with?.script)).not.toContain('build-android');
  });

  it('never uploads the plaintext test APK, which bundles the private models and fixtures', () => {
    const uploads = Object.values(workflow.jobs).flatMap((job) => job.steps.filter((s) => s.uses?.startsWith('actions/upload-artifact@')));
    for (const step of uploads) {
      const paths = String(step.with?.path).split('\n').map((l) => l.trim()).filter(Boolean);
      for (const path of paths) {
        expect(path).not.toMatch(/\.apk$|\.app\/?$|\.ipa$|artifacts\/build/);
      }
    }
    const build = workflow.jobs['android-build']?.steps ?? [];
    const encrypt = build.findIndex((s) => s.run?.includes('openssl enc -aes-256-cbc'));
    const upload = build.findIndex((s) => s.with?.name === 'android-apk');
    expect(encrypt).toBeGreaterThanOrEqual(0);
    expect(encrypt).toBeLessThan(upload);
    expect(build[encrypt]?.env?.APK_KEY).toBe('${{ secrets.FACEBREAK_ASSETS_TOKEN }}');
  });

  it.each(['android-build', 'android'])('frees runner disk space in %s before installing anything', (name) => {
    const steps = workflow.jobs[name]?.steps ?? [];
    const free = steps.findIndex((s) => s.run?.includes('sudo rm -rf /usr/share/dotnet'));
    const npmCi = steps.findIndex((s) => s.run === 'npm ci');
    expect(free).toBeGreaterThanOrEqual(0);
    expect(free).toBeLessThan(npmCi);
  });

  it('selects Xcode 26 in the ios job before installing anything', () => {
    const steps = workflow.jobs.ios?.steps ?? [];
    const select = steps.findIndex((s) => s.run?.includes('xcode-select -s') && s.run.includes('Xcode_26'));
    const npmCi = steps.findIndex((s) => s.run === 'npm ci');
    expect(select).toBeGreaterThanOrEqual(0);
    expect(select).toBeLessThan(npmCi);
  });

  it('checks out the full history for the static job and installs gitleaks with a checksum', () => {
    const checkout = workflow.jobs.static?.steps[0];
    expect(checkout?.with?.['fetch-depth']).toBe(0);
    expect(workflow.jobs.static?.steps.some((s) => s.run?.includes('scripts/ci/install-gitleaks.ts'))).toBe(true);
    expect(workflow.jobs.static?.steps.some((s) => s.run?.includes('secrets'))).toBe(true);
  });
});
