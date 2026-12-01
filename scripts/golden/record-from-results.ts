// golden:record-ios (research A-50): turns the golden-results.json of this app's iOS CI run into
// the ios pipeline reference set (golden/references/ios/pipeline/). There is no native iOS app to
// record from, and ML Kit for iOS is a different detector from Android's, so these references
// guard the iOS pipeline against drift; parity with the native app is checked at model level.
//
//   gh run download <run id> -n verify-ios -D <dir>
//   npm run golden:record-ios -- --results <dir>/golden/ios/results.json --device "<simulator>"
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import type { GoldenResults, ModelsLock, ReferenceFile } from '@facebreak/core';
import { parseGoldenResults, parseModelsLock } from '@facebreak/core';

import type { RawRecorderOutput } from './record.ts';
import { writeRecording } from './record.ts';

export const RESULTS_RECORDER = 'scripts/golden/record-from-results.ts';

/** The pipeline results as recorder output, checked against the lock. */
export function rawFromResults(results: GoldenResults, lock: ModelsLock, device: string): RawRecorderOutput {
  if (results.platform !== 'ios') throw new Error(`expected iOS results, got ${results.platform}`);
  if (results.error !== null) throw new Error(`the golden run reported an error: ${results.error}`);
  const rows = results.results.filter((r) => r.level === 'pipeline');
  if (rows.length === 0) throw new Error('the results have no pipeline outputs');
  const models: Record<string, string> = {};
  const outputs = rows.map((r) => {
    const locked = lock.models.find((m) => m.name === r.model);
    if (!locked) throw new Error(`${r.model} is not in golden/models.lock.json`);
    if (r.modelSha256 !== locked.sha256) throw new Error(`${r.model}: the results used model ${r.modelSha256.slice(0, 12)}, the lock has ${locked.sha256.slice(0, 12)}`);
    models[r.model] = r.modelSha256;
    const scores = locked.labels.map((label): [string, number] => {
      const score = r.scores[label];
      if (r.faceFound && score === undefined) throw new Error(`${r.model} ${r.fixtureId}: no score for label ${label}`);
      return [label, score ?? 0];
    });
    const census = r.faceCount !== undefined && r.faceAreas !== undefined ? { faceCount: r.faceCount, faceAreas: [...r.faceAreas] } : {};
    return { fixtureId: r.fixtureId, model: r.model, level: r.level, inputSha256: r.inputSha256, faceFound: r.faceFound, ...census, scores };
  });
  return { recorder: RESULTS_RECORDER, runtimeVersion: results.runtime, device, recordedAt: results.finishedAt, models, outputs };
}

export function recordFromResults(repoRoot: string, resultsText: string, device: string): ReferenceFile[] {
  const lock = parseModelsLock(JSON.parse(readFileSync(resolve(repoRoot, 'golden', 'models.lock.json'), 'utf8')));
  return writeRecording(repoRoot, rawFromResults(parseGoldenResults(JSON.parse(resultsText)), lock, device), 'ios');
}

if (import.meta.main) {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const { values } = parseArgs({ options: { results: { type: 'string' }, device: { type: 'string' } }, strict: true });
  if (!values.results || !values.device) {
    console.error('Usage: npm run golden:record-ios -- --results <golden/ios/results.json> --device "<simulator name (iOS version)>"');
    process.exitCode = 2;
  } else {
    try {
      const written = recordFromResults(repoRoot, readFileSync(values.results, 'utf8'), values.device);
      console.log(`golden:record-ios: wrote ${written.length} files to golden/references/ios/pipeline/`);
    } catch (error) {
      console.error(`golden:record-ios failed: ${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = 1;
    }
  }
}
