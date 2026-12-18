// `npm run golden:display-cases [-- --check]` (003 contracts/display-goldens.md): writes
// golden/display/cases.json from the committed 001 references and models.lock.json with the core
// generator. `--check` fails when the committed file differs from a fresh generation.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { DISPLAY_REFERENCES, displayGoldenCases, parseModelsLock, serializeDisplayCases } from '@facebreak/core';

import { readReferences } from '../verify/checks/golden-inputs.ts';

export const CASES_PATH = ['golden', 'display', 'cases.json'];

/** The canonical text of cases.json for the repository at `repoRoot`. */
export function displayCasesText(repoRoot: string): string {
  // Hash the LF text, so a CRLF checkout (core.autocrlf) gives the same file as CI.
  const lockText = readFileSync(join(repoRoot, 'golden', 'models.lock.json'), 'utf8').replace(/\r\n/g, '\n');
  const lock = parseModelsLock(JSON.parse(lockText));
  const references = readReferences(repoRoot, lock, 'default');
  const cases = displayGoldenCases({ model: references.filter((r) => r.level === 'model'), pipeline: references.filter((r) => r.level === 'pipeline') });
  const modelsLockSha256 = createHash('sha256').update(lockText).digest('hex');
  return serializeDisplayCases({ version: 1, generatedFrom: { modelsLockSha256, references: DISPLAY_REFERENCES }, cases });
}

/** Writes (or with `check`, verifies) cases.json; returns the exit code. */
export function runDisplayCases(repoRoot: string, check: boolean, log: (line: string) => void = console.log): number {
  const path = join(repoRoot, ...CASES_PATH);
  const text = displayCasesText(repoRoot);
  if (check) {
    const current = existsSync(path) ? readFileSync(path, 'utf8').replace(/\r\n/g, '\n') : '';
    if (current !== text) {
      log(`golden:display-cases: ${CASES_PATH.join('/')} is stale; run npm run golden:display-cases`);
      return 1;
    }
    log(`golden:display-cases: ${CASES_PATH.join('/')} is up to date`);
    return 0;
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  log(`golden:display-cases: wrote ${CASES_PATH.join('/')}`);
  return 0;
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { check: { type: 'boolean', default: false } } });
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  process.exitCode = runDisplayCases(repoRoot, values.check === true);
}
