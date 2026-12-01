// CI only (ios job): start booting the simulator the harness will pick, without waiting, so the boot
// overlaps the iOS build. On slow macOS runners the boot alone has passed the harness's 5-minute boot
// limit (PR #6, 2026-12-01). The harness picks a Booted simulator first (pickSimulator) and then waits
// on `simctl bootstatus`, so it reuses this one. A failure here only warns: the harness boots as before.
import { execFileSync } from 'node:child_process';

import { pickSimulator } from '../verify/device/ios.ts';

export function prebootArgs(listJson: string, preferredName?: string): string[] | undefined {
  const device = pickSimulator(listJson, preferredName);
  if (!device || device.state === 'Booted') return undefined;
  return ['simctl', 'boot', device.udid];
}

function main(): void {
  try {
    const list = execFileSync('xcrun', ['simctl', 'list', 'devices', 'available', '-j'], { encoding: 'utf8' });
    const args = prebootArgs(list, process.env.FACEBREAK_SIMULATOR);
    if (!args) {
      console.log('preboot: a simulator is already booted, or none is available; nothing to do');
      return;
    }
    execFileSync('xcrun', args, { stdio: 'inherit' });
    console.log(`preboot: booting ${args[2] ?? ''} in the background`);
  } catch (error) {
    console.log(`::warning title=ios::simulator preboot failed (the harness boots it instead): ${error instanceof Error ? error.message : String(error)}`);
  }
}

if (import.meta.main) main();
