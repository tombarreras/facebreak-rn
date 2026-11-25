// Screen recording and device log capture for every e2e attempt (FR-015; research §11):
// `adb shell screenrecord --time-limit 180 --size 1280x720` and logcat on Android,
// `xcrun simctl io booted recordVideo` and the simulator log stream on iOS. Both are stopped and
// collected into the attempt directory whether the attempt passed, failed or timed out.
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync } from 'node:fs';
import { join } from 'node:path';

import type { CommandResult } from '../run-command.ts';

export const DEVICE_RECORDING = '/sdcard/facebreak-e2e.mp4';

export interface BackgroundProcess {
  /** Stops the process and resolves when it has exited. */
  stop(signal?: NodeJS.Signals): Promise<void>;
}

export type StartProcess = (command: string, args: readonly string[], options?: { readonly stdoutFile?: string }) => BackgroundProcess;
export type RunOnce = (command: string, args: readonly string[], options?: { readonly timeoutMs?: number }) => Promise<CommandResult>;

export interface Recording {
  /** Stops recording and log capture and collects recording.mp4 and device.log. */
  stop(): Promise<void>;
}

export const defaultStartProcess: StartProcess = (command, args, options = {}) => {
  const child = spawn(command, [...args], { stdio: ['ignore', options.stdoutFile ? 'pipe' : 'ignore', 'ignore'], windowsHide: true });
  if (options.stdoutFile && child.stdout) child.stdout.pipe(createWriteStream(options.stdoutFile));
  const exited = new Promise<void>((resolve) => {
    child.on('close', () => resolve());
    child.on('error', () => resolve());
  });
  return {
    stop: async (signal = 'SIGINT') => {
      if (child.exitCode === null) child.kill(signal);
      await Promise.race([exited, new Promise((r) => setTimeout(r, 10_000))]);
    },
  };
};

export interface RecorderDeps {
  readonly start?: StartProcess;
  readonly run: RunOnce;
  readonly sleep?: (ms: number) => Promise<void>;
}

export function startAndroidRecording(adb: string, serial: string | undefined, dir: string, deps: RecorderDeps): Recording {
  mkdirSync(dir, { recursive: true });
  const start = deps.start ?? defaultStartProcess;
  const sleep = deps.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const s = serial ? ['-s', serial] : [];
  const video = start(adb, [...s, 'shell', 'screenrecord', '--time-limit', '180', '--size', '1280x720', DEVICE_RECORDING]);
  const log = start(adb, [...s, 'logcat', '-v', 'time'], { stdoutFile: join(dir, 'device.log') });
  return {
    stop: async () => {
      await video.stop('SIGINT');
      await log.stop('SIGTERM');
      // screenrecord finalises the file after it is interrupted.
      await sleep(1_000);
      await deps.run(adb, [...s, 'pull', DEVICE_RECORDING, join(dir, 'recording.mp4')], { timeoutMs: 60_000 });
      await deps.run(adb, [...s, 'shell', 'rm', '-f', DEVICE_RECORDING], { timeoutMs: 30_000 });
    },
  };
}

export function startIosRecording(dir: string, deps: RecorderDeps): Recording {
  mkdirSync(dir, { recursive: true });
  const start = deps.start ?? defaultStartProcess;
  const video = start('xcrun', ['simctl', 'io', 'booted', 'recordVideo', '--codec', 'h264', '--force', join(dir, 'recording.mp4')]);
  const log = start('xcrun', ['simctl', 'spawn', 'booted', 'log', 'stream', '--style', 'compact'], { stdoutFile: join(dir, 'device.log') });
  return {
    stop: async () => {
      // recordVideo writes the file when it receives SIGINT.
      await video.stop('SIGINT');
      await log.stop('SIGTERM');
    },
  };
}
