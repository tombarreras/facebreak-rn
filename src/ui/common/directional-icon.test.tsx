import { localizationFor } from '@facebreak/core';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { LocalizationContext } from '../localization/use-localization';
import { DirectionalIcon } from './DirectionalIcon';

const transformOf = () => (StyleSheet.flatten(screen.getByTestId('icon').props.style) as { transform?: unknown } | undefined)?.transform;

describe('DirectionalIcon (008 FR-016)', () => {
  it('does not flip in a left-to-right language', async () => {
    await render(
      <DirectionalIcon testID="icon">
        <Text>{'<'}</Text>
      </DirectionalIcon>,
    );
    expect(transformOf()).toBeUndefined();
  });

  it('flips with scaleX: -1 in a right-to-left language', async () => {
    await render(
      <LocalizationContext.Provider value={localizationFor('he')}>
        <DirectionalIcon testID="icon">
          <Text>{'<'}</Text>
        </DirectionalIcon>
      </LocalizationContext.Provider>,
    );
    expect(transformOf()).toEqual([{ scaleX: -1 }]);
  });

  it('follows an explicit direction', async () => {
    await render(
      <DirectionalIcon testID="icon" direction="rtl">
        <Text>{'<'}</Text>
      </DirectionalIcon>,
    );
    expect(transformOf()).toEqual([{ scaleX: -1 }]);
  });
});
