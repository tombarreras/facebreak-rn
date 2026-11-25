# Contract: Test Build Launch Arguments and Screen IDs

How automation (Maestro and the verify harness) controls the test and development builds, and
what it can rely on finding on screen. Launch arguments are read with
`react-native-launch-arguments`. The production variant ignores all of them.

## Launch arguments

| Argument | Values | Default | Effect |
|----------|--------|---------|--------|
| `mode` | `app` \| `golden` | `app` | `golden` opens the golden runner instead of the main screen |
| `frameSource` | `camera` \| `fake` | `camera` | Selects the frame source |
| `fixture` | fixture ID, e.g. `synthetic/gradient` | - | Required when `frameSource=fake` |
| `loop` | `true` \| `false` | `true` | Loop a fixture sequence |
| `fps` | 1-30 | `5` | Fake source frame rate |
| `goldenLevel` | `model` \| `pipeline` \| `all` | `all` | Golden runner scope |
| `goldenModels` | comma-separated model names | all | Limit the golden run (debugging only; the verify gate always runs all) |

Maestro example:

```yaml
appId: com.thomasjbarrerasconsulting.faces.test
---
- launchApp:
    clearState: true
    arguments:
      frameSource: fake
      fixture: synthetic/gradient
- extendedWaitUntil:
    visible:
      id: main-screen
    timeout: 60000
```

## Stable testIDs

| testID | Screen | Content |
|--------|--------|---------|
| `main-screen` | Placeholder main screen | Root view (FR-001) |
| `frame-source-id` | Main screen | Text: `camera` or the fixture ID |
| `frame-count` | Main screen | Text: number of frames received so far |
| `frame-source-error` | Error screen | Text includes the error code and fixture ID |
| `golden-runner` | Golden runner | Root view |
| `golden-progress` | Golden runner | `<done>/<total>` |
| `golden-done` | Golden runner | Appears when `golden-results.json` is written. Text: `ok` or `error: <message>` |

These IDs are a contract for every later feature's flows. Renaming one is a breaking change.

## Golden results file

The golden runner writes `golden-results.json` (format in
[golden-formats.md](golden-formats.md)) to the app's documents directory:
- Android: `files/golden-results.json`, read by the harness with
  `adb exec-out run-as com.thomasjbarrerasconsulting.faces.test cat files/golden-results.json`;
- iOS: `<app data container>/Documents/golden-results.json`, found with
  `xcrun simctl get_app_container booted com.thomasjbarrerasconsulting.faces.test data`.
