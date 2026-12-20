// The still screen (004 contracts/still-screen.md; tasks T047, T057, T067, T074) with React Native
// Testing Library, the still-image module mock, a fake file system and fake ports.
import type { LiveSettings, SettingsSource, ShareRequest, ShareSnapshot, ShareTarget } from '@facebreak/core';
import { CATALOGUE, DEFAULT_LIVE_SETTINGS, EN, findClassifier, frameBoxToView, messagesFor } from '@facebreak/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { AccessibilityInfo, BackHandler, PixelRatio, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import type { ReactElement } from 'react';

import type { ShareScriptStep } from '../../adapters/launch-args';
import type { ShareComposer } from '../../adapters/share/share-composer';
import { countShareFiles, SHARE_FILES } from '../../adapters/share/share-files';
import { FAKE_CACHE_ROOT, fakeFs } from '../../adapters/still/fake-file-system';
import { createShareTestSetup } from '../../testing/recording-share-target';
import { InteractionCounter } from '../app-services';
import { createShareServices } from '../share/share-services';
import type { ShareEnvironment } from '../share/share-environment';
import { lostPremium } from '../premium/test-support/premium-fixture';
import { StillScreen } from './StillScreen';
import { FACE, mock, pickedImage, settle, stillHarness, VIEW } from './test-support/still-env';
import type { StillHarness } from './test-support/still-env';

jest.mock('expo-file-system', () => jest.requireActual<typeof import('../../adapters/still/fake-file-system')>('../../adapters/still/fake-file-system').fakeExpoFileSystem());
jest.mock('@expo/vector-icons/MaterialIcons', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return function Icon({ name }: { name: string }) {
    return <Text testID={`icon-${name}`}>{name}</Text>;
  };
});

const ui = (element: ReactElement) => <GestureHandlerRootView>{element}</GestureHandlerRootView>;

const layout = async () => {
  await fireEvent(screen.getByTestId('still-image-area'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, ...VIEW } } });
  await settle();
};

async function openWith(h: StillHarness, onExit = jest.fn(), source: 'library' | 'camera' = 'library') {
  await render(ui(<StillScreen controller={h.controller} source={source} onExit={onExit} />));
  await settle();
  await layout();
  await h.respond({ type: 'image', uri: pickedImage(1), origin: 'library' });
  await settle();
  return onExit;
}

let announce: jest.SpyInstance;

