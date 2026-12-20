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
  private readonly run: IosRunner;
  udid: string | undefined;
  private readonly containers = new Map<string, string>();

  constructor(run: IosRunner) {
    this.run = run;
  }

  private async xcrun(step: string, args: readonly string[], timeoutMs = 60_000): Promise<CommandResult> {
    const result = await this.run('xcrun', args, { timeoutMs });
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
    return device.udid;
  }

  async install(appPath: string): Promise<void> {
    if (!existsSync(appPath)) throw new DeviceStepError('install', `app not found: ${appPath}`);
    this.containers.clear();
    await this.xcrun('install', ['simctl', 'install', 'booted', appPath], INSTALL_TIMEOUT_MS);
  }

  /** Launches with launch arguments, passed as `-key value` (react-native-launch-arguments on iOS). */
  async launch(bundleId: string, args: Readonly<Record<string, string>>): Promise<void> {
    await this.run('xcrun', ['simctl', 'terminate', 'booted', bundleId], { timeoutMs: 30_000 });
    const extras = Object.entries(args).flatMap(([k, v]) => [`-${k}`, v]);
    await this.xcrun('launch', ['simctl', 'launch', 'booted', bundleId, ...extras]);
  }

  /**
   * Sets or clears the app's per-app language (008 T096): the `AppleLanguages` preference the iOS
   * Settings app writes for an app's Language choice. Undefined deletes it (the system language).
   */
  async setAppLanguages(bundleId: string, languages: readonly string[] | undefined): Promise<void> {
    await this.run('xcrun', ['simctl', 'terminate', 'booted', bundleId], { timeoutMs: 30_000 });
    if (languages === undefined) {
      // Deleting a preference that is not there exits non-zero; nothing to undo then.
      await this.run('xcrun', ['simctl', 'spawn', 'booted', 'defaults', 'delete', bundleId, 'AppleLanguages'], { timeoutMs: 30_000 });
      return;
    }
    await this.xcrun('app languages', ['simctl', 'spawn', 'booted', 'defaults', 'write', bundleId, 'AppleLanguages', '-array', ...languages]);
  }

  /**
   * Launches and terminates the app once, so a fresh install's first-launch work (dyld, signature
   * checks) happens before the first flow attempt instead of inside it (010 R-5 option b).
   */
  async warmUp(bundleId: string): Promise<void> {
    await this.xcrun('warm-up launch', ['simctl', 'launch', 'booted', bundleId]);
    await this.run('xcrun', ['simctl', 'terminate', 'booted', bundleId], { timeoutMs: 30_000 });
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
