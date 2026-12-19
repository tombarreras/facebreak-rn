// The production stub of the share diagnostics (005 FR-028; tasks T018).
import { render } from '@testing-library/react-native';

import { InteractionCounter } from '../ui/app-services';
import { createShareServices } from '../ui/share/share-services';
import { createShareTestSetup } from './recording-share-target';
import { ShareTestDiagnostics } from './share-test-diagnostics';

jest.mock('expo-file-system', () => jest.requireActual<typeof import('../adapters/still/fake-file-system')>('../adapters/still/fake-file-system').fakeExpoFileSystem());

describe('share-test-diagnostics stub', () => {
  it('renders nothing', async () => {
    const services = createShareServices(createShareTestSetup(undefined, { share: () => Promise.resolve('completed') }), new InteractionCounter());
    const view = await render(<ShareTestDiagnostics services={services} />);
    expect(view.toJSON()).toBeNull();
  });
});
