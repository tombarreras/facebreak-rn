import { join } from 'node:path';

import type { HostProbe } from '../host.ts';
import { detectHost, findAndroidSdk } from '../host.ts';
import type { CommandResult } from '../run-command.ts';
import { result } from '../test-support/fake-context.ts';
import type { Runner } from './android.ts';
import { AndroidDevice, BOOT_TIMEOUT_MS, DeviceStepError, IDLE_POLL_MS, IDLE_TIMEOUT_MS, PACKAGE_SERVICE_TIMEOUT_MS, parseAdbDevices, resolveJavaHome, RETRY_SETTLE_MS, sdkTool } from './android.ts';

function probe(partial: Partial<HostProbe> & { existing?: string[] }): HostProbe {
  const existing = new Set(partial.existing ?? []);
  return {
    platform: 'win32',
    env: {},
    home: 'C:\\Users\\dev',
    exists: (p) => existing.has(p),
    commandWorks: () => false,
    ...partial,
  };
}

describe('Android SDK and Java lookup (research A-19)', () => {
  it('prefers ANDROID_HOME', () => {
    expect(findAndroidSdk(probe({ env: { ANDROID_HOME: 'D:\\sdk' }, existing: ['D:\\sdk'] }))).toBe('D:\\sdk');
  });

  it('falls back to %LOCALAPPDATA%\\Android\\Sdk on Windows', () => {
    const sdk = join('C:\\Users\\dev\\AppData\\Local', 'Android', 'Sdk');
    expect(findAndroidSdk(probe({ env: { LOCALAPPDATA: 'C:\\Users\\dev\\AppData\\Local' }, existing: [sdk] }))).toBe(sdk);
  });

  it('ignores an ANDROID_HOME that does not exist and reports no SDK when nothing is found', () => {
    expect(findAndroidSdk(probe({ env: { ANDROID_HOME: 'D:\\gone' } }))).toBeUndefined();
    expect(detectHost(probe({})).androidAvailable).toBe(false);
  });

  it('reports iOS available only on macOS with xcrun', () => {
    expect(detectHost(probe({ platform: 'darwin', commandWorks: () => true })).iosAvailable).toBe(true);
    expect(detectHost(probe({ platform: 'darwin', commandWorks: () => false })).iosAvailable).toBe(false);
    expect(detectHost(probe({ platform: 'win32', commandWorks: () => true })).iosAvailable).toBe(false);
    expect(detectHost(probe({ platform: 'win32' })).os).toBe('windows');
  });

  it('uses JAVA_HOME, and falls back to the Android Studio JBR', () => {
    expect(resolveJavaHome(probe({ env: { JAVA_HOME: 'D:\\jdk17' }, existing: ['D:\\jdk17'] }))).toBe('D:\\jdk17');
    const jbr = join('C:\\Program Files', 'Android', 'Android Studio', 'jbr');
    expect(resolveJavaHome(probe({ env: { ProgramFiles: 'C:\\Program Files' }, existing: [jbr] }))).toBe(jbr);
    expect(resolveJavaHome(probe({ platform: 'linux' }))).toBeUndefined();
  });

  it('finds adb and the emulator inside the SDK', () => {
    expect(sdkTool('/sdk', 'linux', 'adb')).toBe(join('/sdk', 'platform-tools', 'adb'));
    expect(sdkTool('C:\\sdk', 'win32', 'emulator')).toBe(join('C:\\sdk', 'emulator', 'emulator.exe'));
  });
});

describe('parseAdbDevices', () => {
  it('returns the online serials only', () => {
    expect(parseAdbDevices('List of devices attached\nemulator-5554\tdevice\nR58M\toffline\nabc\tunauthorized\n\n')).toEqual([
      'emulator-5554',
    ]);
  });
});

