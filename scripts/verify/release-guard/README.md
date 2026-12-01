# Release guard

The `release-guard` check (001 FR-006, 009 FR-007 to FR-013) proves that no test-only code or data
reaches a production build. Every test-only surface is registered in [surfaces.json](surfaces.json),
and the check runs three passes over it:

1. **Registry and coverage** (seconds, no build): `surfaces.json` is valid; every module under
   `src/testing/` (generated maps included, `*.test.ts(x)` excluded) is covered by exactly one entry;
   every entry's modules exist; every marker occurs in one of its modules.
2. **Test bundle**: `expo export` with `APP_VARIANT=test` for Android and iOS. Every marker must be in
   each platform's bundle: a marker that is never present proves nothing.
3. **Production bundle**: `expo export` with `APP_VARIANT=production`. No marker may appear in any
   exported file, and no exported file may be identical to a fixture file.

The report is `artifacts/verify/release-guard/report.json`; the log has one line per surface.
Contract: [009 contracts/release-guard.md](../../../specs/009-foundation-amendments/contracts/release-guard.md).

## Registering a test-only surface

1. Put the test-only module under `src/testing/` and its production stub (same exports, no test-only
   behaviour, no marker) under `src/testing-stub/` (001 research A-34). `metro.config.js` swaps them in
   production builds.
2. Give it a marker string `FACEBREAK_<SOMETHING>` (at least 6 characters after `FACEBREAK_`, upper
   case, digits and `_`) that the module uses at runtime, for example as a `kind` or an exported
   constant, so the bundler keeps it. The stub must not contain it.
3. Add one entry to `surfaces.json` (entries sorted by `name`): the name, the owning spec and
   requirement, the marker(s) and the module path(s) relative to `src/testing/`. A path ending in `/`
   covers a folder. Data surfaces such as pseudo-locales use `kind: "data"` and put the marker in the
   data itself. Set `native: true` if the surface includes native code: the guard then also scans a
   release package, and reports that part `not-run` (never `pass`) when there is none.
4. Run `npm run verify:fast -- --only release-guard`. It passes only when the marker is in the test
   bundle of both platforms and absent from production.

### Example: a code surface

```json
{
  "name": "fake-classifier",
  "spec": "003-classification",
  "requirement": "FR-040",
  "kind": "code",
  "markers": ["FACEBREAK_FAKE_CLASSIFIER"],
  "modules": ["fake-classifier.ts"]
}
```

with `export const FAKE_CLASSIFIER_KIND = 'FACEBREAK_FAKE_CLASSIFIER';` used by the fake.

### Example: a data surface (pseudo-locales for 008)

```json
{
  "name": "pseudo-locales",
  "spec": "008-localization",
  "requirement": "FR-030",
  "kind": "data",
  "markers": ["FACEBREAK_PSEUDO_LOCALE"],
  "modules": ["locales/"]
}
```

with each file under `src/testing/locales/` carrying the marker as a value, for example
`{ "_marker": "FACEBREAK_PSEUDO_LOCALE", "greeting": "[Ĥéļļö]" }`, and read at runtime by the code
that loads the pseudo-locale.

## Failure messages

| Failure | Fix |
|---------|-----|
| `surfaces.json: <problem>` | correct the registry |
| `src/testing/<module> is not registered: …` | add the module to an entry (steps above) |
| `surface <name> lists src/testing/<module>, which does not exist: …` | remove the stale path |
| `surface <name>: marker <m> is not in any of its modules` | use the marker at runtime in the module, or fix the registry |
| `surface <name>: marker <m> is missing from the <platform> test bundle …` | make sure the module is imported by the app and the marker is a runtime value |
| `surface <name> (<spec> <requirement>): marker <m> found in production bundle <file>` | test-only code leaked: fix the import or the stub |
