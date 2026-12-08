# Task 2 Implementation Report — Android packaging and early map PoC

Date: 2026-12-08. Worker: DeepSeek Harness via Orca. Task: `task_3f00aedb834c`,
Dispatch: `ctx_d926c6bc560d`, Run: `run_cec8d28439d8`.
Branch: `stupidniao/runmon-task-2-android-map`. Baseline: `82e9aa5` (Task 1 delivery
`73ecf37` plus record sync `d909eb3` and the authorized Task 2 brief/docs commit).
Report path: `docs/execution/task-2-report.md`.

## Runtime and model

- Worker runtime: DeepSeek Harness (`dsh`) launched by Orca as a supervised worker
  in a child worktree.
- Model identifier exposed to the worker session: `deepseek-flash`.
- Provider route and reasoning effort are not surfaced in the worker session or
  Orca dispatch metadata (`worker-show` reports workspace/state, not model/effort).
  The controller should confirm the actual provider/model/effort from its dispatch
  configuration; this report does not guess them.

## Status at handoff

The engineering deliverable is implemented on the task branch and opened as
[PR #4](https://github.com/stupidniao/run-mon/pull/4): Capacitor Android project,
packaged-resource configuration guards, MapLibre synthetic-route map PoC with
mainland-China and overseas fixtures, offline plain-color fallback, GPU/context
error handling, native build scripts, CI Web checks plus a real Android debug-build
job, and synchronized documentation. CI passed both jobs on the implementation head
`e0633ca` (run `48013460698`), including a real Gradle debug APK. The report-only
follow-up commit re-runs the same workflow; its head/run/artifact values are
recorded in the Orca completion message and PR checks.

The branch also merged the controller's V1 parallel-authorization documentation
baseline `1f2f82c` on top of the implementation, resolving shared-doc conflicts so
both the actual Task 2 state and the global Tasks 2–7 authorization remain visible.
That merge commit and its post-merge CI run are recorded in the Orca completion
message; no sibling Task 3–7 implementation is included in this PR.

Controller review then requested two bounded fixes: post-style provider source/tile
failures must fall back visibly instead of staying falsely ready, and the packaged
Manifest guard must reject cleartext enablement with either XML quote style. Both
were implemented with red/green regressions and a browser source-failure check; the
debug-signing wording was also corrected. Before final readiness, latest
`origin/main` (`7cf996c`, Task 5A PR #5) was merged and the shared docs conflicts
were resolved to retain both Task 2 state and the Task 5A/main authorization; the
final branch therefore also runs main's playback tests. Controller review/docs
baseline `aa699f5` (Task 2/3/5A review records and Task 5A delivery status) was then
merged before final readiness; controller-owned records were preserved unchanged.
Latest `origin/main` `4d4e6e5` (Task 3 PR #6, pure GPX/core/geo packages) was then
merged; package/lockfile conflicts were resolved preserving both accepted dependency
sets, and the final branch runs 170 tests across 9 files. Task 3 acceptance records
are still being finalized and are not claimed here. Post-fix head/CI/APK values are
recorded in the Orca completion message and PR checks.

Not delivered or not verified: physical-device install/launch, Android WebView/GPU
behavior, lifecycle, same-signature upgrade, mainland/overseas field network and
coordinate alignment. No local Gradle/native compilation was possible because this
host has no JDK or Android SDK. ADR-006 remains `Proposed / physical-device PoC
pending`; full Task 2 is not complete.

## Implementation summary

- **Capacitor Android packaging.** Added `apps/client/capacitor.config.ts` with
  `appId: 'dev.runmon.app'`, `appName: 'RunMon'`, `webDir: 'dist'`, and mixed
  content disabled. Generated `apps/client/android/` with
  `@capacitor/cli@9.1.1`; committed native sources, Gradle wrapper
  (`gradlew`, `gradlew.bat`, wrapper JAR, `gradle-wrapper.properties`), and ignored
  generated Web copies/build outputs/local SDK paths. The generated template is
  Gradle `9.8.2`, AGP `9.4.1`, compile/target SDK `37`, min SDK `26`, Java 21.
- **Map PoC.** `apps/client/src/map/MapView.tsx` keeps the public entry
  `MapView({ track })` with `[longitude, latitude]` WGS84 pairs. It renders a
  GeoJSON synthetic line and an original plain circle start marker, fits the
  route, and reinstalls sources/layers after style changes. It also falls back to
  the bundled style on provider source/tile errors after the remote style has
  loaded (including offline panning), ignores repeated errors while already on the
  fallback, and recovers through the retry action. MapLibre `6.21.0` is loaded as
  ESM with the Vite worker URL setup required by v6.
- **Configurable provider/style.** Default style is no-key OpenFreeMap Liberty;
  `VITE_MAP_STYLE_URL` overrides it from ignored local configuration. Visible
  OpenStreetMap/OpenFreeMap/MapLibre attribution is always rendered; the style's
  own attribution control also appears.
- **Fallback and errors.** Bundled `offline-style.json` (style spec v8, no sources,
  glyphs, or sprite) replaces a failed remote style while retaining the route and
  showing a non-blocking retry. Constructor/WebGL2 failure and WebGL context loss
  show visible error states with retry; the library and disabled Import GPX entry
  stay usable. Unmount disposes the map, listeners, and canvas handler; StrictMode
  leaves one live map.
- **Fixtures and shell.** Added synthetic mainland (Beijing Olympic Forest Park) and
  overseas (Hyde Park, London) fixtures with a region select in the existing
  shell. Task 1's heading, empty library, and disabled import entry are preserved;
  `App.test.tsx` retains the three original assertions and adds map-section checks.
- **Guards and scripts.** `apps/client/scripts/check-native-config.mjs` validates
  the evaluated source config (pre-sync via `cap config --json`) and the generated
  packaged `capacitor.config.json` + `AndroidManifest.xml` (post-sync, rejecting
  `server.url`, cleartext, non-HTTPS scheme, mixed content, and
  `usesCleartextTraffic` regardless of single/double quotes or whitespace). `preflight-android.mjs` checks Node 24+, Java 21+, the
  Android SDK platform/build-tools, and the Gradle wrapper with actionable errors.
  Root scripts: `pnpm android:sync` and `pnpm android:build`; client adds
  `dev:live` on explicit port 5174.
- **CI.** Retained the Web quality job and added an `Android debug APK` job
  (Temurin 21, Android SDK 37/build-tools 37.0.0/platform-tools, `pnpm
android:build`, SHA-256, artifact upload). Least privilege remains
  `contents: read`.
- **Docs.** Added `docs/poc/android-map.md`, `docs/adr/ADR-006-map-rendering.md`,
  this report, and a dated Task 2 toolchain update. Updated README, AGENTS project
  context/docs index, PRD, TECH_DECISION, V1 design, plan status, and
  ORCA_WORKFLOW. Controller-owned `docs/execution/task-2-android-map.md` and the
  immutable briefs were not rewritten.

## Versions selected

| Component             | Version / choice                                    |
| --------------------- | --------------------------------------------------- |
| Node.js               | `24.23.0` (pinned, task-local)                      |
| pnpm                  | `11.9.0` (pinned)                                   |
| `@capacitor/core`     | `9.1.1`                                             |
| `@capacitor/android`  | `9.1.1`                                             |
| `@capacitor/cli`      | `9.1.1` (dev)                                       |
| MapLibre GL JS        | `6.21.0`                                            |
| Gradle wrapper        | `9.8.2`                                             |
| Android Gradle Plugin | `9.4.1`                                             |
| Java (CI)             | Temurin `21`                                        |
| Android SDK           | platform `37`, build-tools `37.0.0`, min SDK `26`   |
| Vite / Vitest / TS    | `8.4.1` / `5.1.2` / `6.0.3` (unchanged from Task 1) |

Upstream references checked during implementation:

- Capacitor environment setup: <https://capacitorjs.com/docs/getting-started/environment-setup>
- Capacitor 9 upgrade guide: <https://capacitorjs.com/docs/updating/9-0>
- MapLibre GL JS v5→v6 migration (ESM-only, `setWorkerUrl`, WebGL2 requirement,
  `GPUInitializationError`): <https://maplibre.org/maplibre-gl-js/docs/guides/v5-to-v6-migration-guide/>
- OpenFreeMap quick start: <https://openfreemap.org/quick_start/>
- OpenFreeMap public instance/no-key terms: <https://github.com/hyperknot/openfreemap>
- OSM attribution: <https://www.openstreetmap.org/copyright>
- `android-actions/setup-android`: <https://github.com/android-actions/setup-android>
- Android Gradle Plugin releases: <https://developer.android.com/build/releases/gradle-plugin>

## Red / green evidence

### Map integration tests (written first)

Command:

```sh
pnpm --filter @runmon/client exec vitest run \
  src/map/map-config.test.ts src/map/fixtures.test.ts \
  src/map/MapView.test.tsx scripts/check-native-config.test.mjs
```

Red before the map helpers/view existed (all four files failed because the modules
were absent; no tests executed):

```text
FAIL src/map/map-config.test.ts
Error: Failed to resolve import "./map-config" from "src/map/map-config.test.ts".
FAIL src/map/fixtures.test.ts
Error: Failed to resolve import "./fixtures" from "src/map/fixtures.test.ts".
Test Files 4 failed (4); Tests no tests
exit 1
```

After implementing the helpers, fixtures, view, and guard, the focused suite went
green (15 tests at that point; 18 focused tests after the review fixes). The guard suite then exposed one real behavior mistake — the
mixed-content rejection message did not contain the asserted "mixed content"
wording — and the implementation message was corrected before the suite passed.
No production behavior was written before its failing test.

As a mutation check that the guard tests really exercise the guard, the
`server.url` rejection branch was temporarily disabled (`if (false && ...)`) and
the suite was rerun: three tests failed (`rejects a packaged development server
URL`, `rejects a copied packaged config…`, `exits non-zero for an unsafe packaged
fixture…`). The branch was restored and all six guard tests passed again. No
mutation remains in the committed code.

### Controller review regressions

Red for the post-style provider failure (two new tests failed because an error after
`style.load` was ignored and no fallback style was requested):

```text
FAIL src/map/MapView.test.tsx > falls back when provider tiles fail after the remote style has loaded...
AssertionError: expected [] to have a length of 1 but got +0
FAIL src/map/MapView.test.tsx > ignores repeated provider errors while falling back and recovers through retry
Tests  2 failed | 9 passed (11)
```

Green after implementing the shared remote/failure path (fallback on style, source,
or tile errors while remote; ignored while already offline; retry recovery):

```text
Test Files  2 passed (2)
Tests       18 passed (18)   # MapView 11 + native-config guard 7
```

Red for the single-quoted Manifest (validator accepted it):

```text
FAIL scripts/check-native-config.test.mjs > rejects single-quoted or spaced cleartext enablement...
AssertionError: expected '' to match /usesCleartextTraffic/
Tests  1 failed | 6 passed (7)
```

Green after accepting either XML quote style with optional whitespace:

```text
Test Files  1 passed (1)
Tests       7 passed (7)
```

The native-config regression exercises the pure validator, `checkPackagedConfig`
with a safe JSON config plus unsafe single-quoted Manifest on disk, and the CLI exit
status. The MapView regression asserts the fallback style, retained route, one map
instance, repeated-error suppression, retry recovery, and disposed-map silence.

### Full suite

On the final branch after merging latest `origin/main` (Task 5A PR #5 and Task 3
PR #6):

```text
apps/client              Test Files  7 passed (7)   Tests  82 passed (82)
packages/geo-engine      Test Files  1 passed (1)   Tests  11 passed (11)
packages/activity-engine Test Files  1 passed (1)   Tests  77 passed (77)
```

The Task 2-era suite was 29 tests in 5 files; main's Task 5A playback tests and Task 3
parser/segment tests were added without changing Task 2 tests.

Task 1's three shell assertions still pass; `App.test.tsx` adds map-section and
attribution checks. `MapView.test.tsx` covers:

1. synthetic line/start-marker installation and fit after style load;
2. remote style failure → bundled plain background, route retained, retry shown;
3. retry of the configured remote style from fallback;
4. GPU constructor failure → visible alert/retry with the library still usable;
5. WebGL context loss → retry rebuilds and disposes the old map;
6. style reload reinstalls the latest track after a fixture switch;
7. fallback after a fixture switch keeps the latest track;
8. unmount disposes the map and listeners;
9. StrictMode leaves exactly one live map.

The native-config guard tests cover a valid packaged config, a dev `server.url`,
`server.cleartext`, mixed content, manifest cleartext, an unsafe copied config on
disk, missing generated files, and CLI exit codes for safe/unsafe fixtures. They
exercise the generated-file path and exit behavior rather than asserting source
text.

## Commands and results

| Command                                          | Result                                                                                                                                          |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm format:check`                              | Pass                                                                                                                                            |
| `pnpm lint`                                      | Pass; generated Android Web copies/build dirs narrowly excluded                                                                                 |
| `pnpm typecheck`                                 | Pass; strict TypeScript                                                                                                                         |
| `pnpm test`                                      | Pass; 170/170 tests in 9 files on the final branch (29 Task 2-era + main's Task 5A and Task 3 suites)                                           |
| `pnpm build`                                     | Pass; Vite production build                                                                                                                     |
| `pnpm check`                                     | Pass (exit 0); format → lint → typecheck → test → build                                                                                         |
| `pnpm android:sync`                              | Pass; source config guard → `cap sync android` → generated config/manifest guard                                                                |
| Generated packaged config inspection             | `dev.runmon.app`, `RunMon`, `webDir: dist`, no `server` block; manifest has no cleartext attribute                                              |
| `pnpm android:build` on this host                | Exit 1 in preflight: "No Java runtime found" and "No Android SDK found" with actionable details                                                 |
| `node scripts/preflight-android.mjs`             | Exit 1 with the same missing JDK/SDK messages                                                                                                   |
| Browser check (headless Chrome `158.0.8127.108`) | Remote style/tiles rendered; both fixtures rendered; blocked network fell back; retry recovered; context loss and WebGL-disabled errors visible |
| Local Gradle/native APK build                    | Not run; no JDK/SDK on this host                                                                                                                |
| Clean-source frozen install + `pnpm check`       | Pass in a temporary `git archive HEAD` checkout (no `node_modules`/`dist`); install and 26/26 tests succeeded at that pre-review point          |
| Clean-source `pnpm android:sync`                 | Pass in the same checkout; generated config/assets inspected and matched the guard                                                              |
| GitHub Actions CI (head `e0633ca`)               | Web quality checks pass; Android debug APK job passes; APK artifact downloaded and inspected                                                    |
| Post-review focused regressions                  | 18/18 focused tests pass (MapView 11 + native-config guard 7)                                                                                   |
| Post-review full `pnpm check`                    | Pass; 29/29 tests in 5 files                                                                                                                    |

Exact local preflight output:

```text
[android-preflight] Android build prerequisites are not satisfied:
 - No Java runtime found. Install JDK 21 (for example Eclipse Temurin 21) and set JAVA_HOME, or use the JDK bundled with Android Studio.
 - No Android SDK found. Set ANDROID_HOME or ANDROID_SDK_ROOT, or add sdk.dir to apps/client/android/local.properties.
[android-preflight] CI uses Temurin JDK 21 and Android SDK 37; see docs/poc/android-map.md for the full procedure.
```

This is an intentional failure, not a successful build.

## Browser observations

Environment: macOS arm64 (Apple M4 Pro), Google Chrome `158.0.8127.108` headless
(`--headless=new`), Vite production preview on `127.0.0.1:4174`, WebGL2 available.
Reported renderer: `ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Pro,
Unspecified Version)` — hardware-backed, not SwiftShader. This is desktop evidence
only, not phone/WebView evidence.

- Initial load: OpenFreeMap Liberty style and tiles loaded (six
  `openfreemap` resource entries), no fallback/error status, map attribution
  control visible (`MapLibre | OpenFreeMap © OpenMapTiles Data from OpenStreetMap`),
  static attribution line visible, and the Import GPX entry present.
- Mainland fixture: rendered around Beijing with the red synthetic line and yellow
  start marker. Switching the select to Overseas refitted to Hyde Park, London,
  with the same layers and updated fixture description.
- Network failure: after the app had loaded, blocking
  `tiles.openfreemap.org` and reloading produced the bundled plain background with
  the route still visible, the fallback message, and the **Retry map tiles**
  control. The library and import entry remained visible.
- Post-style/source failure (review regression): with cache disabled and the style
  JSON allowed (`styles/liberty` returned HTTP 200, sprites also returned 200),
  blocking the vector-source request `*://tiles.openfreemap.org/planet*` produced
  the same non-blocking fallback, retained the synthetic route and start marker,
  and left one map instance. Unblocking and clicking **Retry map tiles** cleared
  the fallback and rendered the vector map; the source request then returned 200.
  This is the missing post-style provider-failure browser evidence; it remains
  desktop evidence, not phone evidence.
- Recovery: unblocking and clicking retry re-requested the remote style, cleared
  the fallback status, and rendered the vector map again.
- Context loss: `WEBGL_lose_context.loseContext()` produced the visible
  context-loss alert and retry control.
- GPU failure: a separate headless Chrome run with `--disable-webgl
--disable-webgl2` reported `webgl2: false`, showed the WebGL2/GPU error text and
  retry button, and kept the library/Import GPX entry usable.
- Two console 404s were favicon requests, not map/style failures.

Coordinates/network conclusion: OpenFreeMap style and a sample vector tile
responded with `access-control-allow-origin: *` from this host on 2026-12-08. This
proves local CORS/reachability only. Mainland-China and overseas target-network
availability and field alignment were **not** tested.

## APK provenance and CI

The Android job is `.github/workflows/ci.yml` → `Android debug APK`. It installs
Temurin JDK 21 and Android SDK `platforms;android-37.0` + `build-tools;37.0.0`,
runs `pnpm android:build`, SHA-256 hashes
`apps/client/android/app/build/outputs/apk/debug/app-debug.apk`, and uploads the APK
plus `apk-sha256.txt` as `runmon-android-debug-apk` (14-day retention).

The first CI attempt failed in SDK setup because Google exposes the API 37 platform
as `platforms;android-37.0` (minor-version package) rather than
`platforms;android-37`. The workflow and preflight were corrected in `e0633ca`; the
Web job was already green on that first run.

Green run for implementation head `e0633ca`:

- Run: <https://github.com/stupidniao/run-mon/actions/runs/48013460698>
- Jobs: [Web quality checks](https://github.com/stupidniao/run-mon/actions/runs/48013460698/job/147296709681)
  passed; [Android debug APK](https://github.com/stupidniao/run-mon/actions/runs/48013460698/job/147296709348)
  passed.
- Artifact: `runmon-android-debug-apk` (artifact ID `16145579589`, 4,799,328 bytes,
  expires 2026-12-22):
  <https://github.com/stupidniao/run-mon/actions/runs/48013460698/artifacts/16145579589>
- APK filename: `app-debug.apk` (5,165,973 bytes).
- APK SHA-256: `8cfb9c24cd764ede59b4528f2f0e398571e5d2bd04b22e0e1c6e5d42b3c1703c`
  (also in the artifact's `apk-sha256.txt`).

The downloaded artifact was inspected locally: the APK contains
`assets/capacitor.config.json` with `appId: dev.runmon.app`, `appName: RunMon`,
`webDir: dist`, `android.allowMixedContent: false`, and **no `server` block**; it
contains the bundled `assets/public/index.html`, MapLibre worker, and production
assets. No APK was produced locally. The artifact is a **debug-signed** internal
build (Android debug signing config), not an unsigned artifact and not a release or
deployment. The report-only follow-up commit re-runs the
same workflow; the final head and its run/artifact/hash are reported through Orca
and the PR checks.

## Manual device and region checks — pending

Not performed; no device is available. See
`docs/poc/android-map.md` for the full checklist. All items remain **pending**:

- [ ] APK launch with no dev server; first launch in airplane mode.
- [ ] Pan/zoom and coordinate alignment for mainland and overseas fixtures.
- [ ] Mainland-China network reachability/style/tile loading and overseas network.
- [ ] Device WebGL2 capability, GPU renderer record, context-loss recovery.
- [ ] Lifecycle background/foreground/rotation without duplicate maps.
- [ ] Live Reload over ADB reverse in debug only, then a clean normal sync/build.
- [ ] Same app ID/signature normal upgrade, including whether a later CI debug APK
      can replace an earlier CI debug APK (debug keystore continuity unverified).
- [ ] Visible attribution on the device.

## Limitations and non-claims

- No local Java/Android SDK, so no local Gradle compilation or APK; CI is the
  intended native-build evidence.
- No phone: device, WebView, GPU, lifecycle, upgrade, and regional field checks are
  not passed.
- MapLibre is not accepted; ADR-006 remains Proposed.
- Debug-signed artifact only, using a runner-local debug keystore; no release
  signing, Play publishing, or deployment. CI debug certificate continuity and
  same-signature upgrade are unverified.
- MapLibre v6 requires WebGL2; the app reports that limitation rather than
  repairing it with a style swap.
- The offline fallback is not offline map tiles or PWA offline installation.
- Bundle size increased to ~1.30 MB minified JS (~366 KB gzip) plus a ~524 KB
  MapLibre worker; device performance is unmeasured.
- OpenFreeMap is a donation-funded public service with no SLA; mainland
  availability is unverified, and switching providers requires updating
  attribution and possibly CORS/token handling.
- No GPX import, storage, replay, H3, fog, cities, Fit/integrations, game systems,
  accounts, cloud sync, backup/restore, or location permissions were added.

## Documentation, formatting, and repository hygiene

- Generated Android Web copies, build outputs, `local.properties`, and the
  generated Cordova module are Git-ignored; the Gradle wrapper JAR is committed.
- ESLint/Prettier exclusions are limited to generated build/copy paths plus the
  immutable task briefs and controller-owned execution ledgers. The Task 2 brief
  was not modified; excluding it from formatting preserves that boundary.
- No credentials, tokens, keystores, real GPS, or private data were added. The
  synthetic fixtures are hand-authored and clearly labeled.
- `pnpm-workspace.yaml` gained `minimumReleaseAgeExclude` entries for the three
  exact Capacitor packages, matching pnpm's supply-chain policy behavior.

## Commits and PR

- Implementation: `307c795` (`feat: add Android packaging and map PoC`).
- Report evidence: `1d3bad0` (`docs: record Task 2 implementation evidence`).
- CI SDK package fix: `e0633ca` (`fix(ci): install Android API 37.0 platform package`).
- V1 parallel-authorization baseline `1f2f82c` merged into the branch; the merge
  commit and its CI are recorded in the Orca completion message.
- Latest `origin/main` (`7cf996c`, Task 5A PR #5) merged before final readiness; its
  merge commit and final CI/APK are reported through Orca.
- Controller review/docs baseline `aa699f5` merged after the review fixes; the merge
  commit is reported through Orca and adds controller-owned review records only.
- Latest `origin/main` `4d4e6e5` (Task 3 PR #6) merged before final readiness; the
  lockfile was regenerated with both accepted dependency sets and final CI/APK are
  reported through Orca.
- Final report/CI-link commit: recorded in the Orca completion message.
- PR: <https://github.com/stupidniao/run-mon/pull/4> (base `main`, non-draft).

The worker does not merge or approve the PR. Controller review and squash merge
remain separate; a merge does not complete the pending device PoC or promote
MapLibre.
