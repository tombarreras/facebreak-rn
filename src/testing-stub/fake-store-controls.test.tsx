import { render } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { FAKE_STORE_CONTROLS_KIND, FakeStoreControls } from './fake-store-controls';

describe('src/testing-stub/fake-store-controls.tsx (006 FR-032)', () => {
  it('renders nothing and has no marker', async () => {
    const view = await render(<FakeStoreControls setup={{ kind: 'real-store-stub', controls: null }} />);
    expect(view.toJSON()).toBeNull();
    expect(FAKE_STORE_CONTROLS_KIND).not.toContain('FACEBREAK_');
    expect(readFileSync(join(__dirname, 'fake-store-controls.tsx'), 'utf8')).not.toContain('FACEBREAK_FAKE_STORE');
  });
});
