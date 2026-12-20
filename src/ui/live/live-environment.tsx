// Builds the live screen's environment from the launch configuration (002 contracts/test-launch.md):
// the real camera, permission, ML Kit module and bundled models, with the test-only injections in
// test builds. Production builds get the stubs of every src/testing/ module (metro.config.js), so
// nothing here can inject anything there (FR-040).
import type { AppVariant, Lens, Localization } from '@facebreak/core';

import { detectCameraSet } from '../../adapters/camera/camera-devices';
import { CameraFrameSource } from '../../adapters/camera/camera-frame-source';
import { LiveCameraView } from '../../adapters/camera/live-camera-view';
import { visionCameraPermissions } from '../../adapters/camera/permissions';
import { createLiveDetector } from '../../adapters/face-detection/live-detector';
import { createFrameSource } from '../../adapters/frame-source-factory';
import type { LaunchConfig } from '../../adapters/launch-args';
import { loadBundledModel } from '../../adapters/models/bundled-models';
import { createStoreReview } from '../../adapters/review/store-review';
import { FilePreferenceStore } from '../../adapters/storage/file-preferences';
import { BUILT_FEATURES } from '../../config/built-features';
import { appVariant } from '../../config/variant';
import { createCameraEnvironment } from '../../testing/fake-camera-environment';
import { FakePreview } from '../../testing/fake-preview';
import { createCatalogueSetup } from '../../testing/test-catalogue';
import { createReviewSetup } from '../../testing/fake-review';
import { FakeStoreControls } from '../../testing/fake-store-controls';
import { ReviewTestControls } from '../../testing/review-test-controls';
import { ShareTestDiagnostics } from '../../testing/share-test-diagnostics';
import { StillCacheFiles } from '../../testing/still-test-controls';
import { TestDiagnostics } from '../../testing/test-diagnostics';
import type { AppServices } from '../app-services';
import { appLocalization } from '../localization/app-localization';
import { createAppServices, getAppServices } from '../app-services';
import { openPremium, sharedPremium } from '../premium/premium-services';
import { sharedShareServices } from '../share/share-services';
import type { LiveEnvironment } from './use-live-session';

/**
 * The process-wide services both screens share (004 research §8): the catalogue and entitlement of
 * the launch configuration, the saved selection, the bundled models and the ML Kit detector.
 */
export function sharedAppServices(config: LaunchConfig, variant: AppVariant = appVariant()): AppServices {
  return getAppServices(() => {
    // 006: the premium controller is the entitlement status behind the default catalogue; in test
    // builds the fake store (seeded by the `entitlement` shorthand, A-15) answers it.
    const premium = sharedPremium(config, variant).controller;
    const catalogue = createCatalogueSetup(config.live.catalogue, openPremium, premium);
    // 007 contracts/review.md § Wiring: the store's review prompt, or the fake in test builds.
    const review = createReviewSetup({ variant, ...(config.review ? { review: config.review } : {}) }, () => createStoreReview());
    return createAppServices({
      catalogue: catalogue.catalogue,
      entitlements: catalogue.entitlements,
      premium,
      ...(catalogue.openPremium ? { openPremium: catalogue.openPremium } : {}),
      preferences: new FilePreferenceStore(),
      review,
      loadModel: loadBundledModel,
      createDetector: createLiveDetector,
    });
  });
}

export function createLiveEnvironment(config: LaunchConfig, variant: AppVariant, localization: Localization = appLocalization(config)): LiveEnvironment {
  const camera = createCameraEnvironment(config.live, { kind: 'real', permissions: visionCameraPermissions, detectCameras: () => detectCameraSet() });
  const services = sharedAppServices(config, variant);
  const premium = sharedPremium(config, variant);
  const share = sharedShareServices(config, services.interactions);
  const sourceConfig = config.frameSource;
  return {
    sourceId: sourceConfig.kind === 'fake' ? sourceConfig.fixtureId : 'camera',
    createSource: (lens: Lens) => createFrameSource(sourceConfig, variant, lens),
    permissions: camera.permissions,
    detectCameras: () => camera.detectCameras(),
    createDetector: (mode) => services.createDetector(mode),
    loadModel: loadBundledModel,
    catalogue: services.catalogue,
    entitlements: services.entitlements,
    openPremium,
    services,
    premiumStatus: premium.controller,
    renderTestControls: () => (
      <>
        <FakeStoreControls setup={premium.setup} />
        <ReviewTestControls fake={services.reviewFake ?? null} trigger={services.reviewTrigger} />
      </>
    ),
    // 007: the stored settings, shared by both screens (contracts/settings-core.md § Adapter).
    settings: services.settings,
    messages: localization.messages,
    locale: localization.formatLocale,
    genderedLocale: localization.genderedLocale,
    direction: localization.direction,
    localization,
    built: BUILT_FEATURES,
    renderPreview: ({ source, lens, mirrored, onError }) =>
      source instanceof CameraFrameSource ? (
        <LiveCameraView source={source} lens={lens} active onError={onError} />
      ) : (
        <FakePreview source={source} mirrored={mirrored} />
      ),
    renderDiagnostics: (props) => (
      <>
        <TestDiagnostics {...props} localization={localization} />
        <StillCacheFiles />
        <ShareTestDiagnostics services={share} />
      </>
    ),
    share: share.environment,
  };
}
