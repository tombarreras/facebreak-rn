// The recording share target (005 contracts/test-launch.md § New launch argument, § Share
// diagnostics; research A-24; tasks T018).
import type { ShareRequest, ShareSnapshot, ShareTarget } from '@facebreak/core';
import { SHARE_MIME_TYPE } from '@facebreak/core';

import type { ShareComposer } from '../adapters/share/share-composer';
import { FAKE_CACHE_ROOT, fakeFs } from '../adapters/still/fake-file-system';
import { attachmentsOf, createShareTestSetup, EMPTY_SHARE_RECORD, RECORDING_SHARE_TARGET_KIND } from './recording-share-target';

jest.mock('expo-file-system', () => jest.requireActual<typeof import('../adapters/still/fake-file-system')>('../adapters/still/fake-file-system').fakeExpoFileSystem());

const path = (token: number) => `${FAKE_CACHE_ROOT}share/${token}.jpg`;
const request = (token: number): ShareRequest => ({ fileUri: path(token), mimeType: SHARE_MIME_TYPE, chooserTitle: 'Send to…' });
const live = (sequence: number) => ({ source: 'live', frame: { sequence } }) as unknown as ShareSnapshot;
const still = { source: 'still' } as unknown as ShareSnapshot;

function system() {
  const share = jest.fn((_request: ShareRequest) => Promise.resolve('completed' as const));
  const target: ShareTarget = { share };
  return { share, target };
}

const writingComposer: ShareComposer = {
  compose: (_snapshot, token) => {
    fakeFs.files.set(path(token), new Uint8Array([0xff, 0xd8, 0xff]));
    return Promise.resolve(path(token));
  },
};

/** One share as the hook runs it: tap, compose, hand-off. */
async function share(setup: ReturnType<typeof createShareTestSetup>, token: number, snapshot = still, displayed: number | null = null) {
  setup.noteTap(displayed);
  const uri = await setup.wrapComposer(writingComposer, path).compose(snapshot, token);
  expect(uri).toBe(path(token));
  return setup.target.share(request(token));
}

describe('recording-share-target', () => {
  beforeEach(() => fakeFs.reset());

  it('carries the release-guard marker', () => {
    expect(RECORDING_SHARE_TARGET_KIND).toBe('FACEBREAK_RECORDING_SHARE_TARGET');
  });

  it('without a shareScript, the system target is used and still recorded', async () => {
    const sys = system();
    const setup = createShareTestSetup(undefined, sys.target);
    await expect(share(setup, 1)).resolves.toBe('completed');
    expect(sys.share).toHaveBeenCalledWith(request(1));
    expect(setup.recorder?.getSnapshot()).toMatchObject({ count: 1, outcome: 'completed', attachments: 'images=1 texts=0' });
  });

  it('each share consumes one step; an exhausted script answers complete', async () => {
    const sys = system();
    const setup = createShareTestSetup(['cancel', 'fail', 'complete'], sys.target);
    await expect(share(setup, 1)).resolves.toBe('cancelled');
    expect(setup.recorder?.getSnapshot().outcome).toBe('cancelled');
    await expect(share(setup, 2)).rejects.toThrow();
    expect(setup.recorder?.getSnapshot().outcome).toBe('failed');
    await expect(share(setup, 3)).resolves.toBe('completed');
    await expect(share(setup, 4)).resolves.toBe('completed');
    expect(setup.recorder?.getSnapshot().count).toBe(4);
    expect(sys.share).not.toHaveBeenCalled();
  });

  it('compose-fail: the wrapped composer writes a partial .part file, then throws, without a hand-off', async () => {
    const setup = createShareTestSetup(['compose-fail', 'complete'], system().target);
    const compose = jest.fn((snapshot: ShareSnapshot, token: number) => writingComposer.compose(snapshot, token));
    await expect(setup.wrapComposer({ compose }, path).compose(still, 1)).rejects.toThrow();
    expect(compose).not.toHaveBeenCalled();
    expect(fakeFs.files.has(`${path(1)}.part`)).toBe(true);
    expect(setup.recorder?.getSnapshot()).toMatchObject({ count: 0, outcome: 'failed' });
    await expect(share(setup, 2)).resolves.toBe('completed');
  });

  it('a real compose failure is recorded as failed and does not consume the next step twice', async () => {
    const setup = createShareTestSetup(['cancel', 'cancel'], system().target);
    const failing: ShareComposer = { compose: () => Promise.reject(new Error('boom')) };
    await expect(setup.wrapComposer(failing, path).compose(still, 1)).rejects.toThrow('boom');
    expect(setup.recorder?.getSnapshot().outcome).toBe('failed');
    await expect(share(setup, 2)).resolves.toBe('cancelled');
  });

  it('records the attachments, the frame match and tap → hand-off time', async () => {
    let t = 1000;
    const setup = createShareTestSetup(['complete', 'complete', 'complete'], system().target, { now: () => t });
    setup.noteTap(42);
    const uri = await setup.wrapComposer(writingComposer, path).compose(live(42), 1);
    expect(fakeFs.files.get(uri)?.byteLength).toBe(3);
    t = 1250;
    await setup.target.share(request(1));
    expect(setup.recorder?.getSnapshot()).toEqual({ count: 1, attachments: 'images=1 texts=0', outcome: 'completed', frameMatch: 'yes', lastMs: 250 });
    await share(setup, 2, live(41), 42);
    expect(setup.recorder?.getSnapshot().frameMatch).toBe('no');
    await share(setup, 3, still, null);
    expect(setup.recorder?.getSnapshot().frameMatch).toBe('n/a');
  });

  it('counts anything besides the image as a text attachment', () => {
    expect(attachmentsOf(request(1))).toBe('images=1 texts=0');
    expect(attachmentsOf({ ...request(1), message: 'hi' } as ShareRequest)).toBe('images=1 texts=1');
  });

  it('notifies subscribers and starts empty', async () => {
    const setup = createShareTestSetup(['complete'], system().target);
    expect(setup.recorder?.getSnapshot()).toBe(EMPTY_SHARE_RECORD);
    const listener = jest.fn();
    const unsubscribe = setup.recorder?.subscribe(listener);
    await share(setup, 1);
    expect(listener).toHaveBeenCalled();
    unsubscribe?.();
    listener.mockClear();
    await share(setup, 2);
    expect(listener).not.toHaveBeenCalled();
  });
});
