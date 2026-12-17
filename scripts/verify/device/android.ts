// Android device control for the verify harness: SDK and Java lookup, emulator boot, install,
// launch and file pull (research A-19, A-20). Commands go through an injected runner so tests can
// fake them.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import type { HostProbe } from '../host.ts';
import { findAndroidSdk } from '../host.ts';
import type { CommandOptions, CommandResult } from '../run-command.ts';

export const BOOT_TIMEOUT_MS = 5 * 60_000;
/** adb transport failures worth one retry; INSTALL_FAILED_* rejections are not among them. */
export const TRANSIENT_INSTALL_ERROR = /Broken pipe|device offline|Failure calling service|Can't find service|connection reset/i;
export const INSTALL_TIMEOUT_MS = 2 * 60_000;
/** How long to wait for the package manager service after boot (run 49825990963: "Can't find service: package"). */
export const PACKAGE_SERVICE_TIMEOUT_MS = 2 * 60_000;
/** Pause after the device is back, before a flow retry, while system services restart (010 A-38). */
export const RETRY_SETTLE_MS = 15_000;
/** Before the first flow: wait at most this long for a freshly booted emulator to go idle (010 A-39). */
export const IDLE_TIMEOUT_MS = 3 * 60_000;
export const IDLE_POLL_MS = 10_000;
export const TEST_PACKAGE = 'com.thomasjbarrerasconsulting.faces.test';

export type Runner = (
  command: string,
  args: readonly string[],
  options?: Partial<Omit<CommandOptions, 'logPath'>>,
) => Promise<CommandResult>;

/** A failure that names the step that failed (A-20). */
export class DeviceStepError extends Error {
  readonly step: string;
  constructor(step: string, message: string) {
    super(`${step}: ${message}`);
    this.name = 'DeviceStepError';
    this.step = step;
  }
}

export { findAndroidSdk };

/** JAVA_HOME, or else the JBR bundled with Android Studio (research A-19). */
export function resolveJavaHome(probe: Pick<HostProbe, 'env' | 'platform' | 'exists' | 'home'>): string | undefined {
  if (probe.env.JAVA_HOME && probe.exists(probe.env.JAVA_HOME)) return probe.env.JAVA_HOME;
  const candidates: string[] = [];
  if (probe.platform === 'win32') {
    const programFiles = probe.env.ProgramFiles ?? 'C:\\Program Files';
    candidates.push(join(programFiles, 'Android', 'Android Studio', 'jbr'));
    if (probe.env.LOCALAPPDATA) candidates.push(join(probe.env.LOCALAPPDATA, 'Programs', 'Android Studio', 'jbr'));
  } else if (probe.platform === 'darwin') {
    candidates.push('/Applications/Android Studio.app/Contents/jbr/Contents/Home');
  } else {
    candidates.push('/opt/android-studio/jbr', join(probe.home, 'android-studio', 'jbr'));
  }
  return candidates.find((c) => probe.exists(c));
}

export function sdkTool(sdk: string, platform: NodeJS.Platform, tool: 'adb' | 'emulator'): string {
  const exe = platform === 'win32' ? `${tool}.exe` : tool;
  return tool === 'adb' ? join(sdk, 'platform-tools', exe) : join(sdk, 'emulator', exe);
}

/** Serials of the devices `adb devices` reports as online. */
export function parseAdbDevices(output: string): string[] {
  return output
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.trim().split(/\s+/))
    .filter((parts) => parts.length >= 2 && parts[1] === 'device')
    .map((parts) => parts[0] ?? '')
    .filter((serial) => serial !== '');
}

export interface AndroidDeviceOptions {
  readonly sdk: string;
  readonly platform?: NodeJS.Platform;
  readonly run: Runner;
  /** Starts a long-running process (the emulator) without waiting for it. */
  readonly startDetached?: (command: string, args: readonly string[]) => void;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly now?: () => number;
}

const defaultStartDetached = (command: string, args: readonly string[]) => {
  const child = spawn(command, [...args], { detached: true, stdio: 'ignore', windowsHide: true });
  child.unref();
};

export class AndroidDevice {
  readonly adb: string;
  readonly emulator: string;
  private readonly run: Runner;
  private readonly startDetached: (command: string, args: readonly string[]) => void;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  serial: string | undefined;