beforeEach(() => {
  fakeFs.reset();
  mock.resetStillImageMock();
  jest.clearAllMocks();
  jest.spyOn(PixelRatio, 'get').mockReturnValue(1);
  announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

// 008 US1, FR-033: the still result and bar labels in Japanese.
describe('StillScreen in Japanese (008 T040)', () => {
  it('shows the ja age line and bottom-bar labels', async () => {
    const ja = messagesFor('ja');
    const h = stillHarness({ messages: ja, locale: 'ja' });
    await openWith(h);
    expect(screen.getByTestId('still-result')).toHaveTextContent(ja('result.age.single', { age: 35 }));
    expect(screen.getByTestId('bar-gallery').props.accessibilityLabel).toBe(ja('bar.gallery'));
    expect(ja('bar.gallery')).toBe('ギャラリーから画像を選択');
    expect(screen.getByTestId('bar-take-picture').props.accessibilityLabel).toBe(ja('bar.takePicture'));
  });
});

describe('StillScreen (part 1, US1)', () => {
  it('lays out the image, box, result and the bottom bar in FR-008 order with labels', async () => {
    const h = stillHarness();
    await openWith(h);
    expect(screen.getByTestId('still-screen')).toBeTruthy();
    expect(screen.getByTestId('still-image')).toBeTruthy();
    expect(screen.getByTestId('still-face-box')).toBeTruthy();
    expect(screen.getByTestId('still-result')).toHaveTextContent(/Apparent age: 35/);
    expect(screen.getByTestId('still-result').props.accessibilityLabel).toMatch(/^Age\. Apparent age: 35/);
    const ids = ['bar-live', 'bar-gallery', 'bar-take-picture', 'classifier-picker'];
    const all = screen.getAllByTestId(/^(bar-live|bar-gallery|bar-take-picture|classifier-picker)$/).map((n) => n.props.testID as string);
    expect(all).toEqual(ids);
    expect(screen.getByTestId('bar-live').props.accessibilityLabel).toBe(EN('bar.live'));
    expect(screen.getByTestId('bar-gallery').props.accessibilityLabel).toBe(EN('bar.gallery'));
    expect(screen.getByTestId('bar-take-picture').props.accessibilityLabel).toBe(EN('bar.takePicture'));
    expect(screen.queryByTestId('bar-share')).toBeNull();
    // The image is laid out fit-centred: 600x800 in 300x400 → 300x400 at (0, 0).
    expect(h.acquire).toHaveBeenCalledWith({ kind: 'library', saveToLibrary: false });
  });

  it('places the box with frameBoxToView (the frame is the view at pixel ratio 1)', async () => {
    const h = stillHarness();
    await openWith(h);
    const outcome = h.controller.store.getState().outcome;
    expect(outcome?.type).toBe('face');
    if (outcome?.type !== 'face') return;
    // The drawn box is the crop rectangle of the detected face (002), larger than FACE.
    expect(outcome.box.left).toBeLessThan(FACE.left);
    const expected = frameBoxToView(outcome.box, { frameWidth: outcome.frameSize.width, frameHeight: outcome.frameSize.height }, VIEW);
    const style = StyleSheet.flatten((screen.getByTestId('still-face-box').props as { style: StyleProp<ViewStyle> }).style);
    expect(style).toMatchObject({ left: expected?.left, top: expected?.top });
  });

  it('announces the applied outcome once (FR-026)', async () => {
    const h = stillHarness();
    await openWith(h);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith(expect.stringMatching(/^Age\. Apparent age/), { queue: true });
  });

  it('no face: still-no-face text and no box (FR-012)', async () => {
    const h = stillHarness();
    h.detect.mockResolvedValue([]);
    await openWith(h);
    expect(screen.getByTestId('still-no-face')).toHaveTextContent(EN('still.noFace'));
    expect(screen.queryByTestId('still-face-box')).toBeNull();
    expect(screen.queryByTestId('still-result')).toBeNull();
  });

  it('a failed run: analysis unavailable with a retry that classifies again (FR-027)', async () => {
    const h = stillHarness();
    h.detect.mockRejectedValueOnce(new Error('detector'));
    await openWith(h);
    expect(screen.getByTestId('still-analysis-unavailable')).toHaveTextContent(EN('analysis.unavailable'));
    expect(screen.queryByTestId('still-face-box')).toBeNull();
    await act(async () => fireEvent.press(screen.getByTestId('still-analysis-retry')));
    await settle();
    expect(screen.queryByTestId('still-analysis-unavailable')).toBeNull();
    expect(screen.getByTestId('still-result')).toBeTruthy();
  });

  it('cancel with no image goes back to live; with an image it keeps everything (US1 AC3, AC4)', async () => {
    const h = stillHarness();
    const onExit = jest.fn();
    await render(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} />));
    await settle();
    await h.respond({ type: 'cancel' });
    expect(onExit).toHaveBeenCalledTimes(1);

    const h2 = stillHarness();
    const exit2 = await openWith(h2);
    const before = h2.controller.appliedSeq;
    await act(async () => fireEvent.press(screen.getByTestId('bar-gallery')));
    await h2.respond({ type: 'cancel' });
    expect(exit2).not.toHaveBeenCalled();
    expect(h2.controller.appliedSeq).toBe(before);
    expect(screen.getByTestId('still-result')).toBeTruthy();
  });

  it('a picked image replaces the old one: its copy is deleted and the picker copy too (FR-022)', async () => {
    const h = stillHarness();
    await openWith(h);
    expect(fakeFs.files.has(`${FAKE_CACHE_ROOT}still/1.jpg`) || mock.writtenImages.has(`${FAKE_CACHE_ROOT}still/1.jpg`)).toBe(true);
    expect(fakeFs.files.has(`${FAKE_CACHE_ROOT}ImagePicker/picked-1.png`)).toBe(false);
    await act(async () => fireEvent.press(screen.getByTestId('bar-gallery')));
    await h.respond({ type: 'image', uri: pickedImage(2), origin: 'library' });
    await settle();
    expect(fakeFs.deleted).toContain(`${FAKE_CACHE_ROOT}ImagePicker/picked-2.png`);
    expect(mock.openHandleCount()).toBe(1);
  });

  it('an unopenable image with nothing loaded: centred panel with OK, then back to live (A-25)', async () => {
    const h = stillHarness();
    const onExit = jest.fn();
    await render(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} />));
    await settle();
    await layout();
    mock.fakeFiles.set(`${FAKE_CACHE_ROOT}ImagePicker/bad.jpg`, new Uint8Array([0xff, 0xd8, 0]));
    await h.respond({ type: 'image', uri: `${FAKE_CACHE_ROOT}ImagePicker/bad.jpg`, origin: 'library' });
    await settle();
    expect(screen.getByTestId('still-open-failed')).toHaveTextContent(EN('still.openFailed'), { exact: false });
    await act(async () => fireEvent.press(screen.getByTestId('still-open-failed-ok')));
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it('an unopenable image over a kept one: a dismissible banner, the image kept (FR-007)', async () => {
    const h = stillHarness();
    await openWith(h);
    await act(async () => fireEvent.press(screen.getByTestId('bar-gallery')));
    mock.fakeFiles.set(`${FAKE_CACHE_ROOT}ImagePicker/bad.jpg`, new Uint8Array([0xff, 0xd8, 0]));
    await h.respond({ type: 'image', uri: `${FAKE_CACHE_ROOT}ImagePicker/bad.jpg`, origin: 'library' });
    await settle();
    expect(screen.getByTestId('still-open-failed')).toBeTruthy();
    expect(screen.queryByTestId('still-open-failed-ok')).toBeNull();
    expect(screen.getByTestId('still-image')).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByTestId('still-open-failed')));
    expect(screen.queryByTestId('still-open-failed')).toBeNull();
  });

  it('loading shows progress with Cancel while the image is prepared (A-11)', async () => {
    const h = stillHarness();
    let release: () => void = () => undefined;
    mock.prepareImage.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ width: 10, height: 10 });
        }),
    );
    const onExit = jest.fn();
    await render(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} />));
    await settle();
    await h.respond({ type: 'image', uri: pickedImage(1), origin: 'library' });
    expect(screen.getByTestId('still-loading')).toHaveTextContent(EN('still.loading'), { exact: false });
    await act(async () => fireEvent.press(screen.getByTestId('still-loading-cancel')));
    expect(onExit).toHaveBeenCalledTimes(1);
    await act(async () => {
      release();
      await Promise.resolve();
    });
    await settle();
    expect(h.controller.store.getState().image).toBeNull();
  });

  // Spec Edge Cases, A-11 (review finding): an iCloud-only photo is downloaded after the picker
  // closes and before it answers; progress with Cancel shows for that wait too.
  it('loading shows progress with Cancel while the picker has not answered (cloud fetch)', async () => {
    const h = stillHarness();
    const onExit = jest.fn();
    await render(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} />));
    await settle();
    expect(h.acquire).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('still-loading')).toHaveTextContent(EN('still.loading'), { exact: false });
    await act(async () => fireEvent.press(screen.getByTestId('still-loading-cancel')));
    expect(onExit).toHaveBeenCalledTimes(1);
    // The late answer's copy is deleted and never shown.
    const late = pickedImage(1);
    await h.respond({ type: 'image', uri: late, origin: 'library' });
    await settle();
    expect(fakeFs.deleted).toContain(late);
    expect(h.controller.store.getState().image).toBeNull();
  });

  it('bar-live closes the image and goes back to live (FR-009, FR-022)', async () => {
    const h = stillHarness();
    const onExit = await openWith(h);
    await act(async () => fireEvent.press(screen.getByTestId('bar-live')));
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(fakeFs.deleted).toContain(`${FAKE_CACHE_ROOT}still/1.jpg`);
    await settle();
    expect(mock.openHandleCount()).toBe(0);
  });

  it('Android back is Live', async () => {
    const h2 = stillHarness();
    const listeners: (() => boolean | null | undefined)[] = [];
    // Replaced by hand (not spied): restoring a spy on the RN Jest mock leaves it undefined.
    const original = BackHandler.addEventListener.bind(BackHandler);
    BackHandler.addEventListener = ((_event: string, listener: () => boolean | null | undefined) => {
      listeners.push(listener);
      return { remove: () => undefined };
    }) as typeof BackHandler.addEventListener;
    try {
      const exit2 = await openWith(h2);
      await act(async () => {
        listeners.at(-1)?.();
        await Promise.resolve();
      });
      expect(exit2).toHaveBeenCalledTimes(1);
    } finally {
      BackHandler.addEventListener = original;
    }
  });

  it('Android back is not taken while a screen is pushed over the still route (T093)', async () => {
    const h = stillHarness();
    const onExit = jest.fn();
    const active = new Set<() => boolean | null | undefined>();
    // Replaced by hand (not spied): restoring a spy on the RN Jest mock leaves it undefined.
    const original = BackHandler.addEventListener.bind(BackHandler);
    BackHandler.addEventListener = ((_event: string, listener: () => boolean | null | undefined) => {
      active.add(listener);
      return {
        remove: () => {
          active.delete(listener);
        },
      };
    }) as typeof BackHandler.addEventListener;
    const pressBack = async () => {
      let consumed = false;
      await act(async () => {
        for (const listener of [...active]) consumed = Boolean(listener()) || consumed;
        await Promise.resolve();
      });
      return consumed;
    };
    try {
      const view = await render(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} />));
      await settle();
      await layout();
      await h.respond({ type: 'image', uri: pickedImage(1), origin: 'library' });
      await settle();
      await view.rerender(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} focused={false} />));
      expect(await pressBack()).toBe(false);
      expect(onExit).not.toHaveBeenCalled();
      await view.rerender(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} focused />));
      expect(await pressBack()).toBe(true);
      expect(onExit).toHaveBeenCalledTimes(1);
    } finally {
      BackHandler.addEventListener = original;
    }
  });

  it('a route removal without bar-live (iOS swipe back) is live-tapped; the next visit acquires afresh (FR-009, FR-022)', async () => {
    const h = stillHarness();
    const removal: (() => void)[] = [];
    const subscribeRemoval = jest.fn((onRemoved: () => void) => {
      removal.push(onRemoved);
      return () => {
        removal.splice(removal.indexOf(onRemoved), 1);
      };
    });
    const onExit = jest.fn();
    const dispatch = jest.spyOn(h.controller, 'dispatch');
    const view = await render(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} subscribeRemoval={subscribeRemoval} />));
    await settle();
    await layout();
    await h.respond({ type: 'image', uri: pickedImage(1), origin: 'library' });
    await settle();
    expect(h.controller.store.getState().image).not.toBeNull();
    expect(mock.openHandleCount()).toBe(1);
    expect(removal).toHaveLength(1);

    await act(async () => {
      removal[0]?.();
      await Promise.resolve();
    });
    expect(dispatch).toHaveBeenCalledWith({ type: 'live-tapped' });
    // The route is already going: no second navigation.
    expect(onExit).not.toHaveBeenCalled();
    expect(h.controller.store.getState().image).toBeNull();
    expect(fakeFs.deleted).toContain(`${FAKE_CACHE_ROOT}still/1.jpg`);
    await settle();
    expect(mock.openHandleCount()).toBe(0);
    await view.unmount();
    expect(removal).toHaveLength(0);

    // A later live Gallery push opens the picker instead of re-showing the old image.
    dispatch.mockClear();
    await render(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} subscribeRemoval={subscribeRemoval} />));
    await settle();
    expect(dispatch).toHaveBeenCalledWith({ type: 'acquire-requested', kind: 'library' });
    expect(h.acquire).toHaveBeenCalledTimes(2);
  });

  it('the removal that follows bar-live does nothing more', async () => {
    const h = stillHarness();
    let onRemoved: (() => void) | null = null;
    const onExit = jest.fn(() => onRemoved?.());
    const subscribeRemoval = (listener: () => void) => {
      onRemoved = listener;
      return () => {
        onRemoved = null;
      };
    };
    const dispatch = jest.spyOn(h.controller, 'dispatch');
    await render(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} subscribeRemoval={subscribeRemoval} />));
    await settle();
    await layout();
    await h.respond({ type: 'image', uri: pickedImage(1), origin: 'library' });
    await settle();
    dispatch.mockClear();
    await act(async () => fireEvent.press(screen.getByTestId('bar-live')));
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(dispatch.mock.calls.filter(([event]) => event.type === 'live-tapped')).toHaveLength(1);
    expect(fakeFs.deleted.filter((p) => p === `${FAKE_CACHE_ROOT}still/1.jpg`)).toHaveLength(1);
  });
});

