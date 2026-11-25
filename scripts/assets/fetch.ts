// `npm run assets:fetch` (research §6; FR-012, FR-013): downloads the models and the private
// fixture images from tombarreras/faces-ml-models at the commit pinned in golden/models.lock.json,
// and checks every file against the committed SHA-256. Files land in the gitignored
// assets/models/ and fixtures/private/.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { FixtureManifest, ModelsLock } from '@facebreak/core';
import { parseFixtureManifest, parseModelsLock } from '@facebreak/core';

export const ACCESS_HELP =
  'Read access to the private repository tombarreras/faces-ml-models is needed. Locally, run `gh auth login` ' +
  'with an account that can read it; in CI, set the FACEBREAK_ASSETS_TOKEN secret (fine-grained, read-only, ' +
  'contents of that repository only). Pull requests from forks get no secrets, so their golden checks fail.';

export class FetchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FetchError';
  }
}

export type HttpGet = (url: string, headers: Record<string, string>) => Promise<{ status: number; body: Uint8Array }>;

export interface FetchOptions {
  readonly repoRoot: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly httpGet?: HttpGet;
  /** Returns the output of `gh auth token`, or undefined when gh is missing or logged out. */
  readonly ghToken?: () => string | undefined;
  readonly log?: (line: string) => void;
}

export interface AssetFile {
  /** Path inside the private repository. */
  readonly remotePath: string;
  /** Absolute local path. */
  readonly localPath: string;
  readonly sha256: string;
}

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

export const defaultHttpGet: HttpGet = async (url, headers) => {
  const response = await fetch(url, { headers });
  return { status: response.status, body: new Uint8Array(await response.arrayBuffer()) };
};

export function defaultGhToken(): string | undefined {
  const result = spawnSync('gh', ['auth', 'token'], { encoding: 'utf8', timeout: 15_000 });
  const token = result.status === 0 ? result.stdout.trim() : '';
  return token === '' ? undefined : token;
}

/** FACEBREAK_ASSETS_TOKEN, or else `gh auth token`. */
export function resolveToken(env: NodeJS.ProcessEnv, ghToken: () => string | undefined): string | undefined {
  const fromEnv = env.FACEBREAK_ASSETS_TOKEN?.trim();
  return fromEnv ? fromEnv : ghToken();
}

/** The files to download: every model in the lock and every fixture in the manifest. */
export function assetFiles(repoRoot: string, lock: ModelsLock, manifest: FixtureManifest): AssetFile[] {
  const models = lock.models.map((m) => ({
    remotePath: m.fileName,
    localPath: join(repoRoot, 'assets', 'models', m.fileName),
    sha256: m.sha256,
  }));
  const fixtures = manifest.fixtures.map((f) => ({
    remotePath: `${manifest.privateSource.path}/${f.file}`,
    localPath: join(repoRoot, 'fixtures', 'private', ...f.file.split('/')),
    sha256: f.sha256,
  }));
  return [...models, ...fixtures];
}

export function readGoldenInputs(repoRoot: string): { lock: ModelsLock; manifest: FixtureManifest } {
  const read = (file: string) => JSON.parse(readFileSync(join(repoRoot, 'golden', file), 'utf8')) as unknown;
  return { lock: parseModelsLock(read('models.lock.json')), manifest: parseFixtureManifest(read('fixtures.manifest.json')) };
}

/** Downloads every asset that is missing or out of date. Throws FetchError with the fix on failure. */
export async function fetchAssets(options: FetchOptions): Promise<{ downloaded: number; upToDate: number }> {
  const env = options.env ?? process.env;
  const log = options.log ?? ((line: string) => console.log(line));
  const httpGet = options.httpGet ?? defaultHttpGet;
  const { lock, manifest } = readGoldenInputs(options.repoRoot);
  const files = assetFiles(options.repoRoot, lock, manifest);
  const stale = files.filter((f) => !existsSync(f.localPath) || sha256(readFileSync(f.localPath)) !== f.sha256);
  if (stale.length === 0) return { downloaded: 0, upToDate: files.length };

  const token = resolveToken(env, options.ghToken ?? defaultGhToken);
  if (!token) throw new FetchError(`assets:fetch: no access token (FACEBREAK_ASSETS_TOKEN is not set and \`gh auth token\` gave none). ${ACCESS_HELP}`);

  const { repo, commit } = lock.source;
  for (const file of stale) {
    const url = `https://api.github.com/repos/${repo}/contents/${file.remotePath.split('/').map(encodeURIComponent).join('/')}?ref=${commit}`;
    const response = await httpGet(url, {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github.raw',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'facebreak-rn-assets-fetch',
    });
    if (response.status === 401 || response.status === 403 || response.status === 404) {
      throw new FetchError(`assets:fetch: ${file.remotePath} at ${commit.slice(0, 12)} returned HTTP ${response.status}. ${ACCESS_HELP}`);
    }
    if (response.status !== 200) throw new FetchError(`assets:fetch: ${file.remotePath} returned HTTP ${response.status}`);
    const actual = sha256(response.body);
    if (actual !== file.sha256) {
      throw new FetchError(
        `assets:fetch: checksum mismatch for ${file.remotePath}: got ${actual.slice(0, 12)}, expected ${file.sha256.slice(0, 12)}. ` +
          'The pinned commit or the committed checksum is wrong; nothing was written for this file.',
      );
    }
    mkdirSync(dirname(file.localPath), { recursive: true });
    const partial = `${file.localPath}.part`;
    try {
      writeFileSync(partial, response.body);
      renameSync(partial, file.localPath);
    } finally {
      rmSync(partial, { force: true });
    }
    log(`assets:fetch: ${file.remotePath}`);
  }
  return { downloaded: stale.length, upToDate: files.length - stale.length };
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  fetchAssets({ repoRoot }).then(
    ({ downloaded, upToDate }) => console.log(`assets:fetch: ${downloaded} downloaded, ${upToDate} already up to date`),
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    },
  );
}
