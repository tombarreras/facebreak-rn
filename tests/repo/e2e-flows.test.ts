// The Maestro flows parse, target the test build, and only use the contract testIDs
// (001 contracts/test-build-launch.md, 002 contracts/live-screen.md § Stable testIDs), so a renamed
// testID is caught before a device run.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { parseAllDocuments } from 'yaml';

const flowsDir = join(resolve(__dirname, '..', '..'), 'e2e', 'flows');
const CONTRACT_IDS_001 = ['main-screen', 'frame-source-id', 'frame-count', 'frame-source-error', 'golden-runner', 'golden-progress', 'golden-done'];
// 002 contracts/live-screen.md § Stable testIDs, with the test-only diagnostics strip.
const LIVE_IDS = [
  'live-preview',
  'face-box',
  'live-result',
  'live-result-line-0',
  'no-face',
  'analysis-unavailable',
  'analysis-retry',
  'camera-unavailable',
  'camera-retry',
  'permission-explanation',
  'permission-continue',
  'permission-denied',
  'permission-ask-again',
  'permission-blocked',
  'permission-open-settings',
  'no-camera',
  'bottom-bar',
  'classifier-picker',
  'classifier-option-age',
  'classifier-option-test-top-label',
  'classifier-option-test-locked',
  'switch-lens',
];
const DIAGNOSTICS_IDS = ['active-lens', 'premium-requests', 'first-result-ms', 'results-per-second'];
const CONTRACT_IDS = [...CONTRACT_IDS_001, ...LIVE_IDS, ...DIAGNOSTICS_IDS];
const flows = readdirSync(flowsDir).filter((f) => f.endsWith('.yaml'));

function ids(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(ids);
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => (k === 'id' && typeof v === 'string' ? [v] : ids(v)));
  }
  return [];
}

describe('e2e/flows', () => {
  it('has the 001 flows and the 002 live flows', () => {
    expect(flows.sort()).toEqual([
      'fake-sequence.yaml',
      'live-age.yaml',
      'live-controls.yaml',
      'live-offline.yaml',
      'live-permission.yaml',
      'missing-fixture.yaml',
      'smoke.yaml',
    ]);
  });

  // SC-009 (research A-42): a live result appears with the device offline, and airplane mode is
  // switched off again whatever happens.
  it('live-offline.yaml waits for the result only after airplane mode is on, and restores it on completion', () => {
    const [config, steps] = parseAllDocuments(readFileSync(join(flowsDir, 'live-offline.yaml'), 'utf8')).map((d) => d.toJS() as unknown) as [
      { onFlowComplete?: unknown },
      Record<string, unknown>[],
    ];
    const text = (value: unknown) => JSON.stringify(value);
    const offlineAt = steps.findIndex((s) => text(s).includes('"setAirplaneMode":"enabled"'));
    const relaunchAt = steps.findIndex((s, i) => i > offlineAt && 'launchApp' in s);
    const resultAt = steps.findIndex((s) => 'extendedWaitUntil' in s && text(s).includes('"live-result"'));
    expect(offlineAt).toBeGreaterThan(0);
    expect(relaunchAt).toBeGreaterThan(offlineAt);
    expect(resultAt).toBeGreaterThan(relaunchAt);
    expect(text(steps[offlineAt])).toContain('"platform":"Android"');
    expect(text(config.onFlowComplete)).toContain('"setAirplaneMode":"disabled"');
  });

  it.each(flows)('%s launches every time on the fake camera', (flow) => {
    const steps = parseAllDocuments(readFileSync(join(flowsDir, flow), 'utf8'))[1]?.toJS() as Record<string, unknown>[];
    const launches = steps.filter((s) => 'launchApp' in s).map((s) => s.launchApp as { arguments?: Record<string, string> });
    expect(launches.length).toBeGreaterThan(0);
    for (const launch of launches) expect(launch.arguments?.frameSource).toBe('fake');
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

  it('tags live-age.yaml 16kb: the camera, detector and model path runs on 16 KB pages (002 FR-038)', () => {
    expect(config('live-age.yaml').tags).toEqual(expect.arrayContaining(['16kb']));
  });

  it.each(flows)('%s uses only documented tags', (flow) => {
    const tags = config(flow).tags ?? [];
    expect(Array.isArray(tags)).toBe(true);
    for (const tag of tags as unknown[]) expect(DOCUMENTED_TAGS).toContain(tag);
  });
});