describe('AndroidDevice', () => {
  function device(answer: (args: readonly string[]) => Partial<CommandResult>, clock = { t: 0 }) {
    const calls: string[][] = [];
    const started: string[][] = [];
    const run: Runner = (_command, args) => {
      calls.push([...args]);
      return Promise.resolve(result(answer(args)));
    };
    const d = new AndroidDevice({
      sdk: '/sdk',
      platform: 'linux',
      run,
      startDetached: (_c, args) => started.push([...args]),
      sleep: (ms) => {
        clock.t += ms;
        return Promise.resolve();
      },
      now: () => clock.t,
    });
    return { d, calls, started };
  }

  it('waits until the 1-minute load average is below the core count, polling every 10 s (010 A-39)', async () => {
    const loads = ['6.10 4.00 2.00 3/900 1234', '4.50 4.00 2.00 3/900 1234', '3.20 3.90 2.00 3/900 1234'];
    const clock = { t: 0 };
    const { d } = device((args) => (args.includes('nproc') ? { output: '4\n' } : args.includes('/proc/loadavg') ? { output: `${loads.shift() ?? '0.5 0 0 1/1 1'}\n` } : {}), clock);
    const readings = await d.waitForIdle();
    expect(readings).toEqual([6.1, 4.5, 3.2]);
    expect(clock.t).toBe(2 * IDLE_POLL_MS);
  });

  it('stops waiting for idle after IDLE_TIMEOUT_MS, and at once when the load is unreadable', async () => {
    const clock = { t: 0 };
    const { d } = device((args) => (args.includes('nproc') ? { output: '2\n' } : { output: '9.00 9.00 9.00 9/900 1\n' }), clock);
    await d.waitForIdle();
    expect(clock.t).toBeGreaterThanOrEqual(IDLE_TIMEOUT_MS);
    const unreadable = device(() => ({ exitCode: 1 }));
    await expect(unreadable.d.waitForIdle()).resolves.toEqual([]);
  });

  it('uses an online device without booting the emulator', async () => {
    const { d, started } = device(() => ({ output: 'List of devices attached\nemulator-5554\tdevice\n' }));
    await expect(d.ensureDevice('Pixel')).resolves.toBe('emulator-5554');
    expect(started).toEqual([]);
  });

  it('waits for the package service on an online device before returning (run 49825990963)', async () => {
    let pm = 0;
    const { d, calls } = device((args) => {
      if (args.includes('devices')) return { output: 'List of devices attached\nemulator-5554\tdevice\n' };
      if (args.includes('pm')) return ++pm < 3 ? { exitCode: 20, output: "cmd: Can't find service: package" } : { output: 'package:/system/framework/framework-res.apk\n' };
      return {};
    });
    await expect(d.ensureDevice(undefined)).resolves.toBe('emulator-5554');
    expect(pm).toBe(3);
    expect(calls.filter((c) => c.includes('pm'))[0]).toEqual(['-s', 'emulator-5554', 'shell', 'pm', 'path', 'android']);
  });

  it('gives up waiting for the package service after 2 minutes without failing the step itself', async () => {
    const clock = { t: 0 };
    const { d } = device((args) => (args.includes('devices') ? { output: 'List of devices attached\nemulator-5554\tdevice\n' } : { exitCode: 20 }), clock);
    await expect(d.ensureDevice(undefined)).resolves.toBe('emulator-5554');
    expect(clock.t).toBeGreaterThanOrEqual(PACKAGE_SERVICE_TIMEOUT_MS);
  });

  it('waits for the package service before retrying an install that could not find it', async () => {
    let installs = 0;
    const missing = "adb: failed to install app.apk: cmd: Can't find service: package";
    const { d, calls } = device((args) => {
      if (args.includes('install')) return ++installs === 1 ? { exitCode: 1, output: missing, tail: missing } : {};
      if (args.includes('pm')) return { output: 'package:/system/framework/framework-res.apk\n' };
      return {};
    });
    await expect(d.install(__filename)).resolves.toBeUndefined();
    expect(calls.map((c) => (c.includes('install') ? 'install' : c.includes('pm') ? 'pm' : 'other'))).toEqual(['install', 'pm', 'install']);
  });

  it('recovers before a flow retry: waits for the device online, the package service, then settles (010 A-38)', async () => {
    let listings = 0;
    const clock = { t: 0 };
    const { d, calls } = device((args) => {
      if (args.includes('devices')) return { output: ++listings < 3 ? 'List of devices attached\nemulator-5554\toffline\n' : 'List of devices attached\nemulator-5554\tdevice\n' };
      if (args.includes('pm')) return { output: 'package:/system/framework/framework-res.apk\n' };
      return {};
    }, clock);
    d.serial = 'emulator-5554';
    await d.recover();
    expect(listings).toBe(3);
    expect(calls.some((c) => c.includes('pm'))).toBe(true);
    expect(clock.t).toBeGreaterThanOrEqual(2 * 5_000 + RETRY_SETTLE_MS);
  });

  it('boots FACEBREAK_AVD when no device is online and waits for sys.boot_completed', async () => {
    let polls = 0;
    const { d, started } = device((args) => {
      if (args.includes('devices')) {
        polls += 1;
        return { output: polls > 2 ? 'List of devices attached\nemulator-5554\tdevice\n' : 'List of devices attached\n' };
      }
      if (args.includes('sys.boot_completed')) return { output: polls > 3 ? '1\n' : '\n' };
      return {};
    });
    await expect(d.ensureDevice('Pixel_10a')).resolves.toBe('emulator-5554');
    expect(started[0]).toEqual(expect.arrayContaining(['-avd', 'Pixel_10a']));
  });

  it('fails the emulator boot after 5 minutes, naming the step', async () => {
    const clock = { t: 0 };
    const { d } = device(() => ({ output: 'List of devices attached\n' }), clock);
    await expect(d.ensureDevice('Pixel_10a')).rejects.toThrow(/emulator boot: AVD Pixel_10a did not finish booting within 5m/);
    expect(clock.t).toBeGreaterThanOrEqual(BOOT_TIMEOUT_MS);
  });

  it('fails with a clear step when no device is online and no AVD is named', async () => {
    const { d } = device(() => ({ output: 'List of devices attached\n' }));
    await expect(d.ensureDevice(undefined)).rejects.toThrow(DeviceStepError);
    await expect(d.ensureDevice(undefined)).rejects.toThrow(/FACEBREAK_AVD/);
  });

  it('installs with a 2-minute timeout and names the install step when it times out', async () => {
    const timeouts: (number | undefined)[] = [];
    const d = new AndroidDevice({
      sdk: '/sdk',
      platform: 'linux',
      run: (_c, _a, options) => {
        timeouts.push(options?.timeoutMs);
        return Promise.resolve(result({ exitCode: null, timedOut: true }));
      },
    });
    await expect(d.install(__filename)).rejects.toThrow(/install: timed out after 2m/);
    expect(timeouts).toEqual([2 * 60_000]);
  });

  it('reports a failed install with adb output', async () => {
    const { d } = device(() => ({ exitCode: 1, output: 'Failure [INSTALL_FAILED_INSUFFICIENT_STORAGE]', tail: 'Failure [INSTALL_FAILED_INSUFFICIENT_STORAGE]' }));
    await expect(d.install(__filename)).rejects.toThrow(/install: Failure \[INSTALL_FAILED_INSUFFICIENT_STORAGE\]/);
  });

  it('retries an install once after an adb transport glitch, but not after a real rejection', async () => {
    let calls = 0;
    const glitch = 'adb: failed to install app.apk: cmd: Failure calling service package: Broken pipe (32)';
    const { d } = device((args) => {
      if (!args.includes('install')) return { output: 'package:/system/framework/framework-res.apk\n' };
      return ++calls === 1 ? { exitCode: 1, output: glitch, tail: glitch } : {};
    });
    await expect(d.install(__filename)).resolves.toBeUndefined();
    expect(calls).toBe(2);

    let rejected = 0;
    const storage = 'Failure [INSTALL_FAILED_INSUFFICIENT_STORAGE]';
    const { d: d2 } = device(() => (++rejected > 0 ? { exitCode: 1, output: storage, tail: storage } : {}));
    await expect(d2.install(__filename)).rejects.toThrow(/INSUFFICIENT_STORAGE/);
    expect(rejected).toBe(1);
  });

  it('launches with intent extras and reads app files with run-as', async () => {
    const { d, calls } = device((args) => (args.includes('cat') ? { output: '{"ok":true}' } : {}));
    d.serial = 'emulator-5554';
    await d.launch('com.thomasjbarrerasconsulting.faces.test', { mode: 'golden' });
    expect(calls.find((c) => c.includes('start'))).toEqual(
      expect.arrayContaining(['-s', 'emulator-5554', 'com.thomasjbarrerasconsulting.faces.test/.MainActivity', '--es', 'mode', 'golden']),
    );
    await expect(d.readAppFile('com.thomasjbarrerasconsulting.faces.test', 'files/golden-results.json')).resolves.toBe('{"ok":true}');
    expect(calls.at(-1)).toEqual(['-s', 'emulator-5554', 'exec-out', 'run-as', 'com.thomasjbarrerasconsulting.faces.test', 'cat', 'files/golden-results.json']);
  });

  it.each([
    [0, 'run-as: package not debuggable: com.thomasjbarrerasconsulting.faces.test'],
    [1, 'run-as: package not debuggable: com.thomasjbarrerasconsulting.faces.test'],
  ])('fails fast, naming the step, when run-as refuses a non-debuggable package (exit %i)', async (exitCode, output) => {
    const { d } = device(() => ({ exitCode, output }));
    await expect(d.readAppFile('com.thomasjbarrerasconsulting.faces.test', 'files/golden-results.json')).rejects.toThrow(
      /^read app file: run-as: package not debuggable.*debuggable for adb run-as/,
    );
    await expect(d.removeAppFile('com.thomasjbarrerasconsulting.faces.test', 'files/golden-results.json')).rejects.toThrow(/^clear app file: run-as: package not debuggable/);
  });

  it('clears an app file with run-as rm -f', async () => {
    const { d, calls } = device(() => ({}));
    await d.removeAppFile('pkg', 'files/x');
    expect(calls.at(-1)).toEqual(['shell', 'run-as', 'pkg', 'rm', '-f', 'files/x']);
  });

  it('returns undefined for a missing app file', async () => {
    const { d } = device(() => ({ exitCode: 1, output: 'cat: files/x: No such file or directory' }));
    await expect(d.readAppFile('pkg', 'files/x')).resolves.toBeUndefined();
  });
});
