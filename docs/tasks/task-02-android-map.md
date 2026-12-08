# Task 2: Android packaging and early map PoC

## Assignment and user decisions

You are the DeepSeek Harness implementation worker. Work only in your new Orca child worktree/task branch, from the committed controller baseline. The controller owns design rulings, review, CI acceptance, and squash merge; you implement, test, update related docs, and create the PR. Read this brief first, root `AGENTS.md`, and `docs/ORCA_WORKFLOW.md`.

The user authorized Task 2 and explicitly chose: **no physical Android device for now; generate the APK first, and leave physical-device acceptance pending. Maps must cover both mainland China and overseas usage.** This is an authorized engineering-delivery stage, not approval to mark the full Android/MapLibre device PoC passed. The user subsequently authorized Tasks 3–7 in separate workers; this worker remains assigned Task 2 only. Preserve the expanded authorization and sibling ownership in [parallel ledger](../execution/v1-parallel-plan.md); do not change their source files or controller ledger.

## Existing baseline and environment

- Main includes Task 1 application delivery `73ecf37` and record sync `d909eb3`. Preserve its React/Vite/strict TypeScript, pnpm scripts, CI, three shell tests, disabled GPX import entry, and user workflow rules.
- Node `24.23.0` and pnpm `11.9.0` are pinned. A task-local toolchain existed at `/tmp/runmon-toolchain/node-v24.23.0-darwin-arm64/bin` and `/tmp/runmon-toolchain/pnpm/node_modules/.bin`; inspect before using. Do not change global Node/pnpm defaults.
- Controller preflight found no available Java runtime, Android SDK/adb/sdkmanager, or Android Studio. Inspect again and report actual findings. Prepare a reproducible Android build in CI, using compatible JDK/SDK versions and the generated Gradle wrapper. An APK built by GitHub Actions is acceptable for this user-requested stage. Local task-scoped tooling from official sources is allowed when useful; do not require installing a desktop IDE just to build in CI, silently change global tool defaults, or claim local native validation if it did not run.
- There is no phone attached for this task's acceptance. Do not wait for one before implementing, creating a PR, or producing the APK. Preserve all pending manual checks explicitly.
- Other workspaces may run dev servers (Task 1 preview used 4173). Use a free port and do not stop unrelated processes.

## Scope, files, and interfaces

Create `apps/client/capacitor.config.ts` and the generated `apps/client/android/` project including executable Gradle wrapper and wrapper JAR. Add `apps/client/src/map/{MapView.tsx,map-config.ts,offline-style.json,MapView.test.tsx}`; small focused map helpers/fixtures/test files are allowed if needed for clear responsibilities. Create `apps/client/scripts/check-native-config.mjs` and its meaningful tests, `docs/poc/android-map.md`, `docs/adr/ADR-006-map-rendering.md`, and `docs/execution/task-2-report.md`. Modify client/root scripts, app wiring, lockfile/workspace settings as needed, quality configuration for generated files, README, current-state docs, and CI.

- Keep public entry `MapView({ track }: { track: readonly [number, number][] }): React.JSX.Element`, with coordinates `[longitude, latitude]`. Initially render synthetic route(s), not imported GPX. Avoid empty domain packages.
- Produce root `pnpm android:sync`: Web production build, packaged-config checks, Capacitor Android sync, and validation of generated packaged config.
- Produce root `pnpm android:build`: production-safe sync followed by Gradle debug APK build. On a host with missing JDK/SDK, fail with actionable prerequisite details rather than a misleading success.
- Add/retain CI Web quality checks and a real Android debug-build job. Upload the generated APK as a GitHub Actions artifact and report exact artifact/run links and APK filename/hash when available. This is an internal debug artifact, not a public release or deployment.
- Use app ID `dev.runmon.app`, app name `RunMon`, and `webDir: 'dist'`. Keep app ID stable once users install it. Commit native source/build scripts, not local SDK paths, generated build outputs, signing secrets, or private keystores.
- Do not implement GPX parsing/import, persistent activity storage, replay controls, H3, fog, cities, FIT/integrations, game/content systems, accounts, cloud sync, backup/restore, or location recording/permissions.

## Required implementation behavior

