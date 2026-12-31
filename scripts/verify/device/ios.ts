// iOS simulator control for the verify harness (macOS only): boot, install, launch with launch
// arguments, and read the app's data container (contracts/test-build-launch.md).
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import type { CommandResult } from '../run-command.ts';
import { DeviceStepError } from './android.ts';

export const TEST_BUNDLE_ID = 'com.thomasjbarrerasconsulting.faces.test';
/**
 * 10 minutes on iOS (research A-20, outcome 2026-12-01): after a cold build, a slow macOS runner's
 * simulator boot took longer than 5 minutes. Booting during the build made the build itself overrun.
 */
export const BOOT_TIMEOUT_MS = 10 * 60_000;
export const INSTALL_TIMEOUT_MS = 2 * 60_000;
/**
 * Simulator restarts allowed per verify run. In CI a simctl call on the booted simulator sometimes
 * never returns, and every later call hangs too (runs 50506255908 to 50630687216: `terminate`, then
 * `launch` and every `install` timed out). Each restart costs a boot of about 4 minutes, so two at
 * most, inside the iOS job's 45 minutes.
 */
export const MAX_SIMULATOR_RESTARTS = 2;
const SIMULATOR_SERVICE = 'com.apple.CoreSimulator.CoreSimulatorService';
/** The simulated device's own launchd: killing it stops the device, which the service alone does not (010 A-51). */
const SIMULATOR_RUNTIME = 'launchd_sim';

export type IosRunner = (command: string, args: readonly string[], options?: { readonly timeoutMs?: number }) => Promise<CommandResult>;

interface SimDevice {
  readonly udid: string;
  readonly name: string;
  readonly state: string;
  readonly isAvailable?: boolean;
}

/** Picks a booted simulator, else the first available iPhone (newest runtime first). */
export function pickSimulator(listJson: string, preferredName?: string): SimDevice | undefined {
  const parsed = JSON.parse(listJson) as { devices: Record<string, SimDevice[]> };
  const runtimes = Object.keys(parsed.devices)
    .filter((r) => r.includes('iOS'))
    .sort()
    .reverse();
  const all = runtimes.flatMap((r) => (parsed.devices[r] ?? []).filter((d) => d.isAvailable !== false));
  return (
    all.find((d) => d.state === 'Booted') ??
    (preferredName ? all.find((d) => d.name === preferredName) : undefined) ??
    all.find((d) => d.name.startsWith('iPhone'))
  );
}

export class IosSimulator {
  /** Restarts used in this verify run, shared by every check's simulator. */
  static restarts = 0;
  private readonly run: IosRunner;
  private readonly restartWhenHung: boolean;
  udid: string | undefined;
  private booted = false;
  /**
   * Whether the app has been launched since the last install or restart (by us or by Maestro), so it may be running. `simctl terminate`
   * of an installed app that never ran hung the simulator in every run from 50506255908 on, even
   * right after a restart, while terminating a launched app returned at once (010 A-49).
   */
  private mayBeRunning = false;
  private readonly containers = new Map<string, string>();

  /** `restartWhenHung`: restart a hung simulator service and retry once (CI only, never a developer's Mac). */
  constructor(run: IosRunner, options: { readonly restartWhenHung?: boolean } = {}) {
    this.run = run;
    this.restartWhenHung = options.restartWhenHung ?? false;
  }

  /** A simctl call; when it times out on the booted simulator, restarts the simulator and retries once. */
  private async simctl(args: readonly string[], timeoutMs: number): Promise<CommandResult> {
    const first = await this.run('xcrun', args, { timeoutMs });
    if (!first.timedOut || !(await this.restart())) return first;
    return this.run('xcrun', args, { timeoutMs });
  }

  /**
   * Kills the simulator service and the simulated device, boots it again and waits for it; true when
   * it is up. Killing only the service left the device running: the new service saw it as shut down,
   * `boot` returned at once and the next call hung again (run 51152292053, 010 A-51).
   */
  private async restart(): Promise<boolean> {
    if (!this.restartWhenHung || !this.booted || this.udid === undefined || IosSimulator.restarts >= MAX_SIMULATOR_RESTARTS) return false;
    IosSimulator.restarts++;
    this.mayBeRunning = false;
    await this.run('killall', ['-9', SIMULATOR_SERVICE], { timeoutMs: 30_000 });
    await this.run('pkill', ['-9', '-f', SIMULATOR_RUNTIME], { timeoutMs: 30_000 });
    await this.run('xcrun', ['simctl', 'shutdown', this.udid], { timeoutMs: 2 * 60_000 });
    await this.run('xcrun', ['simctl', 'boot', this.udid], { timeoutMs: 2 * 60_000 });
    const status = await this.run('xcrun', ['simctl', 'bootstatus', this.udid, '-b'], { timeoutMs: BOOT_TIMEOUT_MS });
    return !status.timedOut && status.exitCode === 0;
  }

