// What this machine can run (research A-19; contracts/verify-cli.md).
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import type { Host } from '@facebreak/core';

export interface HostDetails extends Host {
  /** Android SDK root, when one was found. */
  readonly androidSdk?: string;
}

export interface HostProbe {
  readonly platform: NodeJS.Platform;
  readonly env: NodeJS.ProcessEnv;
  readonly exists: (path: string) => boolean;
  /** True when the command runs and exits 0. */
  readonly commandWorks: (command: string, args: readonly string[]) => boolean;
  readonly home: string;
}

export const defaultProbe: HostProbe = {
  platform: process.platform,
  env: process.env,
  exists: existsSync,
  commandWorks: (command, args) => {
    const result = spawnSync(command, [...args], { stdio: 'ignore', timeout: 15_000 });
    return result.status === 0;
  },
  home: homedir(),
};

export function osName(platform: NodeJS.Platform): string {
  if (platform === 'win32') return 'windows';
  if (platform === 'darwin') return 'macos';
  return platform;
}

/** ANDROID_HOME, then ANDROID_SDK_ROOT, then the Android Studio default location for the OS. */
export function findAndroidSdk(probe: HostProbe): string | undefined {
  const candidates = [probe.env.ANDROID_HOME, probe.env.ANDROID_SDK_ROOT];
  if (probe.platform === 'win32') {
    if (probe.env.LOCALAPPDATA) candidates.push(join(probe.env.LOCALAPPDATA, 'Android', 'Sdk'));
  } else if (probe.platform === 'darwin') {
    candidates.push(join(probe.home, 'Library', 'Android', 'sdk'));
  } else {
    candidates.push(join(probe.home, 'Android', 'Sdk'));
  }
  return candidates.find((c): c is string => typeof c === 'string' && c !== '' && probe.exists(c));
}

export function detectHost(probe: HostProbe = defaultProbe): HostDetails {
  const iosAvailable = probe.platform === 'darwin' && probe.commandWorks('xcrun', ['--version']);
  const androidSdk = findAndroidSdk(probe);
  return {
    os: osName(probe.platform),
    iosAvailable,
    androidAvailable: androidSdk !== undefined,
    ...(androidSdk ? { androidSdk } : {}),
  };
}
