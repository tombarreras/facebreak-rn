// .github/workflows/ci.yml against contracts/ci-gate.md (parsed with `yaml`, research A-28).
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { checksForJob } from '@facebreak/core';
import { parse } from 'yaml';

interface Step {
  name?: string;
  id?: string;
  'timeout-minutes'?: number;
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
      // 009 FR-042: a manual run can build iOS without its caches, for the cold-vs-warm comparison.
      // 010 R-3: a manual run can plant 16 KB defects in copies of the APK (009 SC-001).
      workflow_dispatch: {
        inputs: {
          ios_cache: { description: expect.any(String) as unknown, type: 'choice', options: ['use', 'skip'], default: 'use' },
          plants_16kb: { description: expect.any(String) as unknown, type: 'boolean', default: false },
        },
      },
    });
    expect(workflow.concurrency).toEqual({ group: 'ci-${{ github.ref }}', 'cancel-in-progress': true });
  });

  it.each([
    ['changes', 'ubuntu-24.04', 5],
    ['static', 'ubuntu-24.04', 15],
    ['android-build', 'ubuntu-24.04', 30],
    ['android', 'ubuntu-24.04', 30],
    ['android-16kb', 'ubuntu-24.04', 30],
    ['ios', 'macos-26', 45],
    ['gate', 'ubuntu-24.04', 2],
  ])('has job %s on %s with a %d-minute timeout', (name, runner, timeout) => {
    expect(workflow.jobs[name]?.['runs-on']).toBe(runner);
    expect(workflow.jobs[name]?.['timeout-minutes']).toBe(timeout);
  });

  it('has exactly the seven jobs', () => {
    expect(Object.keys(workflow.jobs).sort()).toEqual(['android', 'android-16kb', 'android-build', 'changes', 'gate', 'ios', 'static']);
  });

  // 009 FR-039: pushes to main also run ios, in warm mode (it only saves the caches).
  it('runs ios only on manual runs, ready pull requests and pushes to main that change more than documentation (exact expression)', () => {
    expect(workflow.jobs.ios?.needs).toBe('changes');
    expect(workflow.jobs.ios?.if).toBe(
      "needs.changes.outputs.docs_only != 'true' && (github.event_name == 'workflow_dispatch' || (github.event_name == 'pull_request' && !github.event.pull_request.draft) || (github.event_name == 'push' && github.ref == 'refs/heads/main'))",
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
    expect(workflow.jobs.gate?.needs).toEqual(['changes', 'static', 'android-build', 'android', 'android-16kb', 'ios']);
    expect(workflow.jobs.gate?.if).toBe('always()');
    expect(workflow.jobs.gate?.steps.some((s) => s.run?.includes('scripts/ci/gate.ts'))).toBe(true);
  });

  it('has the iOS job tell the gate whether a failure was the runner\'s (001 FR-020, amended 2026-12-17)', () => {
    const ios = workflow.jobs.ios as unknown as Job & { outputs?: Record<string, string> };
    expect(ios.outputs).toEqual({ failure_kind: '${{ steps.failure-kind.outputs.kind }}' });
    const names = ios.steps.map((s) => s.name);
    const classify = ios.steps.find((s) => s.id === 'failure-kind');
    expect(classify?.run).toBe('node scripts/ci/ios-failure-kind.ts');
    expect(classify?.if).toBe("always() && steps.mode.outputs.mode == 'full'");
    expect(names.indexOf(classify?.name)).toBeGreaterThan(names.indexOf('Verify (iOS device checks)'));
  });

  it('uploads verify artifacts with if: always() and retention-days: 14 in every verify job (FR-022)', () => {
    const uploads = Object.entries(workflow.jobs).flatMap(([name, job]) =>
      job.steps.filter((s) => s.uses?.startsWith('actions/upload-artifact@')).map((s) => [name, s] as const),
    );
    expect(uploads.map(([name, s]) => [name, s.with?.name])).toEqual([
      ['static', 'verify-static'],
      ['android-build', 'verify-android-build'],
      ['android-build', 'android-apk'],
      ['android', "verify-android${{ matrix.shard != 1 && format('-{0}', matrix.shard) || '' }}"],
      ['android-16kb', 'verify-android-16kb'],
      ['ios', 'verify-ios'],
    ]);
    for (const [, step] of uploads.filter(([, s]) => String(s.with?.name).startsWith('verify-'))) {
      expect(step.if).toBe('always()');
      expect(step.with?.['retention-days']).toBe(14);
    }
  });

  it('runs the android job as three shards, each verify step told its shard (005 A-40, 008 A-54)', () => {
    const android = workflow.jobs.android as Job & { strategy?: { 'fail-fast'?: boolean; matrix?: { shard?: number[] } } };
    expect(android.strategy).toEqual({ 'fail-fast': false, matrix: { shard: [1, 2, 3] } });
    const verify = android.steps.find((s) => s.name === 'Verify (Android device checks)');
    expect(verify?.env).toEqual({ FACEBREAK_E2E_SHARD: '${{ matrix.shard }}/3' });
  });

  it('pins every third-party action to a 40-hex commit SHA with a version comment', () => {
    const lines = text.split('\n').filter((l) => /^\s*-?\s*uses:/.test(l));
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      // owner/repo or owner/repo/subdir (e.g. actions/cache/restore), always at a full commit SHA
      expect(line).toMatch(/uses:\s+[\w.-]+\/[\w.-]+(?:\/[\w.-]+)*@[0-9a-f]{40}\s+#\s+v\d+\.\d+\.\d+\s*$/);
    }
  });

  it('passes FACEBREAK_ASSETS_TOKEN only to android-build, android and android-16kb (APK decryption) and ios', () => {
    const using = Object.entries(workflow.jobs)
      .filter(([, job]) => JSON.stringify(job).includes('FACEBREAK_ASSETS_TOKEN'))
      .map(([name]) => name);
    expect(using).toEqual(['android-build', 'android', 'android-16kb', 'ios']);
    expect(text.split('\n').filter((l) => l.includes('secrets.')).every((l) => l.includes('secrets.FACEBREAK_ASSETS_TOKEN'))).toBe(true);
  });

  it('writes a step summary in every verify job and runs the android checks in an API 35 x86_64 google_apis emulator', () => {
    for (const name of ['static', 'android-build', 'android', 'android-16kb', 'ios']) {
      expect(workflow.jobs[name]?.steps.some((s) => s.run?.includes('scripts/ci/step-summary.ts') && s.if === 'always()')).toBe(true);
    }
    const emulator = workflow.jobs.android?.steps.find((s) => s.uses?.startsWith('ReactiveCircus/android-emulator-runner@'));
    expect(emulator?.with).toMatchObject({ 'api-level': 35, arch: 'x86_64', target: 'google_apis' });
    // 009 FR-031: the job's checks come from CHECKS (ciJob), selected with --job android.
    expect(String(emulator?.with?.script)).toContain('npm run verify -- --job android');
    expect(checksForJob('android').map((c) => c.id)).toEqual(expect.arrayContaining(['golden-android', 'e2e-android']));
  });

  it('builds the APK (x86_64 only, through ccache) in android-build and hands it to the android job', () => {
    const build = workflow.jobs['android-build']?.steps.find((s) => s.run?.includes('npm run verify -- --job android-build'));
    expect(checksForJob('android-build').map((c) => c.id)).toEqual(expect.arrayContaining(['golden-preflight', 'build-android']));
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

  it.each(['android-build', 'android', 'android-16kb'])('frees runner disk space in %s before installing anything', (name) => {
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
    expect(workflow.jobs.static?.steps.some((s) => s.run?.includes('npm run verify -- --job static'))).toBe(true);
    expect(checksForJob('static').map((c) => c.id)).toContain('secrets');
  });

  // 009 FR-031, contracts/verify-cli-amendments.md: a CI job selects its checks with --job, so a new
  // check runs in its job without editing this file. The iOS warm step (US7) builds only.
  it('runs every verify step with --job, never a hand-written --only list', () => {
    const verifySteps = Object.entries(workflow.jobs).flatMap(([name, job]) =>
      job.steps.flatMap((s) => [s.run, typeof s.with?.script === 'string' ? s.with.script : undefined].filter((t): t is string => typeof t === 'string' && t.includes('npm run verify')).map((t) => [name, t] as const)),
    );
    expect(verifySteps.length).toBeGreaterThanOrEqual(4);
    for (const [name, script] of verifySteps) {
      for (const line of script.split('\n').filter((l) => l.includes('npm run verify'))) {
        if (name === 'ios' && line.includes('--only build-ios --platform ios')) continue;
        expect(line).toMatch(new RegExp(`npm run verify -- --job ${name}(\\s|$)`));
        expect(line).not.toContain('--only');
      }
    }
  });
});

// 009 FR-004 - FR-006, contracts/ci-amendments.md "Jobs".
describe('16 KB planted failures (010 R-3, contracts/ci-validation.md)', () => {
  const steps = workflow.jobs['android-build']?.steps ?? [];
  const plantIndex = steps.findIndex((s) => s.run?.includes('scripts/verify/native-16kb-plants.ts'));
  const plant = steps[plantIndex];

  it('runs the plant script in android-build only on a manual run with plants_16kb, after verify --job android-build', () => {
    expect(plant?.if).toBe("github.event_name == 'workflow_dispatch' && inputs.plants_16kb");
    const verifyIndex = steps.findIndex((s) => s.run?.includes('npm run verify -- --job android-build'));
    expect(verifyIndex).toBeGreaterThanOrEqual(0);
    expect(plantIndex).toBeGreaterThan(verifyIndex);
    // plants.md goes into the verify-android-build artifact, so the plants run before its upload.
    const uploadIndex = steps.findIndex((s) => (s.with as { name?: string } | undefined)?.name === 'verify-android-build');
    expect(plantIndex).toBeLessThan(uploadIndex);
  });

  it('never runs the plants on pull request or push runs, and needs no secret', () => {
    expect(steps.filter((s) => s.run?.includes('native-16kb-plants'))).toHaveLength(1);
    expect(plant?.env).toBeUndefined();
  });
});

describe('android-16kb job', () => {
  const job = workflow.jobs['android-16kb'];
  const steps = job?.steps ?? [];

  it('needs android-build, has a 30-minute limit and is needed by gate', () => {
    expect(job?.needs).toBe('android-build');
    expect(job?.['timeout-minutes']).toBe(30);
    expect(workflow.jobs.gate?.needs).toContain('android-16kb');
  });

  it('runs --job android-16kb on an API 35 google_apis_ps16k x86_64 emulator', () => {
    const emulator = steps.find((s) => s.uses?.startsWith('ReactiveCircus/android-emulator-runner@'));
    expect(emulator?.with).toMatchObject({ 'api-level': 35, target: 'google_apis_ps16k', arch: 'x86_64' });
    expect(String(emulator?.with?.script)).toContain('getconf PAGE_SIZE');
    expect(String(emulator?.with?.script)).toContain('npm run verify -- --job android-16kb');
  });

  it('gives the 16 KB emulator 4 GB of RAM on both start paths (010 A-42: low-memory kills dropped adb)', () => {
    const emulator = steps.find((s) => s.uses?.startsWith('ReactiveCircus/android-emulator-runner@'));
    expect(emulator?.with?.['ram-size']).toBe('4096M');
    const fallback = steps.find((s) => s.run?.includes('"$ANDROID_HOME/emulator/emulator" -avd ps16k'));
    expect(fallback?.run).toContain('-memory 4096');
  });

  it('installs the encrypted test APK like the android job', () => {
    const download = steps.findIndex((s) => s.uses?.startsWith('actions/download-artifact@'));
    const decrypt = steps.findIndex((s) => s.run?.includes('openssl enc -d -aes-256-cbc'));
    const emulator = steps.findIndex((s) => s.uses?.startsWith('ReactiveCircus/android-emulator-runner@'));
    expect(steps[download]?.with).toEqual({ name: 'android-apk', path: '${{ runner.temp }}/android-apk' });
    expect(download).toBeLessThan(decrypt);
    expect(decrypt).toBeLessThan(emulator);
  });

  it('falls back to sdkmanager, and reports not-run (never pass) when no emulator starts', () => {
    const fallback = steps.find((s) => s.run?.includes('sdkmanager'));
    expect(fallback?.run).toContain('google_apis_ps16k');
    expect(fallback?.run).toContain('npm run verify -- --job android-16kb');
    const decide = steps.find((s) => s.run?.includes('scripts/ci/device-lane-outcome.ts'));
    expect(decide?.if).toBe('always()');
  });

  // Review finding: a verify run that started and then died must not look like "no emulator".
  it('writes the emulator-started sentinel after getconf and before verify in both verify steps', () => {
    const sentinel = 'artifacts/ci/android-16kb-emulator-started';
    const primary = String(steps.find((s) => s.id === 'verify16')?.with?.script);
    const fallback = String(steps.find((s) => s.id === 'verify16-fallback')?.run);
    for (const script of [primary, fallback]) {
      const getconf = script.indexOf('getconf PAGE_SIZE');
      const mark = script.indexOf(sentinel);
      const verify = script.indexOf('npm run verify -- --job android-16kb');
      expect(getconf).toBeGreaterThanOrEqual(0);
      expect(mark).toBeGreaterThan(getconf);
      expect(verify).toBeGreaterThan(mark);
    }
    expect(steps.find((s) => s.id === 'verify16-fallback')?.if).toContain(`hashFiles('${sentinel}') == ''`);
  });

  // Review finding: a hung emulator must still leave time for the decision step inside the job limit.
  it('bounds every emulator wait so both verify steps fit in the job limit with setup time to spare', () => {
    const primary = steps.find((s) => s.id === 'verify16');
    const fallback = steps.find((s) => s.id === 'verify16-fallback');
    const SETUP_ALLOWANCE = 8;
    expect(primary?.['timeout-minutes']).toBeGreaterThan(0);
    expect(fallback?.['timeout-minutes']).toBeGreaterThan(0);
    expect((primary?.['timeout-minutes'] ?? 99) + (fallback?.['timeout-minutes'] ?? 99) + SETUP_ALLOWANCE).toBeLessThanOrEqual(job?.['timeout-minutes'] ?? 0);
    expect(primary?.with?.['emulator-boot-timeout']).toBeLessThanOrEqual(300);
    const waits = String(fallback?.run).split(/\r?\n/).filter((l) => l.includes('wait-for-device'));
    expect(waits).toEqual(['timeout 120 "$adb" wait-for-device']);
    expect(String(fallback?.run)).toContain('timeout 240 bash -c "until');
  });

  it('uploads verify-android-16kb with the e2e recordings', () => {
    const upload = steps.find((s) => s.with?.name === 'verify-android-16kb');
    expect(String(upload?.with?.path)).toContain('artifacts/e2e/android-16kb/');
  });
});

// 009 FR-032 - FR-035, contracts/ci-amendments.md "Cache rules", data-model.md "Build cache".
describe('Android caches: saved only on main, pruned', () => {
  const allSteps = Object.entries(workflow.jobs).flatMap(([name, job]) => job.steps.map((s) => [name, s] as const));
  const build = workflow.jobs['android-build']?.steps ?? [];
  const LOCK_HASH = "${{ hashFiles('package-lock.json', 'app.config.ts') }}";

  it('never saves a cache outside main, and always saves on main when there was no exact hit', () => {
    const saves = allSteps.filter(([, s]) => s.uses?.startsWith('actions/cache/save@'));
    expect(saves.length).toBeGreaterThanOrEqual(2);
    for (const [, step] of saves) {
      const condition = String(step.if);
      expect(condition).toMatch(/^always\(\) && /);
      expect(condition).toContain("github.ref == 'refs/heads/main'");
      expect(condition).toMatch(/cache-hit != 'true'|cache-matched-key == ''|lookup|steps\.[\w-]+\.outputs\.miss == 'true'/);
    }
  });

  it('keys Gradle and ccache by dependency set, with prefix fallback on restore', () => {
    const gradle = build.find((s) => s.uses?.startsWith('actions/cache/restore@') && String(s.with?.path).includes('.gradle'));
    expect(gradle?.with?.key).toBe(`gradle-\${{ runner.os }}-${LOCK_HASH}`);
    expect(gradle?.with?.['restore-keys']).toBe('gradle-${{ runner.os }}-');
    const ccache = build.find((s) => s.uses?.startsWith('actions/cache/restore@') && String(s.with?.path).includes('ccache'));
    expect(ccache?.with?.key).toBe(`ccache-\${{ runner.os }}-${LOCK_HASH}`);
    expect(ccache?.with?.['restore-keys']).toBe('ccache-${{ runner.os }}-');
    for (const save of build.filter((s) => s.uses?.startsWith('actions/cache/save@'))) {
      expect(String(save.with?.key)).toMatch(/^(gradle|ccache)-\$\{\{ runner\.os \}\}-\$\{\{ hashFiles\('package-lock\.json', 'app\.config\.ts'\) \}\}$/);
    }
    expect(text).not.toContain('github.run_id }}');
  });

  it('prunes on main only, after the saves, with the job token and actions: write', () => {
    const prune = build.findIndex((s) => s.run?.includes('scripts/ci/prune-caches.ts'));
    const lastSave = build.map((s, i) => (s.uses?.startsWith('actions/cache/save@') ? i : -1)).reduce((a, b) => Math.max(a, b), -1);
    expect(prune).toBeGreaterThan(lastSave);
    expect(build[prune]?.if).toBe("always() && github.ref == 'refs/heads/main'");
    expect(build[prune]?.env).toEqual({ GH_TOKEN: '${{ github.token }}' });
    expect(build[prune]?.run).toContain('--keep');
    expect(build[prune]?.run).toContain('--prefixes');
    expect((workflow.jobs['android-build'] as unknown as { permissions?: Record<string, string> }).permissions).toEqual({ contents: 'read', actions: 'write' });
  });
});

// 009 FR-036 - FR-042, contracts/ci-amendments.md "iOS job", data-model.md "Build cache".
describe('iOS caches', () => {
  const ios = workflow.jobs.ios;
  const steps = ios?.steps ?? [];
  const LOCK_HASH = "${{ hashFiles('package-lock.json', 'app.config.ts') }}";

  it('restores no ios/Pods and has no combined actions/cache step', () => {
    for (const [, job] of Object.entries(workflow.jobs)) {
      for (const step of job.steps) {
        expect(JSON.stringify(step.with?.path ?? '')).not.toMatch(/ios\/Pods/);
        expect(step.uses ?? '').not.toMatch(/^actions\/cache@/);
      }
    }
  });

  it('keys the iOS ccache by Xcode version, arch and dependency set, exact match only', () => {
    const restore = steps.find((s) => s.uses?.startsWith('actions/cache/restore@') && String(s.with?.key).startsWith('ios-ccache-'));
    expect(restore?.with?.key).toBe(`ios-ccache-\${{ env.XCODE_VERSION }}-\${{ env.IOS_SIM_ARCH }}-${LOCK_HASH}`);
    expect(restore?.with?.['restore-keys']).toBeUndefined();
    expect(restore?.with?.path).toBe('${{ runner.temp }}/ccache');
    const pods = steps.find((s) => s.uses?.startsWith('actions/cache/restore@') && String(s.with?.key).startsWith('ios-pods-'));
    expect(pods?.with?.key).toBe(`ios-pods-\${{ env.XCODE_VERSION }}-${LOCK_HASH}`);
    expect(pods?.with?.path).toBe('~/Library/Caches/CocoaPods');
    expect(pods?.with?.['restore-keys']).toBeUndefined();
    expect(steps.find((s) => s.run?.includes('XCODE_VERSION='))?.run).toContain('xcodebuild -version');
  });

  it('saves iOS caches only on a push to main (warm mode)', () => {
    const saves = steps.filter((s) => s.uses?.startsWith('actions/cache/save@'));
    expect(saves).toHaveLength(2);
    for (const save of saves) {
      expect(save.if).toContain("github.ref == 'refs/heads/main'");
      expect(save.if).toContain("github.event_name == 'push'");
    }
  });

  it('can skip the caches on a manual run, and a failed restore never fails the job', () => {
    for (const restore of steps.filter((s) => s.uses?.startsWith('actions/cache/restore@'))) {
      expect(restore.if).toBe("inputs.ios_cache != 'skip'");
      expect((restore as Step & { 'continue-on-error'?: boolean })['continue-on-error']).toBe(true);
    }
  });

  it('compiles through ccache in $RUNNER_TEMP, with FACEBREAK_IOS_CCACHE=1', () => {
    const env = (ios as unknown as { env?: Record<string, string> }).env ?? {};
    expect(env.FACEBREAK_IOS_CCACHE).toBe('1');
    expect(env.CCACHE_COMPILERCHECK).toBe('content');
    expect(steps.find((s) => s.run?.includes('CCACHE_DIR='))?.run).toContain('CCACHE_DIR=$RUNNER_TEMP/ccache');
    expect(steps.some((s) => s.run?.includes('brew install ccache'))).toBe(true);
  });

  it('puts the cache settings in ccache\'s system config, which Xcode\'s compiler processes read without the job env (010 A-21)', () => {
    const install = steps.find((s) => s.run?.includes('brew install ccache'))?.run ?? '';
    expect(install).toContain('$(brew --prefix)/etc/ccache.conf');
    expect(install).toContain('cache_dir = %s');
    expect(install).toContain('"$CCACHE_DIR"');
    expect(install).toContain('compiler_check = content');
    expect(install).toContain('CCACHE_BINARY=');
  });

  it('logs ccache statistics around the full verify run, and the warm step only builds', () => {
    const full = steps.find((s) => s.run?.includes('npm run verify -- --job ios'));
    expect(full?.run).toContain('ccache --zero-stats');
    expect(full?.run).toContain('ccache --show-stats --verbose');
    const warm = steps.find((s) => s.run?.includes('--only build-ios --platform ios'));
    expect(warm?.if).toContain("steps.mode.outputs.mode == 'warm'");
    const summary = steps.find((s) => s.run?.includes('scripts/ci/step-summary.ts'));
    expect(summary?.env?.CCACHE_STATS_FILE).toBe('${{ runner.temp }}/ccache-stats.txt');
  });
});

describe('iOS artifact on a timeout (010 A-41)', () => {
  const steps = workflow.jobs.ios?.steps ?? [];
  it('stops simulator screen recordings with if: always() before uploading verify-ios', () => {
    const stop = steps.findIndex((s) => s.run?.includes('simctl io') && s.if === 'always()');
    const upload = steps.findIndex((s) => s.with?.name === 'verify-ios');
    expect(stop).toBeGreaterThan(-1);
    expect(stop).toBeLessThan(upload);
  });
});

// 005 contracts/test-launch.md § Verify additions (tasks T075): the device lanes run golden-share-*
// through `verify --job`, and upload its results (artifacts/golden/<platform>/share/) for recording.
describe('005 golden-share in the device lanes', () => {
  it.each([
    ['android', 'golden-share-android', 'verify-android'],
    ['ios', 'golden-share-ios', 'verify-ios'],
  ] as const)('the %s job runs %s and uploads artifacts/golden/<platform>/', (job, check, artifact) => {
    expect(checksForJob(job).map((c) => c.id)).toContain(check);
    const steps = workflow.jobs[job]?.steps ?? [];
    const scripts = steps.map((s) => `${s.run ?? ''}${typeof s.with?.script === 'string' ? s.with.script : ''}`).join('\n');
    expect(scripts).toContain(`npm run verify -- --job ${job}`);
    const upload = steps.find((s) => s.name === `Upload ${artifact}`);
    expect(upload?.if).toBe('always()');
    expect(String(upload?.with?.path)).toContain(`artifacts/golden/${job}/`);
  });
});