1. Select mutually compatible stable Capacitor core/CLI/Android and MapLibre versions; verify official/registry requirements and pin them. Capacitor 9.1.1 is a previously researched candidate, not permission to ignore compatibility. Preserve the existing Node pin unless a concrete incompatibility is reported to the controller.
2. Add a clearly labeled map PoC section to the existing shell with a synthetic route and original simple marker. Keep the library/disabled import entry accessible when the map fails. A button/select to switch the mainland/overseas synthetic fixture is sufficient; no full navigation system or new UI framework.
3. Use a configurable vector style/provider with visible required attribution, compatible style schema, and source links documenting permitted usage. Evaluate an accessible no-key candidate such as OpenFreeMap; do not embed server secrets. Any public browser token must be documented as public and supplied through ignored local configuration, not committed credentials.
4. Both mainland-China and overseas usage are required. Include synthetic WGS84 fixtures for a mainland location and an overseas location, preserving `[lng, lat]` ordering and fitting the route sensibly. Explain how to configure/switch provider, target-network and origin/CORS restrictions, attribution, and coordinate assumptions. Do not claim mainland and overseas network availability or field alignment from a single host request. Those field checks remain pending without relevant evidence.
5. Bundle a dependency-free plain-color MapLibre style with no remote style/glyph/sprite/tile requirement. A remote style load failure switches to this local background, keeps the synthetic track/marker, and shows a non-blocking status/retry option. It must work for an already-loaded Web app and a first-launch packaged Android app without tile network; do not claim Web/PWA offline installation.
6. Handle MapLibre constructor/GPU failure and WebGL context loss visibly with retry, while preserving the surrounding shell. A GPU initialization failure cannot be repaired by merely swapping styles; report the GPU limitation honestly. Dispose listeners/map instances on unmount and avoid duplicates under React StrictMode. Reinstall synthetic layers after a style reset/fallback as needed.
7. Keep Live Reload an explicit development-only opt-in with a documented command and free-port/ADB-reverse procedure. A normal `android:sync`/`android:build` and CI APK must use bundled resources and reject any packaged `server.url` or enabled cleartext development setting. Test the validation with safe/unsafe fixture configs, and inspect the generated `android/app/src/main/assets/capacitor.config.json`; do not rely only on the source TypeScript config or yesterday's copied assets.
8. Keep the GitHub CI least-privilege and retain existing quality checks. If generated Gradle/native source needs formatting/lint exclusions, scope them narrowly and document why. Never skip all tests, use pass-with-no-tests to hide failures, suppress build failures, or mark an unrun job passed. Keep build scripts reproducible under the pinned Node/pnpm and selected native toolchain.

## Test and evidence cycle

- Write failing map integration tests first: remote style failure falls back to local background and retains route/UI, constructor/GPU/context error shows retry with library still accessible, style changes reattach the route without cross-instance stale updates, and unmount/retry cleans resources. Mock only the WebGL/map boundary where jsdom cannot provide it; assert user-visible behavior rather than reproducing mock implementation internals.
- Write native-config guard tests for a valid bundled-resource config, a deliberately invalid dev `server.url`, cleartext enablement, and unsafe generated/copied config. Confirm red before implementing guards/behavior, then green. Do not write tests that merely assert generated file text or duplicate config logic.
- Run focused tests while iterating, then full `pnpm check`. Preserve Task 1's shell assertions, or adapt only harmless layout-related queries while retaining their behavior.
- Build/sync the native project. If local Android tools are unavailable, record that local `android:build` preflight accurately reports them and use CI's real Gradle build to generate the APK. Do not claim a mocked native build as evidence. Keep final CI run associated with the reported final PR head.
- Inspect the Web map in a real browser when available: remote vector style and both synthetic fixtures, blocked-network fallback after page load, retry, and error handling. Record actual GPU/browser/network conditions and whether software rendering was used. Never substitute this for phone evidence.
- Create a manual device checklist covering packaged APK launch without a dev server, first-launch airplane mode, pan/zoom and coordinate alignment in both regions, WebGL capability/context recovery, app lifecycle, Live Reload (debug only), normal same-ID/signature upgrade, and visible attribution. Mark each unperformed device/field check **pending**.
- ADR-006 remains `Proposed / physical-device PoC pending`. User-approved engineering delivery may be reviewed/merged after Web/native CI and the APK artifact pass; full Task 2/device validation and promotion of MapLibre remain pending. In the original plan do not tick the whole physical-device step merely because compilation passes.

## Documentation and delivery

Keep README, AGENTS project context, PRD/TECH_DECISION execution notes, V1 design/plan, and `docs/poc/toolchain.md` consistent with what is now implemented versus pending. The Task 1 toolchain record is historical; add a dated Task 2 update rather than pretending its initial environment findings were current forever. Preserve the current authorization for Tasks 2–7 and independent sibling ownership; your implementation remains Task 2 only. Fetch/merge latest main and resolve shared docs/lockfile conflicts before PR readiness, without force-pushing or dropping another worker's accepted changes.

Controller owns `docs/execution/task-2-android-map.md`; do not rewrite it. Worker owns `docs/execution/task-2-report.md`. Capture model/provider/effort used, selected versions and upstream references, red/green evidence, commands/results, final commits, browser observations, APK artifact/build provenance, limitations, and the pending phone/region checks. Do not expose credentials or private GPS. Keep immutable task brief unchanged; exclude it from formatting only if necessary and explain that narrow exclusion.

Commit implementation and report, push your new task branch, and create a non-draft PR to `main` once the engineering deliverable and APK build are ready for controller review. If a concrete CI/tooling issue prevents readiness, report it and preserve pending status; do not bypass checks or wait silently. Use `--body-file` for PR text. The existing SSH GitHub identity may be used if the HTTPS token lacks workflow scope, without changing global Git auth/settings.

Report PR URL, final head SHA, checks, APK/run/artifact links, and specific blockers via the supplied Orca protocol. Do not merge/approve the PR, change repository rules, delete branches/worktrees, create additional workers, install on a device, publish a release, or start another task. Ask the coordinator through Orca only when a decision materially affects this scope; ordinary implementation choices are yours.

## Initial research references

- Capacitor setup: <https://capacitorjs.com/docs/getting-started/environment-setup>
- Capacitor 9 migration: <https://capacitorjs.com/docs/updating/9-0>
- OpenFreeMap MapLibre/Vite guide: <https://openfreemap.org/quick_start/>
- MapLibre v6/WebGL2 guide: <https://maplibre.org/maplibre-gl-js/docs/guides/v5-to-v6-migration-guide/>

Verify selected versions and the provider's current terms/requirements during implementation; source links are starting points, not PoC results.

Placement: this machine (local), this project is set up here and this Run already works there.
