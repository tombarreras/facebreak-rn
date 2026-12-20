// Open source licenses (007 contracts/settings-ui.md § Licenses list; T078, T115).
import type { LicenceList } from '@facebreak/core';
import { EN } from '@facebreak/core';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { bundledLicenceList } from '../../licenses/licence-list';
import { LicensesScreen, licenceItems } from './LicensesScreen';

const LIST: LicenceList = {
  version: 1,
  platform: 'js-only',
  generatedFrom: ['package-lock.json'],
  entries: [
    { id: 'asset:flaticon-crown', source: 'asset', name: 'Crown', version: null, licence: 'Flaticon Free License (with attribution)', text: 'Crown icons created by Freepik - Flaticon\n\nAuthor: Freepik', url: 'https://www.flaticon.com/free-icons/crown' },
    { id: 'asset:flaticon-face-id', source: 'asset', name: 'Face id', version: null, licence: 'Flaticon Free License (with attribution)', text: 'Face id icons created by inipagistudio - Flaticon\n\nAuthor: inipagistudio', url: 'https://www.flaticon.com/free-icons/face-id' },
    { id: 'npm:react-native@0.88.1', source: 'npm', name: 'react-native', version: '0.88.1', licence: 'MIT', text: 'MIT License\n\nCopyright (c) Meta', url: 'https://reactnative.dev' },
  ],
};

async function renderList(list: LicenceList = LIST) {
  const onBack = jest.fn();
  const onOpen = jest.fn();
  await render(<LicensesScreen list={list} messages={EN} onBack={onBack} onOpen={onOpen} />);
  return { onBack, onOpen };
}

describe('LicensesScreen (007)', () => {
  it('shows "Credits" then "Open source components", attributions first', () => {
    expect(licenceItems(LIST, EN).map((item) => (item.kind === 'header' ? item.title : item.entry.id))).toEqual([
      'Credits',
      'asset:flaticon-crown',
      'asset:flaticon-face-id',
      'Open source components',
      'npm:react-native@0.88.1',
    ]);
  });

  it('rows show name, version and licence; attributions show their credit (FR-051, FR-052)', async () => {
    await renderList();
    expect(screen.getByRole('header', { name: 'Credits' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Open source components' })).toBeTruthy();
    expect(screen.getByText('Face id icons created by inipagistudio - Flaticon')).toBeTruthy();
    expect(screen.getByText('Crown icons created by Freepik - Flaticon')).toBeTruthy();
    expect(screen.getByText('Version 0.88.1 · MIT')).toBeTruthy();
    expect(screen.getByTestId('license-asset:flaticon-face-id').props.accessibilityLabel).toBe('Face id. Face id icons created by inipagistudio - Flaticon');
    expect(screen.getByTestId('license-npm:react-native@0.88.1').props.accessibilityLabel).toBe('react-native. Version 0.88.1 · MIT');
  });

  it('opens an entry', async () => {
    const { onOpen } = await renderList();
    await fireEvent.press(screen.getByTestId('license-npm:react-native@0.88.1'));
    expect(onOpen).toHaveBeenCalledWith('npm:react-native@0.88.1');
  });

  it('licenses-back calls onBack (T115)', async () => {
    const { onBack } = await renderList();
    await fireEvent.press(screen.getByTestId('licenses-back'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('the bundled list (prepare) has the credits, react-native and no entry without text (FR-054)', () => {
    const list = bundledLicenceList();
    const ids = list.entries.map((e) => e.id);
    expect(ids.slice(0, 3)).toEqual(['asset:flaticon-crown', 'asset:flaticon-face-id', 'asset:facebreak-models']);
    expect(ids.some((id) => id.startsWith('npm:react-native@'))).toBe(true);
    expect(list.entries.every((e) => e.text.trim() !== '' && e.licence.trim() !== '')).toBe(true);
  });
});
