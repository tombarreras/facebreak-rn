// One licence entry (007 contracts/settings-ui.md § Licenses list): `/settings/license/<id>`.
import { useLocalSearchParams } from 'expo-router';

import { bundledLicenceList, findLicence } from '../../../src/licenses/licence-list';
import { FrameSourceErrorScreen } from '../../../src/ui/FrameSourceErrorScreen';
import { LicenseDetailScreen } from '../../../src/ui/settings/LicenseDetailScreen';
import { useSettingsRoute } from '../../../src/ui/settings/use-settings-route';

export default function LicenseDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { startup, onBack } = useSettingsRoute();
  if (startup.kind === 'error') return <FrameSourceErrorScreen error={{ code: 'camera-unavailable', message: startup.message }} />;
  return <LicenseDetailScreen entry={typeof id === 'string' ? findLicence(bundledLicenceList(), id) : undefined} messages={startup.env.messages} onBack={onBack} />;
}
