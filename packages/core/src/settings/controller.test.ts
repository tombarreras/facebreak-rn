import { describe, expect, it, jest } from '@jest/globals';

import { SettingsController } from './controller.ts';
import { DEFAULT_SETTINGS } from './definitions.ts';

function writer(fail = false) {
  const writes: { key: string; value: string }[] = [];
  return {
    writes,
    write: jest.fn((key: string, value: string) => {
      writes.push({ key, value });
      return fail ? Promise.reject(new Error('disk full')) : Promise.resolve();
    }),
  };
}

describe('SettingsController (data-model.md § SettingsController)', () => {
  it('applies the load rules', () => {
    const controller = new SettingsController({ 'settings.boxColor': 'red', 'settings.fontSize': 'bogus' }, writer());
    expect(controller.values()).toEqual({ ...DEFAULT_SETTINGS, boxColor: 'red' });
    expect(controller.get().boxColor).toBe('#FF0000');
    expect(controller.get().fontScale).toBe(1);
  });

  it('set updates values() and get(), fires listeners once synchronously and writes once', () => {
    const w = writer();
    const controller = new SettingsController({}, w);
    const listener = jest.fn(() => {
      expect(controller.get().boxColor).toBe('#FF0000');
    });
    controller.subscribe(listener);
    controller.set('boxColor', 'red');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(controller.values().boxColor).toBe('red');
    expect(w.writes).toEqual([{ key: 'settings.boxColor', value: 'red' }]);
    controller.set('boxLineWidth', 7.5);
    controller.set('inAppReview', false);
    expect(w.writes.slice(1)).toEqual([
      { key: 'settings.boxLineWidth', value: '7.5' },
      { key: 'settings.inAppReview', value: 'off' },
    ]);
    expect(controller.get().boxWidthPt).toBe(7.5);
  });

  it('the same value writes nothing and fires nothing (A-10)', () => {
    const w = writer();
    const controller = new SettingsController({ 'settings.analysisTime': '10' }, w);
    const listener = jest.fn();
    controller.subscribe(listener);
    controller.set('analysisTime', 10);
    controller.set('boxColor', 'green');
    expect(listener).not.toHaveBeenCalled();
    expect(w.write).not.toHaveBeenCalled();
  });

  it('a rejected write keeps the new value (A-8)', async () => {
    const controller = new SettingsController({}, writer(true));
    controller.set('fontColor', 'yellow');
    await Promise.resolve();
    expect(controller.values().fontColor).toBe('yellow');
  });

  it('a writer that throws synchronously keeps the new value', () => {
    const controller = new SettingsController(
      {},
      {
        write: () => {
          throw new Error('sync');
        },
      },
    );
    controller.set('fontColor', 'cyan');
    expect(controller.values().fontColor).toBe('cyan');
  });

  it('throws RangeError for a value that bypassed parsing, and changes nothing', () => {
    const w = writer();
    const controller = new SettingsController({}, w);
    expect(() => controller.set('boxLineWidth', 50)).toThrow(RangeError);
    expect(() => controller.set('boxLineWidth', 7.55)).toThrow(RangeError);
    expect(() => controller.set('boxColor', 'purple' as never)).toThrow(RangeError);
    expect(controller.values()).toEqual(DEFAULT_SETTINGS);
    expect(w.write).not.toHaveBeenCalled();
  });

  it('unsubscribe stops the events', () => {
    const controller = new SettingsController({}, writer());
    const listener = jest.fn();
    const off = controller.subscribe(listener);
    controller.set('fontSize', 'large');
    off();
    controller.set('fontSize', 'small');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('get() is cached until a change', () => {
    const controller = new SettingsController({}, writer());
    const first = controller.get();
    expect(controller.get()).toBe(first);
    controller.set('performanceMode', 'accurate');
    const second = controller.get();
    expect(second).not.toBe(first);
    expect(second.performanceMode).toBe('accurate');
    expect(controller.get()).toBe(second);
  });
});
