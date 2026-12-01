# Contract: release guard registry

Extends 001's `release-guard` check (001 FR-006). Covers FR-007 to FR-013. Decision: research R-4.

## Files

- `scripts/verify/release-guard/surfaces.json`: the registry (format in [../data-model.md](../data-model.md),
  "Test-only surface").
- `scripts/verify/release-guard/release-guard.ts`: the check runner (moved from
  `scripts/verify/checks/release-guard.ts`; the check id stays `release-guard`, fast and full modes,
  CI job `static`).
- `scripts/verify/release-guard/README.md`: the procedure below, with an example entry.
- `packages/core/src/release-guard/registry.ts`: `parseSurfaceRegistry(value)`,
  `coverageFindings(registry, modules: {path, source}[])`, `markerFindings(registry, files: {path,
  bytes}[], mode: 'test' | 'production')`.

## Passes and failure texts

| Pass | What | Fails with |
|------|------|-----------|
| 1. Registry | JSON valid, names and markers unique, marker format | `surfaces.json: <problem>` |
| 1. Coverage | each `src/testing/` module covered by exactly one entry | `src/testing/<module> is not registered: add it to an entry in scripts/verify/release-guard/surfaces.json (see README.md)` |
| 1. Stale | each entry's modules exist | `surface <name> lists src/testing/<module>, which does not exist: remove it from the registry` |
| 1. Marker in source | each marker occurs in one of its modules | `surface <name>: marker <m> is not in any of its modules` |
| 2. Test bundle | `expo export --platform android --platform ios` with `APP_VARIANT=test`; each marker found in each platform's bundle | `surface <name>: marker <m> is missing from the <platform> test bundle (a marker that is never present proves nothing)` |
| 3. Production bundle | same export with `APP_VARIANT=production`; no marker in any exported file; no fixture file (001) | `surface <name> (<spec> <requirement>): marker <m> found in production bundle <file>` |
| 3. Native (only if any entry has `native: true`) | scan the release APK / iOS app when present | `not-run` part when absent (reported in the reason), never `pass` |

Pass 1 runs before any export, so a registry problem fails in seconds. The generated asset maps are
regenerated (`generateFixtureMap`) before pass 1, as today.

## Report

`artifacts/verify/release-guard/report.json`:

```json
{ "surfaces": [ { "name": "fake-frame-source", "spec": "001-test-ci-foundation", "requirement": "FR-006",
    "markers": ["FACEBREAK_FAKE_FRAME_SOURCE"], "coverage": "pass",
    "testBundle": { "android": "pass", "ios": "pass" },
    "productionBundle": { "android": "pass", "ios": "pass" } } ],
  "unregisteredModules": [], "fixturesInProduction": [], "native": "not-applicable" }
```

The verify log prints one line per surface (`[release-guard] <name>: coverage pass, test pass,
production clean`).

## Procedure to register a surface (in README.md)

1. Put the test-only module under `src/testing/` and its production stub under `src/testing-stub/`
   (001 research A-34).
2. Give it a marker string `FACEBREAK_<SOMETHING>` that the module uses at runtime (for example as a
   `kind` or `id` property value), so the bundler keeps it.
3. Add one entry to `surfaces.json`: name, owning spec and requirement, the marker(s), the module
   path(s). Data surfaces (pseudo-locales) use `kind: "data"` and put the marker in the data itself.
4. Run `npm run verify:fast -- --only release-guard`. It passes only when the marker is in the test
   bundle and absent from production.
