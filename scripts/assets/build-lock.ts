// `npm run assets:lock -- --commit <sha>`: writes golden/models.lock.json from the models in
// tombarreras/faces-ml-models at a commit (data-model.md ModelsLock, ModelFile). It downloads each
// model through the GitHub contents API (same token rules as assets:fetch) and records its
// SHA-256, size and embedded labels. Used when the models change; the result is reviewed and
// committed.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import type { ModelsLock } from '@facebreak/core';
import { CROP_MODES, extractLabels, isPremium, MODEL_NAMES, parseModelsLock, toCanonicalJson } from '@facebreak/core';

import type { HttpGet } from './fetch.ts';
import { ACCESS_HELP, defaultGhToken, defaultHttpGet, FetchError, resolveToken } from './fetch.ts';

export const MODELS_REPO = 'tombarreras/faces-ml-models';

export interface BuildLockOptions {
  readonly commit: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly httpGet?: HttpGet;
  readonly ghToken?: () => string | undefined;
}

export async function buildLock(options: BuildLockOptions): Promise<ModelsLock> {
  const token = resolveToken(options.env ?? process.env, options.ghToken ?? defaultGhToken);
  if (!token) throw new FetchError(`assets:lock: no access token. ${ACCESS_HELP}`);
  const httpGet = options.httpGet ?? defaultHttpGet;
  const models = [];
  for (const name of MODEL_NAMES) {
    const fileName = `${name}.tflite`;
    const response = await httpGet(`https://api.github.com/repos/${MODELS_REPO}/contents/${fileName}?ref=${options.commit}`, {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github.raw',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'facebreak-rn-assets-lock',
    });
    if (response.status !== 200) throw new FetchError(`assets:lock: ${fileName} returned HTTP ${response.status}. ${ACCESS_HELP}`);
    models.push({
      name,
      fileName,
      sha256: createHash('sha256').update(response.body).digest('hex'),
      sizeBytes: response.body.length,
      cropMode: CROP_MODES[name],
      premium: isPremium(name),
      labels: extractLabels(response.body),
    });
  }
  return parseModelsLock({ version: 1, source: { repo: MODELS_REPO, commit: options.commit }, models });
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const { values } = parseArgs({ options: { commit: { type: 'string' } }, strict: true });
  if (!values.commit || !/^[0-9a-f]{40}$/.test(values.commit)) {
    console.error('Usage: npm run assets:lock -- --commit <40-hex commit of tombarreras/faces-ml-models>');
    process.exitCode = 2;
  } else {
    buildLock({ commit: values.commit }).then(
      (lock) => {
        mkdirSync(join(repoRoot, 'golden'), { recursive: true });
        writeFileSync(join(repoRoot, 'golden', 'models.lock.json'), toCanonicalJson('lock', lock));
        console.log(`assets:lock: wrote golden/models.lock.json for ${lock.models.length} models at ${values.commit}`);
      },
      (error: unknown) => {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
      },
    );
  }
}
