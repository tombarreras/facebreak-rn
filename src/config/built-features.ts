// Entry points compiled into the app (contracts/catalogue.md § Bottom bar and top bar; research
// A-14). Each later feature adds its flag in the same change that adds its screen: gallery and
// take-picture (004), share (005), premium-status (006), settings (007).
import type { BuiltFeature } from '@facebreak/core';

export const BUILT_FEATURES: ReadonlySet<BuiltFeature> = new Set<BuiltFeature>(['gallery', 'take-picture', 'share', 'premium-status', 'settings']);
