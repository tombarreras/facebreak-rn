// The privacy notice (007 contracts/privacy.md § In-app screen): `/settings/privacy`, opened from the
// Settings Privacy group and from About.
import { useMemo } from 'react';

import { privacyConfig } from '../../src/config/privacy-config';
import { FrameSourceErrorScreen } from '../../src/ui/FrameSourceErrorScreen';
import { PrivacyScreen } from '../../src/ui/settings/PrivacyScreen';
import { useSettingsRoute } from '../../src/ui/settings/use-settings-route';

export default function Privacy() {
  const { startup, onBack } = useSettingsRoute();
  const config = useMemo(() => privacyConfig(), []);
  if (startup.kind === 'error') return <FrameSourceErrorScreen error={{ code: 'camera-unavailable', message: startup.message }} />;
  return <PrivacyScreen messages={startup.env.messages} config={config} onBack={onBack} />;
}
