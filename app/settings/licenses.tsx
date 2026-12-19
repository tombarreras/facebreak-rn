// Open source licenses (007 contracts/settings-ui.md § Licenses list): `/settings/licenses`.
import { bundledLicenceList } from '../../src/licenses/licence-list';
import { FrameSourceErrorScreen } from '../../src/ui/FrameSourceErrorScreen';
import { LicensesScreen } from '../../src/ui/settings/LicensesScreen';
import { useSettingsRoute } from '../../src/ui/settings/use-settings-route';

export default function Licenses() {
  const { router, startup, onBack } = useSettingsRoute();
  if (startup.kind === 'error') return <FrameSourceErrorScreen error={{ code: 'camera-unavailable', message: startup.message }} />;
  return <LicensesScreen list={bundledLicenceList()} messages={startup.env.messages} onBack={onBack} onOpen={(id) => router.push({ pathname: '/settings/license/[id]', params: { id } })} />;
}
