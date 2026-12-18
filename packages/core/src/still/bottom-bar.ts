// The still screen's bottom bar (data-model.md § Bottom bar on the still screen; FR-004, FR-008;
// A-17). Order live, gallery, take-picture, classifier-picker, share; hidden entries collapse.
import type { CameraSet } from '../live/lens.ts';
import { hasAnyCamera } from '../live/lens.ts';
import type { BottomBarEntry, BuiltFeature } from '../live/screen-state.ts';

export function stillBottomBarEntries(cameras: CameraSet | 'unknown', built: ReadonlySet<BuiltFeature>): BottomBarEntry[] {
  // Take Picture is hidden only once the device is known to have no camera (002's rule for 'unknown').
  const hasCamera = cameras === 'unknown' || hasAnyCamera(cameras);
  return [
    { id: 'live', visible: true },
    { id: 'gallery', visible: built.has('gallery') },
    { id: 'take-picture', visible: built.has('take-picture') && hasCamera },
    { id: 'classifier-picker', visible: true },
    { id: 'share', visible: built.has('share') },
  ];
}
