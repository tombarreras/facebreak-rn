// The production stub of the still test controls (004 FR-020; tasks T054).
import { render } from '@testing-library/react-native';

import { boxCentred, presetFor, STILL_TEST_CONTROLS_KIND, StillCacheFiles, StillTestControls } from './still-test-controls';

describe('still-test-controls stub', () => {
  it('renders nothing and has no marker', async () => {
    expect(STILL_TEST_CONTROLS_KIND).not.toMatch(/^FACEBREAK_/);
    const a = await render(<StillCacheFiles />);
    expect(a.toJSON()).toBeNull();
    expect(StillTestControls).toBeInstanceOf(Function);
    expect(boxCentred({ box: null }, null)).toBe('no');
    expect(presetFor({ zoom: 1, panX: 0, panY: 0 }, null, null)).toEqual({ zoom: 1, panX: 0, panY: 0 });
  });
});
