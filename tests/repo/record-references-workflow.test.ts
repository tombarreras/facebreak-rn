// .github/workflows/record-references.yml against 009 contracts/ci-amendments.md "Recording workflow".
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { parse } from 'yaml';

interface Step {
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
}
interface Job {
  'runs-on': string;
  'timeout-minutes': number;
  if?: string;
  steps: Step[];
}
interface Workflow {
  on: Record<string, unknown>;
  permissions: Record<string, string>;
  jobs: Record<string, Job>;
}

const text = readFileSync(join(resolve(__dirname, '..', '..'), '.github', 'workflows', 'record-references.yml'), 'utf8');
const workflow = parse(text) as Workflow;

describe('.github/workflows/record-references.yml', () => {
  it('runs only when started by hand, never on a push or pull request', () => {
    expect(Object.keys(workflow.on)).toEqual(['workflow_dispatch']);
    const inputs = (workflow.on.workflow_dispatch as { inputs: Record<string, { options?: string[]; default?: string }> }).inputs;
    expect(inputs.set?.options).toEqual(['x86_64', 'arm64', 'display']);
    expect(inputs.native_ref?.default).toMatch(/^[0-9a-f]{40}$/);
    expect(workflow.permissions).toEqual({ contents: 'read' });
  });

  it('has an x86_64 and an arm64 job, each with a 60-minute limit on a 4 KB-page API 35 emulator', () => {
    expect(workflow.jobs['record-x86_64']?.['runs-on']).toBe('ubuntu-24.04');
    expect(workflow.jobs['record-arm64']?.['runs-on']).toBe('ubuntu-24.04-arm');
    for (const [name, arch] of [
      ['record-x86_64', 'x86_64'],
      ['record-arm64', 'arm64-v8a'],
    ] as const) {
      const job = workflow.jobs[name];
      expect(job?.['timeout-minutes']).toBe(60);
      const emulator = job?.steps.find((s) => s.uses?.startsWith('ReactiveCircus/android-emulator-runner@'));
      expect(emulator?.with).toMatchObject({ 'api-level': 35, arch, target: 'google_apis' });
      expect(String(emulator?.with?.script)).toContain('npm run golden:record -- --native native');
    }
  });

  it('checks out the native app read-only and never commits or pushes', () => {
    for (const job of Object.values(workflow.jobs)) {
      const native = job.steps.find((s) => s.with?.repository === 'tombarreras/facebreak');
      expect(native?.with).toMatchObject({ ref: '${{ inputs.native_ref }}', path: 'native', 'persist-credentials': false });
    }
    expect(text).not.toMatch(/git (commit|push)/);
  });

  it('gives the native copy a placeholder google-services.json, since the native repo does not track one', () => {
    // The Google Services Gradle plugin fails the build without the file; the recorder never uses Firebase.
    // (The display job's script writes it into its own temporary clone: scripts/golden/record-display.test.ts.)
    for (const job of [workflow.jobs['record-x86_64'], workflow.jobs['record-arm64']].filter((j): j is Job => j !== undefined)) {
      const recordIndex = job.steps.findIndex((s) => s.uses?.startsWith('ReactiveCircus/android-emulator-runner@'));
      const prepareIndex = job.steps.findIndex((s) => s.run?.includes('native/app/google-services.json'));
      expect(prepareIndex).toBeGreaterThan(-1);
      expect(prepareIndex).toBeLessThan(recordIndex);
      const run = String(job.steps[prepareIndex]?.run);
      expect(run).toContain('"package_name": "com.thomasjbarrerasconsulting.faces"');
      expect(run).not.toMatch(/AIza[0-9A-Za-z_-]{35}/);
    }
  });

  it('uploads only golden/references/** and golden/models.lock.json, and the display job only golden/display/*.json', () => {
    const uploads = Object.values(workflow.jobs).flatMap((job) => job.steps.filter((s) => s.uses?.startsWith('actions/upload-artifact@')));
    expect(uploads.map((s) => s.with?.name)).toEqual(['references-x86_64', 'references-arm64', 'references-display']);
    for (const upload of uploads) {
      const paths = String(upload.with?.path).split('\n').map((p) => p.trim()).filter(Boolean);
      const allowed = upload.with?.name === 'references-display' ? ['golden/display/*.json'] : ['golden/references/**', 'golden/models.lock.json'];
      for (const path of paths) expect(allowed).toContain(path);
    }
  });

  // 003 T059: display-text goldens on the JVM.
  it('records the display goldens on ubuntu-24.04 with JDK 17, no emulator, read-only native checkout and read-only permissions', () => {
    const job = workflow.jobs['record-display'];
    expect(job?.if).toBe("inputs.set == 'display'");
    expect(job?.['runs-on']).toBe('ubuntu-24.04');
    expect(job?.steps.some((s) => s.uses?.startsWith('ReactiveCircus/android-emulator-runner@'))).toBe(false);
    expect(job?.steps.some((s) => s.run?.includes('Enable KVM') || s.run?.includes('kvm'))).toBe(false);
    expect(job?.steps.find((s) => s.uses?.startsWith('actions/setup-java@'))?.with).toMatchObject({ 'java-version': '17' });
    expect(job?.steps.find((s) => s.with?.repository === 'tombarreras/facebreak')?.with).toMatchObject({ ref: '${{ inputs.native_ref }}', 'persist-credentials': false });
    expect(job?.steps.some((s) => s.run === 'npm run golden:record-display -- --native native')).toBe(true);
    // The assets token is used only by the existing assets step.
    const tokenSteps = job?.steps.filter((s) => JSON.stringify(s).includes('FACEBREAK_ASSETS_TOKEN')) ?? [];
    expect(tokenSteps.map((s) => s.run)).toEqual(['npm run assets:fetch']);
    expect(workflow.permissions).toEqual({ contents: 'read' });
  });

  it('uses only the assets token as a secret, and pins every action by SHA', () => {
    expect(text.split('\n').filter((l) => l.includes('secrets.')).every((l) => l.includes('secrets.FACEBREAK_ASSETS_TOKEN'))).toBe(true);
    for (const line of text.split('\n').filter((l) => /^\s*-?\s*uses:/.test(l))) {
      expect(line).toMatch(/uses:\s+[\w.-]+\/[\w.-]+(?:\/[\w.-]+)*@[0-9a-f]{40}\s+#\s+v\d+\.\d+\.\d+\s*$/);
    }
  });
});