describe('StillScreen (part 2, US2)', () => {
  it('Take Picture is hidden with no camera; Gallery still works (US2 AC4)', async () => {
    const h = stillHarness({ cameras: { front: false, back: false } });
    await openWith(h);
    expect(screen.queryByTestId('bar-take-picture')).toBeNull();
    expect(screen.getByTestId('bar-gallery')).toBeTruthy();
  });

  it('Take Picture with permission asks the capture UI (camera, never the library)', async () => {
    const h = stillHarness();
    await openWith(h);
    await act(async () => fireEvent.press(screen.getByTestId('bar-take-picture')));
    expect(h.acquire).toHaveBeenLastCalledWith({ kind: 'camera', saveToLibrary: false });
  });

  it('denied: 002 permission screen over the image; Close returns to the kept image and result (US2 AC5)', async () => {
    const h = stillHarness({ permission: { status: 'not-determined', answer: 'deny' }, previouslyRefused: true });
    await openWith(h);
    await act(async () => fireEvent.press(screen.getByTestId('bar-take-picture')));
    expect(screen.getByTestId('permission-denied')).toBeTruthy();
    expect(h.acquire).toHaveBeenCalledTimes(1);
    await act(async () => fireEvent.press(screen.getByTestId('still-permission-close')));
    expect(screen.queryByTestId('permission-denied')).toBeNull();
    expect(screen.getByTestId('still-result')).toBeTruthy();
  });

  it('granting from the overlay opens the capture UI', async () => {
    const h = stillHarness({ permission: { status: 'not-determined', answer: 'grant' } });
    await openWith(h);
    await act(async () => fireEvent.press(screen.getByTestId('bar-take-picture')));
    expect(screen.getByTestId('permission-explanation')).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByTestId('permission-continue')));
    await settle();
    expect(h.acquire).toHaveBeenLastCalledWith({ kind: 'camera', saveToLibrary: false });
  });
});

