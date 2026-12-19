// The still diagnostics and viewport presets (004 contracts/test-launch.md § Still diagnostics;
// tasks T054, T067, T071).
import type { StillMetricsSnapshot, StillState, StillView } from '@facebreak/core';
import { INITIAL_STILL_STATE, PRESET_REFERENCE_VIEW, relayout } from '@facebreak/core';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { FAKE_CACHE_ROOT, fakeFs } from '../adapters/still/fake-file-system';
import type { StillControlsProps } from '../ui/still/use-still-session';
import { boxCentred, presetFor, STILL_TEST_CONTROLS_KIND, StillCacheFiles, StillTestControls } from './still-test-controls';

jest.mock('expo-file-system', () => jest.requireActual<typeof import('../adapters/still/fake-file-system')>('../adapters/still/fake-file-system').fakeExpoFileSystem());

const METRICS: StillMetricsSnapshot = {
  pickConfirmedAt: 0,
  imageShownAt: 100,
  firstResultAt: 900,
  lastGestureEndAt: 1000,
  lastResultAt: 1250.4,
  requests: 3,
  appliedResults: 3,
  firstResultMs: 900,
  lastResultMs: 250.4,
};
const VIEW = { width: 300, height: 400 };
const IMAGE = { token: 1, path: `${FAKE_CACHE_ROOT}still/1.jpg`, width: 600, height: 800, origin: 'fixture' as const };

const view = (box: StillView['box']): StillView => ({
  image: IMAGE,
  viewport: { zoom: 1, panX: 0, panY: 0 },
  box,
  lines: [],
  accessibleText: '',
  noFace: null,
  analysisUnavailable: false,
  loading: false,
  openFailed: null,
  permissionOverlay: false,
});

function props(overrides: Partial<StillControlsProps> = {}): StillControlsProps {
  const state: StillState = { ...INITIAL_STILL_STATE, image: IMAGE, viewSize: VIEW, phase: 'showing' };
  return {
    state,
    view: view(null),
    requests: { library: 2, camera: 1 },
    libraryWrites: 0,
    missingFixtures: 0,
    appliedSeq: 7,
    metrics: METRICS,
    premiumRequests: 1,
    presets: [],
    onViewport: jest.fn(),
    ...overrides,
  };
}

beforeEach(() => fakeFs.reset());

describe('StillTestControls', () => {
  it('carries the release-guard marker', () => {
    expect(STILL_TEST_CONTROLS_KIND).toBe('FACEBREAK_STILL_TEST_CONTROLS');
  });

  it('shows each diagnostic for a given state and metrics', async () => {
    fakeFs.files.set(`${FAKE_CACHE_ROOT}still/1.jpg`, new Uint8Array([1]));
    fakeFs.files.set(`${FAKE_CACHE_ROOT}ImagePicker/a.png`, new Uint8Array([1]));
    await render(<StillTestControls {...props()} />);
    expect(screen.getByTestId('still-requests')).toHaveTextContent('library=2 camera=1');
    expect(screen.getByTestId('still-library-writes')).toHaveTextContent('0');
    expect(screen.getByTestId('still-seq')).toHaveTextContent('7');
    expect(screen.getByTestId('still-first-result-ms')).toHaveTextContent('900');
    expect(screen.getByTestId('still-last-result-ms')).toHaveTextContent('250');
    expect(screen.getByTestId('still-cache-files')).toHaveTextContent('2');
    expect(screen.getByTestId('still-box-centred')).toHaveTextContent('no');
    expect(screen.getByTestId('premium-requests')).toHaveTextContent('1');
    expect(screen.getByTestId('still-missing-fixtures')).toHaveTextContent('0');
  });

  it('shows library writes and missing fixtures as counted', async () => {
    await render(<StillTestControls {...props({ libraryWrites: 1, missingFixtures: 2 })} />);
    expect(screen.getByTestId('still-library-writes')).toHaveTextContent('1');
    expect(screen.getByTestId('still-missing-fixtures')).toHaveTextContent('2');
  });

  it('no counting source → zero requests; no metrics → "-"', async () => {
    await render(<StillTestControls {...props({ requests: null, metrics: { ...METRICS, firstResultMs: null, lastResultMs: null } })} />);
    expect(screen.getByTestId('still-requests')).toHaveTextContent('library=0 camera=0');
    expect(screen.getByTestId('still-first-result-ms')).toHaveTextContent('-');
  });

  it('still-box-centred: within 15 % of the view size from the view centre', () => {
    const frameSize = VIEW;
    const at = (cx: number, cy: number) => view({ rect: { left: cx - 10, top: cy - 10, right: cx + 10, bottom: cy + 10 }, frameSize });
    expect(boxCentred(at(150, 200), VIEW)).toBe('yes');
    expect(boxCentred(at(150 + 45, 200 + 60), VIEW)).toBe('yes');
    expect(boxCentred(at(150 + 46, 200), VIEW)).toBe('no');
    expect(boxCentred(at(150, 200 + 61), VIEW)).toBe('no');
    expect(boxCentred(view(null), VIEW)).toBe('no');
    expect(boxCentred(at(150, 200), null)).toBe('no');
  });

  it('presets render still-viewport-<n> buttons that dispatch viewport-set, carried over from the reference view', async () => {
    const onViewport = jest.fn();
    const presets = [
      { zoom: 2, panX: 10, panY: -20 },
      { zoom: 0.1, panX: 0, panY: 0 },
    ];
    await render(<StillTestControls {...props({ presets, onViewport })} />);
    await fireEvent.press(screen.getByTestId('still-viewport-1'));
    expect(onViewport).toHaveBeenLastCalledWith(relayout(presets[1] ?? presets[0]!, IMAGE, PRESET_REFERENCE_VIEW, VIEW));
    await fireEvent.press(screen.getByTestId('still-viewport-0'));
    expect(onViewport).toHaveBeenLastCalledWith(presetFor({ zoom: 2, panX: 10, panY: -20 }, IMAGE, VIEW));
    expect(presetFor({ zoom: 2, panX: 10, panY: -20 }, null, VIEW)).toEqual({ zoom: 2, panX: 10, panY: -20 });
  });

  it('StillCacheFiles counts still and picker copies on the live screen', async () => {
    await render(<StillCacheFiles />);
    expect(screen.getByTestId('still-cache-files')).toHaveTextContent('0');
  });
});
