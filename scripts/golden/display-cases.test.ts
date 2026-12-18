import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { parseDisplayCases } from '@facebreak/core';

import { CASES_PATH, displayCasesText, runDisplayCases } from './display-cases.ts';

const repoRoot = resolve(__dirname, '..', '..');

describe('golden:display-cases (003 T057)', () => {
  let root: string;
  beforeEach(() => {
    // A copy of the committed inputs: models.lock.json and the default references.
    root = mkdtempSync(join(tmpdir(), 'facebreak-display-cases-'));
    mkdirSync(join(root, 'golden'), { recursive: true });
    writeFileSync(join(root, 'golden', 'models.lock.json'), readFileSync(join(repoRoot, 'golden', 'models.lock.json')));
    for (const level of ['model', 'pipeline']) cpSync(join(repoRoot, 'golden', 'references', level), join(root, 'golden', 'references', level), { recursive: true });
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('writes golden/display/cases.json from the references and the lock, byte-identical on a second run', () => {
    const log: string[] = [];
    expect(runDisplayCases(root, false, (l) => log.push(l))).toBe(0);
    const first = readFileSync(join(root, ...CASES_PATH), 'utf8');
    expect(runDisplayCases(root, false, () => undefined)).toBe(0);
    expect(readFileSync(join(root, ...CASES_PATH), 'utf8')).toBe(first);
    const file = parseDisplayCases(JSON.parse(first));
    expect(file.generatedFrom.modelsLockSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(file.cases.some((c) => c.source === 'model') && file.cases.some((c) => c.source === 'pipeline')).toBe(true);
    expect(log[0]).toContain('wrote golden/display/cases.json');
  });

  it('hashes the lock as LF text, so CRLF and LF checkouts agree', () => {
    const lf = displayCasesText(root);
    const lockPath = join(root, 'golden', 'models.lock.json');
    writeFileSync(lockPath, readFileSync(lockPath, 'utf8').replace(/\r?\n/g, '\r\n'));
    expect(displayCasesText(root)).toBe(lf);
  });

  it('--check passes when current and fails when stale', () => {
    runDisplayCases(root, false, () => undefined);
    const log: string[] = [];
    expect(runDisplayCases(root, true, (l) => log.push(l))).toBe(0);
    writeFileSync(join(root, ...CASES_PATH), '{}\n');
    expect(runDisplayCases(root, true, (l) => log.push(l))).toBe(1);
    expect(log.at(-1)).toContain('stale');
  });

  it('the committed cases.json is current', () => {
    expect(runDisplayCases(repoRoot, true, () => undefined)).toBe(0);
  });
});