describe('StillScreen (part 3, US3 gestures)', () => {
  it('a pan hides the box, ends once with the moved viewport and classifies once (FR-015, FR-016)', async () => {
    const h = stillHarness();
    await openWith(h);
    const runs = h.detect.mock.calls.length;
    await act(async () => {
      fireGestureHandler(getByGestureTestId('still-pan'), [{ translationX: 0, translationY: 0, changeX: 0, changeY: 0 }, { translationX: 20, translationY: -10, changeX: 20, changeY: -10 }]);
      await Promise.resolve();
    });
    await settle();
    const state = h.controller.store.getState();
    expect(state.viewport).toEqual({ zoom: 1, panX: 20, panY: -10 });
    expect(h.detect.mock.calls.length).toBe(runs + 1);
    expect(state.gesture).toBe(false);
  });

  it('a pinch applies the damped step per event ratio', async () => {
    const h = stillHarness();
    await openWith(h);
    await act(async () => {
      fireGestureHandler(getByGestureTestId('still-pinch'), [{ scale: 1 }, { scale: 2 }, { scale: 4 }]);
      await Promise.resolve();
    });
    await settle();
    // 1 → 1 * (1 + 0.1 * (2 - 1)) = 1.1 → 1.1 * (1 + 0.1 * (2 - 1)) = 1.21
    expect(h.controller.store.getState().viewport.zoom).toBeCloseTo(1.21, 10);
  });
});

