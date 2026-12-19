import { render, screen } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { REVIEW_TEST_CONTROLS_KIND, ReviewTestControls } from './review-test-controls';

describe('src/testing-stub/review-test-controls.tsx (007 FR-075)', () => {
  it('renders nothing', async () => {
    const fake = { requests: () => 1, advance: jest.fn(), subscribe: () => () => undefined };
    await render(<ReviewTestControls fake={fake} trigger={{ streak: 2, subscribe: () => () => undefined }} />);
    expect(screen.queryByTestId('review-requests')).toBeNull();
    expect(screen.queryByTestId('test-review-advance-hour')).toBeNull();
  });

  it('has no marker', () => {
    expect(REVIEW_TEST_CONTROLS_KIND).not.toContain('FACEBREAK_');
    expect(readFileSync(join(__dirname, 'review-test-controls.tsx'), 'utf8')).not.toContain('FACEBREAK_REVIEW_TEST_CONTROLS');
  });
});
