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
    expect(inputs.set?.options).toEqual(['x86_64', 'arm64']);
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

  it('uploads only golden/references/** and golden/models.lock.json', () => {
    const uploads = Object.values(workflow.jobs).flatMap((job) => job.steps.filter((s) => s.uses?.startsWith('actions/upload-artifact@')));
    expect(uploads.map((s) => s.with?.name)).toEqual(['references-x86_64', 'references-arm64']);
    for (const upload of uploads) {
      const paths = String(upload.with?.path).split('\n').map((p) => p.trim()).filter(Boolean);
      for (const path of paths) expect(['golden/references/**', 'golden/models.lock.json']).toContain(path);
    }
  });

  it('uses only the assets token as a secret, and pins every action by SHA', () => {
    expect(text.split('\n').filter((l) => l.includes('secrets.')).every((l) => l.includes('secrets.FACEBREAK_ASSETS_TOKEN'))).toBe(true);
    for (const line of text.split('\n').filter((l) => /^\s*-?\s*uses:/.test(l))) {
      expect(line).toMatch(/uses:\s+[\w.-]+\/[\w.-]+(?:\/[\w.-]+)*@[0-9a-f]{40}\s+#\s+v\d+\.\d+\.\d+\s*$/);
    }
  });
});