describe('StillScreen (part 4, US4)', () => {
  it('a classifier change re-classifies the shown image with the shared selection (FR-018)', async () => {
    const h = stillHarness();
    await openWith(h);
    await act(async () => {
      h.env.services.choose('gender');
      await Promise.resolve();
    });
    await settle();
    expect(h.controller.store.getState().classifierId).toBe('gender');
    expect(h.env.services.selection.selectedId).toBe('gender');
    expect(screen.getByTestId('still-result').props.accessibilityLabel).toMatch(/^Gender\./);
  });

  it('a locked classifier while free opens premium and leaves the still state untouched (A-18)', async () => {
    const h = stillHarness();
    await openWith(h);
    const before = h.controller.store.getState();
    const locked = CATALOGUE.find((c) => findClassifier(CATALOGUE, c.id) && h.env.services.entitlements.isLocked(c.id));
    expect(locked).toBeDefined();
    await act(async () => fireEvent.press(screen.getByTestId('classifier-picker')));
    await act(async () => fireEvent.press(screen.getByTestId(`classifier-option-${locked?.id ?? ''}`)));
    await settle();
    expect(h.openPremium).toHaveBeenCalledTimes(1);
    const after = h.controller.store.getState();
    expect(after.classifierId).toBe(before.classifierId);
    expect(after.outcome).toBe(before.outcome);
    expect(after.latestSeq).toBe(before.latestSeq);
  });

  it('regaining focus after Premium does not re-classify (US4 AC2)', async () => {
    const h = stillHarness();
    const onExit = jest.fn();
    const view = await render(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} />));
    await settle();
    await layout();
    await h.respond({ type: 'image', uri: pickedImage(1), origin: 'library' });
    await settle();
    const seq = h.controller.store.getState().latestSeq;
    await act(async () => {
      h.controller.dispatch({ type: 'opened', route: 'premium' });
      await Promise.resolve();
    });
    await view.rerender(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} focused={false} />));
    await view.rerender(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} focused />));
    await settle();
    expect(h.controller.store.getState().latestSeq).toBe(seq);
    await act(async () => {
      h.controller.dispatch({ type: 'opened', route: 'settings' });
      await Promise.resolve();
    });
    await view.rerender(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} focused={false} />));
    await view.rerender(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} focused />));
    await settle();
    expect(h.controller.store.getState().latestSeq).toBe(seq + 1);
  });

  // Review finding (US4 AC3, FR-010): after a return from Settings the overlay is drawn with the
  // current box colour, box width, text colour and font scale, not the ones read at first mount.
  it('a return from Settings redraws the box and text with the current settings (US4 AC3)', async () => {
    let current: LiveSettings = DEFAULT_LIVE_SETTINGS;
    const listeners = new Set<() => void>();
    const settings: SettingsSource = { get: () => current, subscribe: (l) => (listeners.add(l), () => listeners.delete(l)) };
    const h = stillHarness({ settings });
    const onExit = jest.fn();
    const view = await render(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} />));
    await settle();
    await layout();
    await h.respond({ type: 'image', uri: pickedImage(1), origin: 'library' });
    await settle();
    const boxLine = () => StyleSheet.flatten((screen.getByTestId('face-box-line').props as { style: StyleProp<ViewStyle> }).style);
    const resultLine = () => StyleSheet.flatten((screen.getByTestId('still-result-line-0').props as { style: StyleProp<ViewStyle> }).style) as { color?: string; fontSize?: number };
    expect(boxLine()).toMatchObject({ borderColor: '#00FF00', borderWidth: 5 });
    expect(resultLine().color).toBe('#FFFFFF');
    const fontBefore = resultLine().fontSize ?? 0;

    // Settings changes while the still screen is covered (no change event: only the focus reads it).
    await act(async () => {
      h.controller.dispatch({ type: 'opened', route: 'settings' });
      await Promise.resolve();
    });
    await view.rerender(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} focused={false} />));
    current = { ...DEFAULT_LIVE_SETTINGS, boxColor: '#FF0000', boxWidthPt: 9, textColor: '#FFFF00', fontScale: 1.5 };
    await view.rerender(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} focused />));
    await settle();
    expect(boxLine()).toMatchObject({ borderColor: '#FF0000', borderWidth: 9 });
    expect(resultLine().color).toBe('#FFFF00');
    expect(resultLine().fontSize ?? 0).toBeGreaterThan(fontBefore);

    // A change event redraws too.
    current = { ...current, boxColor: '#0000FF' };
    await act(async () => {
      listeners.forEach((l) => l());
      await Promise.resolve();
    });
    expect(boxLine()).toMatchObject({ borderColor: '#0000FF' });
  });
});