  constructor(options: AndroidDeviceOptions) {
    const platform = options.platform ?? process.platform;
    this.adb = sdkTool(options.sdk, platform, 'adb');
    this.emulator = sdkTool(options.sdk, platform, 'emulator');
    this.run = options.run;
    this.startDetached = options.startDetached ?? defaultStartDetached;
    this.sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.now = options.now ?? (() => Date.now());
  }

  private adbArgs(args: readonly string[]): string[] {
    return this.serial ? ['-s', this.serial, ...args] : [...args];
  }

  async adbRun(args: readonly string[], options: Partial<Omit<CommandOptions, 'logPath'>> = {}): Promise<CommandResult> {
    return this.run(this.adb, this.adbArgs(args), options);
  }

  async onlineDevices(): Promise<string[]> {
    const result = await this.run(this.adb, ['devices'], { timeoutMs: 30_000 });
    if (result.exitCode !== 0) throw new DeviceStepError('adb devices', result.spawnError ?? result.tail);
    return parseAdbDevices(result.output);
  }

  /** Uses an online device, or boots the AVD named by `avd` and waits for it (5-minute limit). */
  async ensureDevice(avd: string | undefined): Promise<string> {
    const online = await this.onlineDevices();
    if (online[0]) {
      this.serial = online[0];
      await this.waitForPackageService();
      return online[0];
    }
    if (!avd) {
      throw new DeviceStepError('device', 'no Android device or emulator is online; start one or set FACEBREAK_AVD to an AVD name');
    }
    this.startDetached(this.emulator, ['-avd', avd, '-no-snapshot-save', '-no-boot-anim']);
    const deadline = this.now() + BOOT_TIMEOUT_MS;
    while (this.now() < deadline) {
      const devices = await this.onlineDevices();
      const serial = devices[0];
      if (serial) {
        this.serial = serial;
        const boot = await this.adbRun(['shell', 'getprop', 'sys.boot_completed'], { timeoutMs: 30_000 });
        if (boot.exitCode === 0 && boot.output.trim() === '1') {
          await this.waitForPackageService();
          return serial;
        }
      }
      await this.sleep(5_000);
    }
    throw new DeviceStepError('emulator boot', `AVD ${avd} did not finish booting within 5m`);
  }

  /**
   * Waits until the package manager answers (`pm path android`), polling every 5 s for up to
   * PACKAGE_SERVICE_TIMEOUT_MS. An emulator can be online with sys.boot_completed set before the
   * service is up. Never throws: if it stays down, the install that follows reports adb's own error.
   */
  async waitForPackageService(): Promise<void> {
    const deadline = this.now() + PACKAGE_SERVICE_TIMEOUT_MS;
    while (this.now() < deadline) {
      const pm = await this.adbRun(['shell', 'pm', 'path', 'android'], { timeoutMs: 30_000 });
      if (pm.exitCode === 0 && pm.output.includes('package:')) return;
      await this.sleep(5_000);
    }
  }

  /**
   * Before a flow retry: waits (up to 2 minutes each) for the device to be online again and for the
   * package service, then pauses RETRY_SETTLE_MS. In runs 49838524008 and 49825393435 the emulator
   * went offline while system services restarted, and a retry 4 s later hit the same state (010 A-38).
   * Never throws: the retry itself reports what is still wrong.
   */
  async recover(): Promise<void> {
    const deadline = this.now() + PACKAGE_SERVICE_TIMEOUT_MS;
    while (this.now() < deadline) {
      const online = await this.onlineDevices();
      if (this.serial ? online.includes(this.serial) : online.length > 0) break;
      await this.sleep(5_000);
    }
    await this.waitForPackageService();
    await this.sleep(RETRY_SETTLE_MS);
  }

