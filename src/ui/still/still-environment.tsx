// Builds the still screen's environment from the launch configuration (004 contracts/test-launch.md):
// the shared app services, the system picker and capture UI (or, in test builds, the scripted image
// source), 002's camera permission and camera set. Production builds get the stubs of every
// src/testing/ module (metro.config.js), so nothing here can inject anything there (FR-020).
import { CONSTANT_SETTINGS, messagesFor } from '@facebreak/core';

import { detectCameraSet } from '../../adapters/camera/camera-devices';
import { visionCameraPermissions } from '../../adapters/camera/permissions';
import type { LaunchConfig } from '../../adapters/launch-args';
import { createPickerImageSource } from '../../adapters/still/picker-image-source';
import { BUILT_FEATURES } from '../../config/built-features';
import { createCameraEnvironment } from '../../testing/fake-camera-environment';
import { createImageSource } from '../../testing/scripted-image-source';
import { ShareTestDiagnostics } from '../../testing/share-test-diagnostics';
import { StillTestControls } from '../../testing/still-test-controls';
import { testLocale } from '../../testing/test-locale';
import { sharedAppServices } from '../live/live-environment';
import { sharedShareServices } from '../share/share-services';
import type { StillEnvironment } from './use-still-session';

export function createStillEnvironment(config: LaunchConfig): StillEnvironment {
  const camera = createCameraEnvironment(config.live, { kind: 'real', permissions: visionCameraPermissions, detectCameras: () => detectCameraSet() });
  const { locale } = testLocale(config.live.locale);
  const still = config.still;
  const imageSource = createImageSource(
    { ...(still?.library !== undefined ? { library: still.library } : {}), ...(still?.capture !== undefined ? { capture: still.capture } : {}) },
    createPickerImageSource(camera.permissions),
  );
  const services = sharedAppServices(config);
  const share = sharedShareServices(config, services.interactions);
  return {
    services,
    imageSource,
    permissions: camera.permissions,
    detectCameras: () => camera.detectCameras(),
    settings: CONSTANT_SETTINGS,
    messages: messagesFor(locale),
    locale,
    built: BUILT_FEATURES,
    presets: still?.viewports ?? [],
    renderControls: (props) => (
      <>
        <StillTestControls {...props} />
        <ShareTestDiagnostics services={share} />
      </>
    ),
    share: share.environment,
  };
}