// 005 contracts/share-ui.md § Still screen (US1; FR-005, FR-007, FR-009, FR-022, FR-029; tasks T042).
describe('StillScreen share (005 US1)', () => {
  function shareEnv(outcome: 'completed' | 'cancelled' = 'completed') {
    const compose = jest.fn((_snapshot: ShareSnapshot, token: number) => Promise.resolve(`${FAKE_CACHE_ROOT}share/${token}.jpg`));
    const share = jest.fn((_request: ShareRequest) => Promise.resolve(outcome));
    const clear = jest.fn();
    const remove = jest.fn();
    const noteTap = jest.fn();
    const interactions = { nonClassifierInteraction: jest.fn() };
    const env: ShareEnvironment = {
      composer: { compose },
      target: { share },
      files: { pathFor: (token) => `${FAKE_CACHE_ROOT}share/${token}.jpg`, clear, delete: remove, count: () => 0 },
      interactions,
      noteTap,
    };
    return { env, compose, share, clear, remove, noteTap, interactions };
  }

  it('Share is last in the bar, labelled, and enabled with a result shown', async () => {
    const s = shareEnv();
    await openWith(stillHarness({ share: s.env }));
    const ids = screen.getAllByTestId(/^(bar-live|bar-gallery|bar-take-picture|classifier-picker|bar-share)$/).map((n) => n.props.testID as string);
    expect(ids).toEqual(['bar-live', 'bar-gallery', 'bar-take-picture', 'classifier-picker', 'bar-share']);
    const button = screen.getByTestId('bar-share');
    expect(button.props.accessibilityLabel).toBe('Share');
    expect(button.props.accessibilityState).toMatchObject({ disabled: false, busy: false });
  });

  it('a tap builds the snapshot of what is displayed, synchronously, and hands one image off', async () => {
    const s = shareEnv();
    const h = stillHarness({ share: s.env });
    await openWith(h);
    const before = h.controller.store.getState();
    const runs = h.run.mock.calls.length;
    const lines = h.controller.store.getState().outcome;
    let composedAtTap = false;
    s.compose.mockImplementationOnce((_snapshot, token) => {
      // Called from the tap handler itself: no render or effect ran between the tap and the snapshot (FR-005).
      composedAtTap = true;
      return Promise.resolve(`${FAKE_CACHE_ROOT}share/${token}.jpg`);
    });
    await fireEvent.press(screen.getByTestId('bar-share'));
    expect(composedAtTap).toBe(true);
    expect(s.compose).toHaveBeenCalledTimes(1);
    const snapshot = s.compose.mock.calls[0]?.[0];
    expect(snapshot).toMatchObject({
      source: 'still',
      viewSize: VIEW,
      pixelRatio: 1,
      viewport: before.viewport,
      classifierId: before.classifierId,
      classifierName: 'Age',
      headerTemplate: EN('share.header'),
      direction: 'ltr',
      image: { path: before.image?.path, width: before.image?.width, height: before.image?.height },
    });
    expect(snapshot?.lines.length).toBeGreaterThan(0);
    expect(snapshot?.lines.join(' ')).toMatch(/Apparent age: 35/);
    if (lines?.type === 'face') expect(snapshot && 'frameSize' in snapshot ? snapshot.frameSize : null).toEqual(lines.frameSize);
    expect(s.noteTap).toHaveBeenCalledWith(null);
    await settle();
    expect(s.share).toHaveBeenCalledTimes(1);
    expect(s.share).toHaveBeenCalledWith({ fileUri: `${FAKE_CACHE_ROOT}share/1.jpg`, mimeType: 'image/jpeg', chooserTitle: EN('share.chooserTitle') });
    expect(s.interactions.nonClassifierInteraction).toHaveBeenCalledTimes(1);
    // Nothing on the screen changed and nothing was classified again (FR-009).
    expect(h.controller.store.getState()).toEqual(before);
    expect(h.run.mock.calls.length).toBe(runs);
    expect(screen.getByTestId('still-result')).toHaveTextContent(/Apparent age: 35/);
    expect(screen.getByTestId('bar-share').props.accessibilityState).toMatchObject({ disabled: false, busy: false });
  });

  it('a cancelled share shows no message (US1 AC4, FR-022)', async () => {
    const s = shareEnv('cancelled');
    await openWith(stillHarness({ share: s.env }));
    await act(async () => fireEvent.press(screen.getByTestId('bar-share')));
    await settle();
    expect(s.share).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('share-failed')).toBeNull();
    expect(s.remove).not.toHaveBeenCalled();
  });

  it('Share is disabled while no result is shown (no face), and a tap does nothing', async () => {
    const s = shareEnv();
    const h = stillHarness({ share: s.env });
    h.detect.mockResolvedValue([]);
    await openWith(h);
    expect(screen.getByTestId('bar-share').props.accessibilityState).toMatchObject({ disabled: true });
    await act(async () => fireEvent.press(screen.getByTestId('bar-share')));
    await settle();
    expect(s.compose).not.toHaveBeenCalled();
    expect(s.interactions.nonClassifierInteraction).not.toHaveBeenCalled();
  });
});

