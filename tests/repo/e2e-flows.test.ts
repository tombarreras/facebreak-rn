// The Maestro flows parse, target the test build, and only use the contract testIDs
// (contracts/test-build-launch.md), so a renamed testID is caught before a device run.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { parseAllDocuments } from 'yaml';

const flowsDir = join(resolve(__dirname, '..', '..'), 'e2e', 'flows');
const CONTRACT_IDS = ['main-screen', 'frame-source-id', 'frame-count', 'frame-source-error', 'golden-runner', 'golden-progress', 'golden-done'];
const flows = readdirSync(flowsDir).filter((f) => f.endsWith('.yaml'));

function ids(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(ids);
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => (k === 'id' && typeof v === 'string' ? [v] : ids(v)));
  }
  return [];
}

describe('e2e/flows', () => {
  it('has the smoke flow and the two fake-camera flows', () => {
    expect(flows.sort()).toEqual(['fake-sequence.yaml', 'missing-fixture.yaml', 'smoke.yaml']);
  });

  it.each(flows)('%s targets the test build, launches the fake camera and uses contract testIDs only', (flow) => {
    const docs = parseAllDocuments(readFileSync(join(flowsDir, flow), 'utf8')).map((d) => d.toJS() as unknown);
    expect(docs).toHaveLength(2);
    const [config, steps] = docs as [{ appId: string }, Record<string, unknown>[]];
    expect(config.appId).toBe('com.thomasjbarrerasconsulting.faces.test');
    const launch = steps[0]?.launchApp as { arguments?: Record<string, string> } | undefined;
    expect(launch?.arguments?.frameSource).toBe('fake');
    for (const id of ids(steps)) expect(CONTRACT_IDS).toContain(id);
    for (const wait of steps.filter((s) => 'extendedWaitUntil' in s)) {
      expect((wait.extendedWaitUntil as { timeout: number }).timeout).toBeLessThanOrEqual(60_000);
    }
  });

  // FR-016: screenshots whether the flow passes or fails; --test-output-dir saves them only on
  // failure, so each flow ends with an explicit screenshot (research A-48).
  it.each(flows)('%s ends with a takeScreenshot step', (flow) => {
    const docs = parseAllDocuments(readFileSync(join(flowsDir, flow), 'utf8')).map((d) => d.toJS() as unknown);
    const steps = docs[1] as Record<string, unknown>[];
    expect(steps.at(-1)).toEqual({ takeScreenshot: `${flow.replace(/\.yaml$/, '')}-end` });
  });
});

// 009 FR-004, contracts/native-16kb.md: flows join the 16 KB lane with the `16kb` tag.
describe('e2e/flows tags', () => {
  const DOCUMENTED_TAGS = ['16kb'];
  const config = (flow: string) => parseAllDocuments(readFileSync(join(flowsDir, flow), 'utf8'))[0]?.toJS() as { tags?: unknown };

  it('tags smoke.yaml 16kb, so it runs on the 16 KB-page emulator', () => {
    expect(config('smoke.yaml').tags).toEqual(expect.arrayContaining(['16kb']));
  });

  it.each(flows)('%s uses only documented tags', (flow) => {
    const tags = config(flow).tags ?? [];
    expect(Array.isArray(tags)).toBe(true);
    for (const tag of tags as unknown[]) expect(DOCUMENTED_TAGS).toContain(tag);
  });
});
