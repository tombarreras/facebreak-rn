import { prebootArgs } from './preboot-ios-simulator.ts';

const list = (devices: Record<string, { udid: string; name: string; state: string }[]>) => JSON.stringify({ devices });

describe('preboot-ios-simulator', () => {
  it('boots the simulator the harness would pick: the first iPhone on the newest iOS runtime', () => {
    const json = list({
      'com.apple.CoreSimulator.SimRuntime.iOS-26-4': [{ udid: 'OLD', name: 'iPhone 17 Pro', state: 'Shutdown' }],
      'com.apple.CoreSimulator.SimRuntime.iOS-26-5': [
        { udid: 'IPAD', name: 'iPad Pro', state: 'Shutdown' },
        { udid: 'NEW', name: 'iPhone 17 Pro', state: 'Shutdown' },
      ],
    });
    expect(prebootArgs(json)).toEqual(['simctl', 'boot', 'NEW']);
  });

  it('honours FACEBREAK_SIMULATOR like the harness', () => {
    const json = list({ 'iOS-26-5': [{ udid: 'A', name: 'iPhone 17 Pro', state: 'Shutdown' }, { udid: 'B', name: 'iPhone Air', state: 'Shutdown' }] });
    expect(prebootArgs(json, 'iPhone Air')).toEqual(['simctl', 'boot', 'B']);
  });

  it('does nothing when a simulator is already booted (the harness reuses it)', () => {
    const json = list({ 'iOS-26-5': [{ udid: 'A', name: 'iPhone 17 Pro', state: 'Booted' }] });
    expect(prebootArgs(json)).toBeUndefined();
  });
});