// 005 US3 on the still screen (tasks T061; FR-003, A-10).
describe('StillScreen share availability (005 US3)', () => {
  const inert = (): ShareEnvironment & { compose: jest.Mock } => {
    const compose = jest.fn(() => Promise.resolve(`${FAKE_CACHE_ROOT}share/1.jpg`));
    return {
      compose,
      composer: { compose },
      target: { share: () => Promise.resolve('completed') },
      files: { pathFor: (t) => `${FAKE_CACHE_ROOT}share/${t}.jpg`, clear: () => undefined, delete: () => undefined, count: () => 0 },
      interactions: { nonClassifierInteraction: () => undefined },
    };
  };

  it('with camera permission denied, Share still works for a loaded image (US3 AC1)', async () => {
    const s = inert();
    await openWith(stillHarness({ share: s, permission: { status: 'denied' } }));
    expect(screen.getByTestId('bar-share').props.accessibilityState).toMatchObject({ disabled: false });
    await act(async () => fireEvent.press(screen.getByTestId('bar-share')));
    await settle();
    expect(s.compose).toHaveBeenCalledTimes(1);
  });

  it('while loading, and after a failed analysis, Share is disabled and inert (A-10)', async () => {
    const s = inert();
    const h = stillHarness({ share: s });
    await render(ui(<StillScreen controller={h.controller} source="library" onExit={jest.fn()} />));
    await settle();
    await layout();
    expect(screen.getByTestId('bar-share').props.accessibilityState).toMatchObject({ disabled: true });
    await act(async () => fireEvent.press(screen.getByTestId('bar-share')));
    expect(s.compose).not.toHaveBeenCalled();
    h.detect.mockRejectedValueOnce(new Error('detector'));
    await h.respond({ type: 'image', uri: pickedImage(1), origin: 'library' });
    await settle();
    expect(screen.getByTestId('still-analysis-unavailable')).toBeTruthy();
    expect(screen.getByTestId('bar-share').props.accessibilityState).toMatchObject({ disabled: true });
    await act(async () => fireEvent.press(screen.getByTestId('bar-share')));
    expect(s.compose).not.toHaveBeenCalled();
    // A result shown: enabled.
    await act(async () => fireEvent.press(screen.getByTestId('still-analysis-retry')));
    await settle();
    expect(screen.getByTestId('bar-share').props.accessibilityState).toMatchObject({ disabled: false });
  });
});

// 005 US4 on the still screen with the recording target and the fake file system (tasks T066;
// FR-023, FR-025, FR-026, SC-004).
describe('StillScreen share failures (005 US4)', () => {
  const writingComposer: ShareComposer = {
    compose: (_snapshot, token) => {
      const uri = SHARE_FILES.pathFor(token);
      fakeFs.files.set(uri, new Uint8Array([0xff, 0xd8, 0xff]));
      return Promise.resolve(uri);
    },
  };
  const system: ShareTarget = { share: () => Promise.resolve('completed') };

  async function openWithScript(script: ShareScriptStep[]) {
    const services = createShareServices(createShareTestSetup(script, system), new InteractionCounter(), writingComposer);
    const h = stillHarness({ share: services.environment });
    await openWith(h);
    return { h, services };
  }

  async function tapShare() {
    await act(async () => fireEvent.press(screen.getByTestId('bar-share')));
    await settle();
  }

  it('fail: the banner once, result and viewport unchanged, no file left', async () => {
    const { h, services } = await openWithScript(['fail']);
    const before = h.controller.store.getState();
    await tapShare();
    expect(screen.getByTestId('share-failed')).toHaveTextContent('Failed to share image');
    expect(screen.getAllByTestId('share-failed')).toHaveLength(1);
    expect(services.recorder?.getSnapshot().outcome).toBe('failed');
    expect(h.controller.store.getState()).toEqual(before);
    expect(screen.getByTestId('still-result')).toHaveTextContent(/Apparent age: 35/);
    expect(countShareFiles()).toBe(0);
  });

  it('compose-fail: the banner once, the partial file removed, no file left, no hand-off', async () => {
    const { services } = await openWithScript(['compose-fail']);
    await tapShare();
    expect(screen.getByTestId('share-failed')).toBeTruthy();
    expect(services.recorder?.getSnapshot().count).toBe(0);
    expect(countShareFiles()).toBe(0);
    expect([...fakeFs.files.keys()].some((k) => k.includes('/share/'))).toBe(false);
  });

  it('ten consecutive shares with mixed outcomes leave at most one file after each (SC-004)', async () => {
    const script: ShareScriptStep[] = ['complete', 'fail', 'cancel', 'compose-fail', 'complete', 'complete', 'fail', 'cancel', 'complete', 'compose-fail'];
    const { services } = await openWithScript(script);
    for (let n = 0; n < script.length; n += 1) {
      await tapShare();
      expect(countShareFiles()).toBeLessThanOrEqual(1);
    }
    expect(services.interactions.get()).toBe(10);
    expect(countShareFiles()).toBe(0);
    await tapShare();
    expect(countShareFiles()).toBe(1);
  });
});

// 006 A-17 (tasks T070): the premium notice shows on the still screen too.
describe('StillScreen premium notice (006 US5, US7)', () => {
  it('shows a queued lost notice while focused', async () => {
    const premium = await lostPremium();
    const h = stillHarness({ premium });
    await openWith(h);
    expect(screen.getByTestId('premium-notice-lost')).toBeTruthy();
    expect(premium.state.notices).toHaveLength(0);
  });

  it('takes nothing while another screen covers it', async () => {
    const premium = await lostPremium();
    const h = stillHarness({ premium });
    await render(ui(<StillScreen controller={h.controller} source="library" onExit={jest.fn()} focused={false} />));
    await settle();
    expect(screen.queryByTestId('premium-notice')).toBeNull();
    expect(premium.state.notices).toHaveLength(1);
  });
});

