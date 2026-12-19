// About FaceBreak (007 contracts/settings-ui.md § About): `/settings/about`.
import * as Application from 'expo-application';

import { FrameSourceErrorScreen } from '../../src/ui/FrameSourceErrorScreen';
import { AboutScreen } from '../../src/ui/settings/AboutScreen';
import { useSettingsRoute } from '../../src/ui/settings/use-settings-route';

export default function About() {
  const { router, startup, onBack } = useSettingsRoute();
  if (startup.kind === 'error') return <FrameSourceErrorScreen error={{ code: 'camera-unavailable', message: startup.message }} />;
  return (
    <AboutScreen
      messages={startup.env.messages}
      version={Application.nativeApplicationVersion}
      build={Application.nativeBuildVersion}
      onBack={onBack}
      onOpenPrivacy={() => router.push('/settings/privacy')}
      onOpenLicenses={() => router.push('/settings/licenses')}
    />
  );
}
