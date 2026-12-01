import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { CiJob } from '@facebreak/core';

import { fakeContext } from '../test-support/fake-context.ts';
import type { E2eDriver } from './e2e-device.ts';
import { createE2e16kbCheck, flowTags } from './e2e-device.ts';

const TAGGED = 'appId: com.thomasjbarrerasconsulting.faces.test\nname: smoke\ntags:\n  - 16kb\n---\n- launchApp\n';
const UNTAGGED = 'appId: com.thomasjbarrerasconsulting.faces.test\nname: other\n---\n- launchApp\n';

describe('e2e-android-16kb (009 contracts/native-16kb.md)', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-e2e16-'));
    mkdirSync(join(root, 'e2e', 'flows'), { recursive: true });
    writeFileSync(join(root, 'e2e', 'flows', 'smoke.yaml'), TAGGED);
    writeFileSync(join(root, 'e2e', 'flows', 'other.yaml'), UNTAGGED);
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const driver = (pageSize: number | undefined): E2eDriver => ({
    prepare: () => Promise.resolve(),
    startRecording: () => ({ stop: () => Promise.resolve() }),
    pageSize: () => Promise.resolve(pageSize),
  });

  function context(env: NodeJS.ProcessEnv = {}, job?: CiJob) {
    return fakeContext({ id: 'e2e-android-16kb', repoRoot: root, env, ...(job ? { job } : {}) });
  }

  it('runs only the flows tagged 16kb, with --include-tags 16kb, into artifacts/e2e/android-16kb/<flow>/', async () => {
    const ctx = context();
    const outcome = await createE2e16kbCheck(() => driver(16384))(ctx);
    expect(outcome.status).toBe('pass');
    const tests = ctx.commands.filter((c) => c.args[0] === 'test');
    expect(tests).toHaveLength(1);
    expect(tests[0]?.args).toEqual([
      'test',
      join(root, 'e2e', 'flows', 'smoke.yaml'),
      '--include-tags',
      '16kb',
      '--test-output-dir',
      join(root, 'artifacts', 'e2e', 'android-16kb', 'smoke', 'attempt-1'),
    ]);
  });

  it('locally, a 4 KB device is not-run with the page size in the reason', async () => {
    const outcome = await createE2e16kbCheck(() => driver(4096))(context());
    expect(outcome).toEqual({ status: 'not-run', reason: 'no 16 KB-page device (getconf PAGE_SIZE = 4096)' });
  });

  it('in CI with --job android-16kb, a wrong page size is a failure', async () => {
    const outcome = await createE2e16kbCheck(() => driver(4096))(context({ CI: 'true' }, 'android-16kb'));
    expect(outcome).toEqual({ status: 'fail', reason: 'no 16 KB-page device (getconf PAGE_SIZE = 4096)' });
  });

  it('an unreadable page size is never a pass', async () => {
    const outcome = await createE2e16kbCheck(() => driver(undefined))(context({ CI: 'true' }, 'android-16kb'));
    expect(outcome.status).toBe('fail');
    expect(outcome.reason).toBe('no 16 KB-page device (getconf PAGE_SIZE = unreadable)');
  });

  it('fails when no flow is tagged 16kb', async () => {
    writeFileSync(join(root, 'e2e', 'flows', 'smoke.yaml'), UNTAGGED);
    const outcome = await createE2e16kbCheck(() => driver(16384))(context());
    expect(outcome).toEqual({ status: 'fail', reason: 'no flows tagged 16kb' });
  });

  it('reads the tags of a flow', () => {
    expect(flowTags(join(root, 'e2e', 'flows', 'smoke.yaml'))).toEqual(['16kb']);
    expect(flowTags(join(root, 'e2e', 'flows', 'other.yaml'))).toEqual([]);
  });
});