  /**
   * Waits until the device's 1-minute load average is below its core count, polling every
   * IDLE_POLL_MS for at most IDLE_TIMEOUT_MS, and returns the readings. A freshly booted emulator is
   * busy with first-boot work (Play services), and Maestro's driver start then times out or adbd drops
   * the connection (010 A-39). Never throws; returns at once when the load cannot be read.
   */
  async waitForIdle(): Promise<number[]> {
    const nproc = await this.adbRun(['shell', 'nproc'], { timeoutMs: 30_000 });
    const cores = Number(nproc.output.trim()) > 0 ? Number(nproc.output.trim()) : 2;
    const readings: number[] = [];
    const deadline = this.now() + IDLE_TIMEOUT_MS;
    for (;;) {
      const load = await this.adbRun(['shell', 'cat', '/proc/loadavg'], { timeoutMs: 30_000 });
      const value = Number(load.output.trim().split(/\s+/)[0]);
      if (load.exitCode !== 0 || !Number.isFinite(value) || load.output.trim() === '') return readings;
      readings.push(value);
      if (value < cores || this.now() >= deadline) return readings;
      await this.sleep(IDLE_POLL_MS);
    }
  }

  /** The device's primary ABI (ro.product.cpu.abi), e.g. arm64-v8a or x86_64, or undefined if unreadable. */
  async primaryAbi(): Promise<string | undefined> {
    const result = await this.adbRun(['shell', 'getprop', 'ro.product.cpu.abi'], { timeoutMs: 30_000 });
    const abi = result.output.trim().split(/\s+/).at(-1);
    return result.exitCode === 0 && abi ? abi : undefined;
  }

  async install(apk: string): Promise<void> {
    if (!existsSync(apk)) throw new DeviceStepError('install', `APK not found: ${apk}`);
    let result = await this.adbRun(['install', '-r', '-t', apk], { timeoutMs: INSTALL_TIMEOUT_MS });
    // One retry for adb transport glitches on a busy emulator (PR #6: "Failure calling service
    // package: Broken pipe"). Real package-manager rejections (INSTALL_FAILED_*) are not retried.
    if (!result.timedOut && result.exitCode !== 0 && TRANSIENT_INSTALL_ERROR.test(result.output)) {
      await this.waitForPackageService();
      result = await this.adbRun(['install', '-r', '-t', apk], { timeoutMs: INSTALL_TIMEOUT_MS });
    }
    if (result.timedOut) throw new DeviceStepError('install', 'timed out after 2m');
    if (result.exitCode !== 0 || /Failure/.test(result.output)) {
      throw new DeviceStepError('install', result.tail || `adb install exited with code ${String(result.exitCode)}`);
    }
  }

  /** Starts the app with string launch arguments (intent extras, read by react-native-launch-arguments). */
  async launch(packageName: string, args: Readonly<Record<string, string>>): Promise<void> {
    await this.adbRun(['shell', 'am', 'force-stop', packageName], { timeoutMs: 30_000 });
    const extras = Object.entries(args).flatMap(([key, value]) => ['--es', key, value]);
    const result = await this.adbRun(['shell', 'am', 'start', '-W', '-n', `${packageName}/.MainActivity`, ...extras], {
      timeoutMs: 60_000,
    });
    if (result.exitCode !== 0 || /Error/.test(result.output)) {
      throw new DeviceStepError('launch', result.tail || `am start exited with code ${String(result.exitCode)}`);
    }
  }

  /** Reads a file from the app's private files with `run-as`, or undefined when it is missing. */
  /** Throws when run-as itself refuses the package (not debuggable, unknown), naming the step. */
  private static checkRunAs(step: string, packageName: string, output: string): void {
    const refused = /run-as: (?:package not debuggable|unknown package|package .* is unknown|.*not an application)[^\r\n]*/i.exec(output);
    if (refused) {
      throw new DeviceStepError(step, `${refused[0].trim()} (${packageName}); the test build must be debuggable for adb run-as (research A-44)`);
    }
  }

  async readAppFile(packageName: string, path: string): Promise<string | undefined> {
    const result = await this.adbRun(['exec-out', 'run-as', packageName, 'cat', path], { timeoutMs: 60_000 });
    AndroidDevice.checkRunAs('read app file', packageName, result.output);
    if (result.exitCode !== 0 || /No such file/.test(result.output)) return undefined;
    return result.output;
  }

  async removeAppFile(packageName: string, path: string): Promise<void> {
    const result = await this.adbRun(['shell', 'run-as', packageName, 'rm', '-f', path], { timeoutMs: 30_000 });
    AndroidDevice.checkRunAs('clear app file', packageName, result.output);
  }
}
