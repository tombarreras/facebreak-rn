// The native licence-list hooks (007 contracts/licenses-build.md § Native hooks; FR-050, FR-053).
// Android: copies scripts/licenses/android-licenses.gradle into android/app and applies it from
// android/app/build.gradle (task facebreakLicenseReport, before preBuild and every JS bundle task).
// iOS: a "Generate licence list" shell build phase before "Bundle React Native code and images".
// Registered in app.config.ts for every variant. Plain TypeScript (no enums or parameter
// properties) so Node can load it with type stripping.
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

import type { ConfigPlugin } from "expo/config-plugins";
import {
  withAppBuildGradle,
  withDangerousMod,
  withXcodeProject,
} from "expo/config-plugins";

export const GRADLE_SCRIPT_SOURCE = "scripts/licenses/android-licenses.gradle";
export const GRADLE_SCRIPT_NAME = "facebreak-licenses.gradle";
export const GRADLE_APPLY_LINE = `apply from: "./${GRADLE_SCRIPT_NAME}" // 007 licence list (plugins/with-license-report.ts)`;
export const IOS_PHASE_NAME = "Generate licence list";
export const IOS_BUNDLE_PHASE_NAME = "Bundle React Native code and images";

export const IOS_PHASE_LINES = [
  "set -e",
  "# 007 FR-050: writes src/licenses/licenses.generated.json before the JS bundle is built.",
  'if [[ -f "$PODS_ROOT/../.xcode.env" ]]; then source "$PODS_ROOT/../.xcode.env"; fi',
  'if [[ -f "$PODS_ROOT/../.xcode.env.local" ]]; then source "$PODS_ROOT/../.xcode.env.local"; fi',
  '"${NODE_BINARY:-node}" "$PROJECT_DIR/../scripts/licenses/generate.ts" --platform ios --pods-acknowledgements "$PODS_ROOT/Target Support Files/Pods-$TARGET_NAME/Pods-$TARGET_NAME-acknowledgements.plist" --podfile-lock "$PROJECT_DIR/Podfile.lock"',
] as const;

/** The script as a pbxproj string value: lines joined with the escape sequence \n, as React Native's own phases are. */
export const IOS_PHASE_SCRIPT = IOS_PHASE_LINES.join("\\n");

/** Appends the apply line to android/app/build.gradle once. */
export function addGradleApply(buildGradle: string): string {
  if (buildGradle.includes(`"./${GRADLE_SCRIPT_NAME}"`)) return buildGradle;
  return `${buildGradle.replace(/\s*$/, "")}\n\n${GRADLE_APPLY_LINE}\n`;
}

interface XcodeProjectLike {
  getFirstTarget(): {
    uuid: string;
    firstTarget: { buildPhases?: { value: string; comment: string }[] };
  };
  pbxNativeTargetSection(): Record<
    string,
    { buildPhases?: { value: string; comment: string }[] } | string
  >;
  addBuildPhase(
    files: string[],
    type: string,
    comment: string,
    target: string,
    options: Record<string, unknown>,
  ): { uuid: string };
}

/** The app target's native target (the one with the React Native bundle phase). */
function appTarget(project: XcodeProjectLike): {
  uuid: string;
  phases: { value: string; comment: string }[];
} {
  const section = project.pbxNativeTargetSection();
  for (const [uuid, target] of Object.entries(section)) {
    if (typeof target === "string" || !target.buildPhases) continue;
    if (
      target.buildPhases.some(
        (phase) => phase.comment === IOS_BUNDLE_PHASE_NAME,
      )
    )
      return { uuid, phases: target.buildPhases };
  }
  const first = project.getFirstTarget();
  first.firstTarget.buildPhases ??= [];
  return { uuid: first.uuid, phases: first.firstTarget.buildPhases };
}

/** Adds the build phase once, placed immediately before the bundle phase. */
export function addIosBuildPhase(project: XcodeProjectLike): void {
  const target = appTarget(project);
  if (target.phases.some((phase) => phase.comment === IOS_PHASE_NAME)) return;
  const { uuid } = project.addBuildPhase(
    [],
    "PBXShellScriptBuildPhase",
    IOS_PHASE_NAME,
    target.uuid,
    {
      shellPath: "/bin/sh",
      shellScript: IOS_PHASE_SCRIPT,
    },
  );
  const index = target.phases.findIndex((phase) => phase.value === uuid);
  const added =
    index >= 0
      ? target.phases.splice(index, 1)[0]
      : { value: uuid, comment: IOS_PHASE_NAME };
  const bundle = target.phases.findIndex(
    (phase) => phase.comment === IOS_BUNDLE_PHASE_NAME,
  );
  if (added)
    target.phases.splice(bundle >= 0 ? bundle : target.phases.length, 0, added);
}

export function withLicenseReport(repoRoot: string): ConfigPlugin {
  return (config) => {
    const withCopy = withDangerousMod(config, [
      "android",
      (c) => {
        const target = join(
          c.modRequest.platformProjectRoot,
          "app",
          GRADLE_SCRIPT_NAME,
        );
        mkdirSync(dirname(target), { recursive: true });
        copyFileSync(
          join(repoRoot, ...GRADLE_SCRIPT_SOURCE.split("/")),
          target,
        );
        return c;
      },
    ]);
    const withApply = withAppBuildGradle(withCopy, (c) => {
      if (c.modResults.language !== "groovy")
        throw new Error(
          "with-license-report: android/app/build.gradle must be Groovy",
        );
      c.modResults.contents = addGradleApply(c.modResults.contents);
      return c;
    });
    return withXcodeProject(withApply, (c) => {
      const project: unknown = c.modResults;
      addIosBuildPhase(project as XcodeProjectLike);
      return c;
    });
  };
}