  private async xcrun(step: string, args: readonly string[], timeoutMs = 60_000): Promise<CommandResult> {
    const result = await this.simctl(args, timeoutMs);
    if (result.timedOut) throw new DeviceStepError(step, `timed out after ${Math.round(timeoutMs / 60_000)}m`);
    if (result.exitCode !== 0) throw new DeviceStepError(step, result.spawnError ?? (result.tail || `exit code ${String(result.exitCode)}`));
    return result;
  }

  async boot(preferredName = process.env.FACEBREAK_SIMULATOR): Promise<string> {
    const list = await this.xcrun('simctl list', ['simctl', 'list', 'devices', 'available', '-j']);
    const device = pickSimulator(list.output, preferredName);
    if (!device) throw new DeviceStepError('simulator', 'no available iPhone simulator; install one with Xcode');
    this.udid = device.udid;
    if (device.state !== 'Booted') await this.xcrun('simulator boot', ['simctl', 'boot', device.udid]);
    await this.xcrun('simulator boot', ['simctl', 'bootstatus', device.udid, '-b'], BOOT_TIMEOUT_MS);
    this.booted = true;
    return device.udid;
  }

  async install(appPath: string): Promise<void> {
    if (!existsSync(appPath)) throw new DeviceStepError('install', `app not found: ${appPath}`);
    this.containers.clear();
    this.mayBeRunning = false;
    await this.xcrun('install', ['simctl', 'install', 'booted', appPath], INSTALL_TIMEOUT_MS);
  }

  /** Launches with launch arguments, passed as `-key value` (react-native-launch-arguments on iOS). */
  async launch(bundleId: string, args: Readonly<Record<string, string>>): Promise<void> {
    await this.terminate(bundleId);
    const extras = Object.entries(args).flatMap(([k, v]) => [`-${k}`, v]);
    this.mayBeRunning = true;
    await this.xcrun('launch', ['simctl', 'launch', 'booted', bundleId, ...extras]);
  }

  /** Stops the app if it may be running; never asks simctl to stop an app that has not run. */
  private async terminate(bundleId: string): Promise<void> {
    if (!this.mayBeRunning) return;
    const result = await this.run('xcrun', ['simctl', 'terminate', 'booted', bundleId], { timeoutMs: 30_000 });
    // A hung terminate gets a restart, which stops the app too; asking again would hang again.
    if (result.timedOut) await this.restart();
  }

  /**
   * Sets or clears the app's per-app language (008 T096): the `AppleLanguages` preference the iOS
   * Settings app writes for an app's Language choice. Undefined deletes it (the system language).
   */
  async setAppLanguages(bundleId: string, languages: readonly string[] | undefined): Promise<void> {
    await this.terminate(bundleId);
    if (languages === undefined) {
      // Deleting a preference that is not there exits non-zero; nothing to undo then.
      await this.simctl(['simctl', 'spawn', 'booted', 'defaults', 'delete', bundleId, 'AppleLanguages'], 30_000);
      return;
    }
    await this.xcrun('app languages', ['simctl', 'spawn', 'booted', 'defaults', 'write', bundleId, 'AppleLanguages', '-array', ...languages]);
  }

  /**
   * Launches and terminates the app once, so a fresh install's first-launch work (dyld, signature
   * checks) happens before the first flow attempt instead of inside it (010 R-5 option b).
   */
  async warmUp(bundleId: string): Promise<void> {
    this.mayBeRunning = true;
    await this.xcrun('warm-up launch', ['simctl', 'launch', 'booted', bundleId]);
    await this.terminate(bundleId);
  }

  /**
   * The app's data container. Its path stays the same until the app is reinstalled, so it is looked
   * up once per install: polling simctl while the app runs every model can hang the busy simulator
   * (run 49567696698, research A-35).
   */
  async dataContainer(bundleId: string): Promise<string> {
    const cached = this.containers.get(bundleId);
    if (cached !== undefined) return cached;
    const result = await this.xcrun('get_app_container', ['simctl', 'get_app_container', 'booted', bundleId, 'data']);
    const path = result.output.trim();
    this.containers.set(bundleId, path);
    return path;
  }

  /** Documents/<file> in the app's data container, or undefined while it does not exist. */
  async readDocument(bundleId: string, file: string, read = (p: string) => (existsSync(p) ? readFileSync(p, 'utf8') : undefined)): Promise<string | undefined> {
    return read(join(await this.dataContainer(bundleId), 'Documents', file));
  }

  async removeDocument(bundleId: string, file: string): Promise<void> {
    try {
      rmSync(join(await this.dataContainer(bundleId), 'Documents', file), { force: true });
    } catch {
      // not installed yet
    }
  }
}
