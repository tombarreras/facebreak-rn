// Builds the live screen's environment from the launch configuration (002 contracts/test-launch.md):
// the real camera, permission, ML Kit module and bundled models, with the test-only injections in
// test builds. Production builds get the stubs of every src/testing/ module (metro.config.js), so
// nothing here can inject anything there (FR-040).
import type { AppVariant, Lens } from '@facebreak/core';
import { CONSTANT_SETTINGS, messagesFor } from '@facebreak/core';

import { detectCameraSet } from '../../adapters/camera/camera-devices';
import { CameraFrameSource } from '../../adapters/camera/camera-frame-source';
import { LiveCameraView } from '../../adapters/camera/live-camera-view';
import { visionCameraPermissions } from '../../adapters/camera/permissions';
import { createLiveDetector } from '../../adapters/face-detection/live-detector';
import { createFrameSource } from '../../adapters/frame-source-factory';
import type { LaunchConfig } from '../../adapters/launch-args';
import { loadBundledModel } from '../../adapters/models/bundled-models';
import { FilePreferenceStore } from '../../adapters/storage/file-preferences';
import { BUILT_FEATURES } from '../../config/built-features';
import { createCameraEnvironment } from '../../testing/fake-camera-environment';
import { FakePreview } from '../../testing/fake-preview';
import { createCatalogueSetup } from '../../testing/test-catalogue';
import { createTestEntitlementSource } from '../../testing/test-entitlement';
import { testLocale } from '../../testing/test-locale';
import { TestDiagnostics } from '../../testing/test-diagnostics';
import type { LiveEnvironment } from './use-live-session';

export function createLiveEnvironment(config: LaunchConfig, variant: AppVariant): LiveEnvironment {
  const camera = createCameraEnvironment(config.live, { kind: 'real', permissions: visionCameraPermissions, detectCameras: () => detectCameraSet() });
  const catalogue = createCatalogueSetup(config.live.catalogue, undefined, createTestEntitlementSource(config.live.entitlement));
  const { locale } = testLocale(config.live.locale);
  const sourceConfig = config.frameSource;
  return {
    sourceId: sourceConfig.kind === 'fake' ? sourceConfig.fixtureId : 'camera',
    createSource: (lens: Lens) => createFrameSource(sourceConfig, variant, lens),
    permissions: camera.permissions,
    detectCameras: () => camera.detectCameras(),
    createDetector: createLiveDetector,
    loadModel: loadBundledModel,
    catalogue: catalogue.catalogue,
    entitlements: catalogue.entitlements,
    ...(catalogue.openPremium ? { openPremium: catalogue.openPremium } : {}),
    settings: CONSTANT_SETTINGS,
    messages: messagesFor(locale),
    locale,
    preferences: new FilePreferenceStore(),
    built: BUILT_FEATURES,
    renderPreview: ({ source, lens, mirrored, onError }) =>
      source instanceof CameraFrameSource ? (
        <LiveCameraView source={source} lens={lens} active onError={onError} />
      ) : (
        <FakePreview source={source} mirrored={mirrored} />
      ),
    renderDiagnostics: (props) => <TestDiagnostics {...props} />,
  };
}
