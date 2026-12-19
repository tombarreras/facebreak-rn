// The process-wide share services (005 contracts/share-ui.md § Adapters): one composer, target and
// recorder shared by the live and still screens, so a `shareScript` is consumed across both and the
// test diagnostics count every share. Production builds get the recording target's stub, which
// passes the system share target and the composer through.
import type { LaunchConfig } from '../../adapters/launch-args';
import type { ShareComposer } from '../../adapters/share/share-composer';
import { createShareComposer } from '../../adapters/share/share-composer';
import type { ShareFiles } from '../../adapters/share/share-files';
import { SHARE_FILES } from '../../adapters/share/share-files';
import { systemShareTarget } from '../../adapters/share/system-share-target';
import { createShareTestSetup } from '../../testing/recording-share-target';
import type { InteractionCounter } from '../app-services';
import type { ShareEnvironment, ShareRecorder, ShareTestSetup } from './share-environment';

export interface ShareServices {
  readonly environment: ShareEnvironment;
  /** Test builds: what the share diagnostics show; null in production. */
  readonly recorder: ShareRecorder | null;
  readonly interactions: InteractionCounter;
  readonly files: ShareFiles;
}

export function createShareServices(setup: ShareTestSetup, interactions: InteractionCounter, composer: ShareComposer = createShareComposer(SHARE_FILES.pathFor), files: ShareFiles = SHARE_FILES): ShareServices {
  return {
    environment: {
      composer: setup.wrapComposer(composer, files.pathFor),
      target: setup.target,
      files,
      interactions,
      noteTap: (sequence) => setup.noteTap(sequence),
    },
    recorder: setup.recorder,
    interactions,
    files,
  };
}

let shared: ShareServices | null = null;

/** One per process (both screens). */
export function sharedShareServices(config: Pick<LaunchConfig, 'shareScript'>, interactions: InteractionCounter): ShareServices {
  shared ??= createShareServices(createShareTestSetup(config.shareScript, systemShareTarget), interactions);
  return shared;
}

/** Tests only. */
export function resetShareServices(): void {
  shared = null;
}
