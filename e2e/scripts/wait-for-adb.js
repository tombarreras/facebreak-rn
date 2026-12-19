// Host-side pause for live-offline.yaml (004 research A-CI-4). On the CI emulator, switching airplane
// mode on can drop adbd's host connection for a moment; the next Maestro command then fails with
// "device offline". This script runs in Maestro's JavaScript engine on the host and never touches
// the device, so it gives adb time to reconnect before the relaunch.
const end = Date.now() + 5000;
while (Date.now() < end) {
  // busy wait: Maestro scripts have no sleep
}
