// The share hook (005 contracts/share-ui.md § Hook; FR-005, FR-021 to FR-026, FR-029; tasks T021).
import type { ShareRequest, ShareSnapshot } from '@facebreak/core';
import { messagesFor, SHARE_MIME_TYPE } from '@facebreak/core';
import { act, renderHook } from '@testing-library/react-native';

import type { ShareFiles } from '../../adapters/share/share-files';
import type { UseShareDeps } from './use-share';
import { useShare } from './use-share';

const SNAPSHOT = { source: 'still' } as unknown as ShareSnapshot;
const path = (token: number) => `file:///cache/share/${token}.jpg`;

interface Deferred<T> {
  promise: Promise<T>;
  resolve(value: T): void;
  reject(error: Error): void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function harness() {
  const log: string[] = [];
  const composes: Deferred<string>[] = [];
  const handOffs: Deferred<'completed' | 'cancelled'>[] = [];
  const compose = jest.fn((_snapshot: ShareSnapshot, token: number) => {
    log.push(`compose ${token}`);
    const d = deferred<string>();
    composes.push(d);
    return d.promise;
  });
  const share = jest.fn((request: ShareRequest): Promise<'completed' | 'cancelled'> => {
    log.push(`share ${request.fileUri}`);
    const d = deferred<'completed' | 'cancelled'>();
    handOffs.push(d);
    return d.promise;
  });
  const clear = jest.fn(() => {
    log.push('clear');
  });
  const deleteFile = jest.fn((uri: string) => {
    log.push(`delete ${uri}`);
  });
  const interaction = jest.fn(() => {
    log.push('interaction');
  });
  const onSheetChange = jest.fn((open: boolean) => {
    log.push(`sheet ${String(open)}`);
  });
  const files: ShareFiles = { pathFor: path, clear, delete: deleteFile, count: () => 0 };
  const deps: UseShareDeps = { composer: { compose }, target: { share }, files, interactions: { nonClassifierInteraction: interaction }, messages: messagesFor('en'), onSheetChange };
  return { log, composes, handOffs, compose, share, clear, deleteFile, interaction, onSheetChange, deps };
}

/** Runs `fn` inside act and lets the promise callbacks it started settle. */
async function step(fn: () => unknown): Promise<void> {
  await act(async () => {
    fn();
    await Promise.resolve();
  });
}

async function setup() {
  const h = harness();
  const hook = await renderHook(() => useShare(h.deps));
  return { ...h, hook };
}

describe('useShare', () => {
  it('share(null) does nothing (a disabled control)', async () => {
    const { hook, log } = await setup();
    await step(() => hook.result.current.share(null));
    expect(log).toEqual([]);
    expect(hook.result.current.busy).toBe(false);
  });

  it('an accepted tap runs interaction, clear, compose and hand-off in order; busy until the sheet resolves', async () => {
    const { hook, log, composes, handOffs, share } = await setup();
    await step(() => hook.result.current.share(SNAPSHOT));
    expect(log).toEqual(['interaction', 'clear', 'compose 1']);
    expect(hook.result.current.busy).toBe(true);
    await step(() => composes[0]?.resolve(path(1)));
    expect(share).toHaveBeenCalledWith({ fileUri: path(1), mimeType: SHARE_MIME_TYPE, chooserTitle: 'Send to…' });
    expect(log.slice(3)).toEqual(['sheet true', `share ${path(1)}`]);
    expect(hook.result.current.busy).toBe(true);
    await step(() => handOffs[0]?.resolve('completed'));
    expect(log.slice(5)).toEqual(['sheet false']);
    expect(hook.result.current.busy).toBe(false);
    expect(hook.result.current.failedNotice).toBe(0);
  });

  it('taps while busy are ignored: a double tap gives one hand-off (FR-021)', async () => {
    const { hook, composes, compose, share, interaction } = await setup();
    await step(() => {
      hook.result.current.share(SNAPSHOT);
      hook.result.current.share(SNAPSHOT);
    });
    await step(() => composes[0]?.resolve(path(1)));
    await step(() => hook.result.current.share(SNAPSHOT));
    expect(compose).toHaveBeenCalledTimes(1);
    expect(share).toHaveBeenCalledTimes(1);
    expect(interaction).toHaveBeenCalledTimes(1);
  });

  it('cancel shows nothing and keeps the file (FR-022, FR-026)', async () => {
    const { hook, composes, handOffs, deleteFile } = await setup();
    await step(() => hook.result.current.share(SNAPSHOT));
    await step(() => composes[0]?.resolve(path(1)));
    await step(() => handOffs[0]?.resolve('cancelled'));
    expect(hook.result.current.failedNotice).toBe(0);
    expect(hook.result.current.busy).toBe(false);
    expect(deleteFile).not.toHaveBeenCalled();
  });

  it('a compose failure increments failedNotice once and deletes the planned file', async () => {
    const { hook, composes, deleteFile, share } = await setup();
    await step(() => hook.result.current.share(SNAPSHOT));
    await step(() => composes[0]?.reject(new Error('boom')));
    expect(hook.result.current.failedNotice).toBe(1);
    expect(hook.result.current.busy).toBe(false);
    expect(deleteFile).toHaveBeenCalledWith(path(1));
    expect(share).not.toHaveBeenCalled();
  });

  it('a hand-off failure increments failedNotice once, deletes the file and closes the sheet', async () => {
    const { hook, composes, handOffs, deleteFile, onSheetChange } = await setup();
    await step(() => hook.result.current.share(SNAPSHOT));
    await step(() => composes[0]?.resolve(path(1)));
    await step(() => handOffs[0]?.reject(new Error('no target')));
    expect(hook.result.current.failedNotice).toBe(1);
    expect(deleteFile).toHaveBeenCalledWith(path(1));
    expect(onSheetChange.mock.calls).toEqual([[true], [false]]);
    await step(() => hook.result.current.share(SNAPSHOT));
    expect(hook.result.current.busy).toBe(true);
  });

  it('a target that throws synchronously is a hand-off failure', async () => {
    const h = harness();
    h.share.mockImplementation(() => {
      throw new Error('sync');
    });
    const hook = await renderHook(() => useShare(h.deps));
    await step(() => hook.result.current.share(SNAPSHOT));
    await step(() => h.composes[0]?.resolve(path(1)));
    expect(hook.result.current.failedNotice).toBe(1);
    expect(h.deleteFile).toHaveBeenCalledWith(path(1));
  });

  it('unmount during composing lets the work finish; the file is deleted only on failure', async () => {
    const ok = await setup();
    await step(() => ok.hook.result.current.share(SNAPSHOT));
    await ok.hook.unmount();
    await step(() => ok.composes[0]?.resolve(path(1)));
    expect(ok.share).toHaveBeenCalledTimes(1);
    await step(() => ok.handOffs[0]?.resolve('completed'));
    expect(ok.deleteFile).not.toHaveBeenCalled();

    const failing = await setup();
    await step(() => failing.hook.result.current.share(SNAPSHOT));
    await failing.hook.unmount();
    await step(() => failing.composes[0]?.reject(new Error('boom')));
    expect(failing.deleteFile).toHaveBeenCalledWith(path(1));
  });

  it('ten consecutive shares clear before each compose (SC-004)', async () => {
    const { hook, composes, handOffs, clear } = await setup();
    for (let n = 0; n < 10; n += 1) {
      await step(() => hook.result.current.share(SNAPSHOT));
      await step(() => composes[n]?.resolve(path(n + 1)));
      await step(() => handOffs[n]?.resolve('completed'));
    }
    expect(clear).toHaveBeenCalledTimes(10);
  });
});

// 008 FR-024, US4 AC1-2 (tasks T087): the exception text goes to the local developer log only.
describe('useShare errors (008 FR-024)', () => {
  it('logs a compose or hand-off failure locally and exposes only the failure count', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { hook, composes, handOffs } = await setup();
    await step(() => hook.result.current.share(SNAPSHOT));
    await step(() => composes[0]?.reject(new Error('java.io.IOException: boom')));
    expect(hook.result.current.failedNotice).toBe(1);
    await step(() => hook.result.current.share(SNAPSHOT));
    await step(() => composes[1]?.resolve(path(2)));
    await step(() => handOffs[0]?.reject(new Error('java.io.IOException: boom')));
    expect(hook.result.current.failedNotice).toBe(2);
    const logged = warn.mock.calls.map((c) => String(c[0]));
    expect(logged.filter((l) => l.startsWith('[facebreak:share]') && l.includes('java.io.IOException: boom'))).toHaveLength(2);
    expect(JSON.stringify(hook.result.current)).not.toContain('boom');
    warn.mockRestore();
  });
});
