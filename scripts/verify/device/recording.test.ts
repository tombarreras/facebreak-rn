import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { result } from '../test-support/fake-context.ts';
import type { StartProcess } from './recording.ts';
import { DEVICE_RECORDING, startAndroidRecording, startIosRecording } from './recording.ts';

function fakes() {
  const started: { command: string; args: readonly string[]; stdoutFile?: string; stoppedWith?: string }[] = [];
  const ran: (readonly string[])[] = [];
  const start: StartProcess = (command, args, options = {}) => {
    const entry: (typeof started)[number] = { command, args, ...(options.stdoutFile ? { stdoutFile: options.stdoutFile } : {}) };
    started.push(entry);
    return {
      stop: (signal) => {
        entry.stoppedWith = signal ?? 'SIGINT';
        return Promise.resolve();
      },
    };
  };
  const run = (_c: string, args: readonly string[]) => {
    ran.push(args);
    return Promise.resolve(result());
  };
  return { started, ran, deps: { start, run, sleep: () => Promise.resolve() } };
}

describe('device recording', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'facebreak-rec-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('records Android with screenrecord --time-limit 180 --size 1280x720 and captures logcat to device.log', async () => {
    const { started, ran, deps } = fakes();
    const recording = startAndroidRecording('/sdk/platform-tools/adb', 'emulator-5554', dir, deps);
    expect(started[0]?.args).toEqual(['-s', 'emulator-5554', 'shell', 'screenrecord', '--time-limit', '180', '--size', '1280x720', DEVICE_RECORDING]);
    expect(started[1]).toMatchObject({ args: ['-s', 'emulator-5554', 'logcat', '-v', 'time'], stdoutFile: join(dir, 'device.log') });
    await recording.stop();
    expect(started.map((s) => s.stoppedWith)).toEqual(['SIGINT', 'SIGTERM']);
    expect(ran[0]).toEqual(['-s', 'emulator-5554', 'pull', DEVICE_RECORDING, join(dir, 'recording.mp4')]);
  });

  it('records iOS with simctl io booted recordVideo and the simulator log stream', async () => {
    const { started, deps } = fakes();
    const recording = startIosRecording(dir, deps);
    expect(started[0]?.command).toBe('xcrun');
    expect(started[0]?.args).toEqual(expect.arrayContaining(['simctl', 'io', 'booted', 'recordVideo', join(dir, 'recording.mp4')]));
    expect(started[1]).toMatchObject({ args: ['simctl', 'spawn', 'booted', 'log', 'stream', '--style', 'compact'], stdoutFile: join(dir, 'device.log') });
    await recording.stop();
    expect(started.map((s) => s.stoppedWith)).toEqual(['SIGINT', 'SIGTERM']);
  });

  it('collects the recording however the attempt ended (stop is unconditional)', async () => {
    const { ran, deps } = fakes();
    const recording = startAndroidRecording('adb', undefined, dir, deps);
    await recording.stop();
    expect(ran.some((args) => args.includes('pull'))).toBe(true);
  });
});
