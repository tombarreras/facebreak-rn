// The Settings screen (007 contracts/settings-ui.md): `/settings`, opened by the gear on the live and
// still screens. Back and the system back return to the screen that opened it.
import { FrameSourceErrorScreen } from '../../src/ui/FrameSourceErrorScreen';
import { premiumHref } from '../../src/ui/premium/premium-services';
import { SettingsScreen } from '../../src/ui/settings/SettingsScreen';
import { useSettingsRoute } from '../../src/ui/settings/use-settings-route';

export default function Settings() {
  const { router, startup, onBack } = useSettingsRoute();
  if (startup.kind === 'error') return <FrameSourceErrorScreen error={{ code: 'camera-unavailable', message: startup.message }} />;
  const { env } = startup;
  return (
    <SettingsScreen
      settings={env.settings}
      messages={env.messages}
      decimalSeparator={env.decimalSeparator}
      locale={env.locale}
      premiumStatus={env.premiumStatus}
      onOpenPremium={() => router.push(premiumHref())}
      onBack={onBack}
      onOpenPrivacy={() => router.push('/settings/privacy')}
      onOpenLicenses={() => router.push('/settings/licenses')}
      onOpenAbout={() => router.push('/settings/about')}
    />
  );
}