// 007 contracts/settings-ui.md § Entry points (tasks T028; FR-001, A-26, 004 §9).
describe('StillScreen: Settings gear (007 US1)', () => {
  it('with settings built, the gear is in the top end corner; a tap records `opened` settings before navigating', async () => {
    const h = stillHarness({ built: new Set(['gallery', 'take-picture', 'settings']) });
    const onOpenSettings = jest.fn(() => {
      // 004 §9: the away route is set before the navigation happens.
      expect(h.controller.store.getState().awayRoute).toBe('settings');
    });
    await render(ui(<StillScreen controller={h.controller} source="library" onExit={jest.fn()} onOpenSettings={onOpenSettings} />));
    await settle();
    expect(StyleSheet.flatten(screen.getByTestId('top-bar-end').props.style as object)).toMatchObject({ position: 'absolute', top: 8, end: 8 });
    await act(async () => fireEvent.press(screen.getByTestId('settings-button')));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('no gear without settings built or without a handler', async () => {
    const h = stillHarness();
    await render(ui(<StillScreen controller={h.controller} source="library" onExit={jest.fn()} onOpenSettings={jest.fn()} />));
    await settle();
    expect(screen.queryByTestId('settings-button')).toBeNull();
  });

  it('after a font colour change in Settings, the still overlay is drawn with the new text colour (US1 AC5)', async () => {
    const { SettingsController, MemoryPreferenceStore } = jest.requireActual<typeof import('@facebreak/core')>('@facebreak/core');
    const settings = new SettingsController({}, new MemoryPreferenceStore());
    const h = stillHarness({ settings, built: new Set(['gallery', 'take-picture', 'settings']) });
    const onExit = jest.fn();
    const view = await render(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} onOpenSettings={jest.fn()} />));
    await settle();
    await layout();
    await h.respond({ type: 'image', uri: pickedImage(1), origin: 'library' });
    await settle();
    const color = () => (StyleSheet.flatten(screen.getByTestId('still-result-line-0').props.style as object) as { color?: string }).color;
    expect(color()).toBe('#FFFFFF');
    await act(async () => fireEvent.press(screen.getByTestId('settings-button')));
    await view.rerender(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} focused={false} onOpenSettings={jest.fn()} />));
    await act(() => {
      settings.set('fontColor', 'yellow');
    });
    await view.rerender(ui(<StillScreen controller={h.controller} source="library" onExit={onExit} focused onOpenSettings={jest.fn()} />));
    await settle();
    expect(color()).toBe('#FFFF00');
  });
});

// 007 contracts/review.md § Wiring (T100; FR-071): every still control and gesture reports its interaction.
describe('StillScreen: review interactions (007 US7)', () => {
  it('Live, Gallery, Take Picture, the Settings gear and a pan each report their kind', async () => {
    const h = stillHarness({ built: new Set(['gallery', 'take-picture', 'settings']) });
    const interaction = jest.spyOn(h.env.services.review, 'interaction');
    await render(ui(<StillScreen controller={h.controller} source="library" onExit={jest.fn()} onOpenSettings={jest.fn()} />));
    await settle();
    await layout();
    await h.respond({ type: 'image', uri: pickedImage(1), origin: 'library' });
    await settle();

    interaction.mockClear();
    await act(async () => {
      fireGestureHandler(getByGestureTestId('still-pan'), [{ translationX: 0, translationY: 0, changeX: 0, changeY: 0 }, { translationX: 20, translationY: -10, changeX: 20, changeY: -10 }]);
      await Promise.resolve();
    });
    await settle();
    expect(interaction.mock.calls).toEqual([['zoomPan']]);

    for (const [testID, kind] of [
      ['settings-button', 'settings'],
      ['bar-gallery', 'gallery'],
    ] as const) {
      interaction.mockClear();
      await act(async () => fireEvent.press(screen.getByTestId(testID)));
      expect({ testID, calls: interaction.mock.calls }).toEqual({ testID, calls: [[kind]] });
    }
    await h.respond({ type: 'cancel' });
    await settle();
    interaction.mockClear();
    await act(async () => fireEvent.press(screen.getByTestId('bar-take-picture')));
    expect(interaction.mock.calls).toEqual([['takePicture']]);
    await h.respond({ type: 'cancel' });
    await settle();
    interaction.mockClear();
    await act(async () => fireEvent.press(screen.getByTestId('bar-live')));
    expect(interaction.mock.calls).toEqual([['button']]);
  });
});

// 008 FR-024, US4 AC1-2 (tasks T087): an image load failure shows the ko catalogue text only; the
// exception text goes to the local developer log.
describe('StillScreen image load failure in Korean (008)', () => {
  it('renders ko still.openFailed and no part of the error message', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const ko = messagesFor('ko');
    const h = stillHarness({ messages: ko, locale: 'ko' });
    const view = await render(ui(<StillScreen controller={h.controller} source="library" onExit={jest.fn()} />));
    await settle();
    await layout();
    mock.prepareImage.mockImplementationOnce(() => Promise.reject(new Error('java.io.IOException: boom')));
    await h.respond({ type: 'image', uri: pickedImage(1), origin: 'library' });
    await settle();
    expect(screen.getByTestId('still-open-failed')).toHaveTextContent(ko('still.openFailed'), { exact: false });
    const json = JSON.stringify(view.toJSON());
    for (const fragment of ['java', 'IOException', 'boom']) expect(json).not.toContain(fragment);
    expect(warn.mock.calls.some((c) => String(c[0]).includes('java.io.IOException: boom'))).toBe(true);
  });
});
