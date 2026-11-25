import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { fakeRepoFiles, writeGoldenInputs } from '../test-support/golden-files.ts';
import type { HttpGet } from './fetch.ts';
import { ACCESS_HELP, fetchAssets, FetchError, resolveToken } from './fetch.ts';

describe('scripts/assets/fetch.ts', () => {
  let root: string;
  let repo: Map<string, Buffer>;
  let requests: { url: string; headers: Record<string, string> }[];

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-fetch-'));
    repo = fakeRepoFiles();
    writeGoldenInputs(root, repo);
    requests = [];
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  // A fake GitHub contents API serving the fake private repository.
  const api: HttpGet = (url, headers) => {
    requests.push({ url, headers });
    const path = decodeURIComponent(new URL(url).pathname.replace('/repos/tombarreras/faces-ml-models/contents/', ''));
    const body = repo.get(path);
    return Promise.resolve(body ? { status: 200, body: new Uint8Array(body) } : { status: 404, body: new Uint8Array() });
  };

  const run = (overrides: Partial<Parameters<typeof fetchAssets>[0]> = {}) =>
    fetchAssets({ repoRoot: root, env: { FACEBREAK_ASSETS_TOKEN: 'secret-token' }, httpGet: api, ghToken: () => undefined, log: () => undefined, ...overrides });

  it('takes the token from FACEBREAK_ASSETS_TOKEN, or else from gh auth token', () => {
    expect(resolveToken({ FACEBREAK_ASSETS_TOKEN: 'env' }, () => 'gh')).toBe('env');
    expect(resolveToken({}, () => 'gh')).toBe('gh');
    expect(resolveToken({ FACEBREAK_ASSETS_TOKEN: '  ' }, () => undefined)).toBeUndefined();
  });

  it('downloads every model and fixture at the pinned commit into assets/models/ and fixtures/private/', async () => {
    const result = await run();
    expect(result).toEqual({ downloaded: 84, upToDate: 0 });
    expect(requests.every((r) => r.url.endsWith(`?ref=${'c'.repeat(40)}`))).toBe(true);
    expect(requests[0]?.headers.Authorization).toBe('Bearer secret-token');
    expect(readFileSync(join(root, 'assets', 'models', 'JawModel5.tflite'), 'utf8')).toBe('model JawModel5');
    expect(readFileSync(join(root, 'fixtures', 'private', 'jaw', 'model-03.png'), 'utf8')).toBe('fixture JawModel5 3');
  });

  it('skips files that are already present with the right checksum', async () => {
    await run();
    requests = [];
    expect(await run()).toEqual({ downloaded: 0, upToDate: 84 });
    expect(requests).toEqual([]);
  });

  it('uses gh auth token when the variable is not set', async () => {
    await run({ env: {}, ghToken: () => 'from-gh' });
    expect(requests[0]?.headers.Authorization).toBe('Bearer from-gh');
  });

  it('fails with the access help when there is no token', async () => {
    await expect(run({ env: {} })).rejects.toThrow(FetchError);
    await expect(run({ env: {} })).rejects.toThrow(ACCESS_HELP);
  });

  it('fails with the access help on a 404', async () => {
    repo.delete('JawModel5.tflite');
    await expect(run()).rejects.toThrow(/JawModel5.tflite at cccccccccccc returned HTTP 404/);
    await expect(run()).rejects.toThrow(ACCESS_HELP);
  });

  it('fails on a checksum mismatch and leaves no partial file behind', async () => {
    repo.set('AgeModel5.tflite', Buffer.from('tampered'));
    await expect(run()).rejects.toThrow(/checksum mismatch for AgeModel5.tflite/);
    const modelsDir = join(root, 'assets', 'models');
    expect(existsSync(join(modelsDir, 'AgeModel5.tflite'))).toBe(false);
    expect(existsSync(modelsDir) ? readdirSync(modelsDir).filter((f) => f.endsWith('.part')) : []).toEqual([]);
  });
});
