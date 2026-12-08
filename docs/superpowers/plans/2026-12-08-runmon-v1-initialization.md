# RunMon V1 Initialization and Replay Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Initialize the repository and deliver an Android-first, local GPX library with compressed map replay.

**Architecture:** A pnpm monorepo contains one React/Vite/Capacitor client and focused TypeScript packages for activity data, GPX parsing, replay geometry, and repository adapters. Worker-based processing keeps parsing off the UI thread; MapLibre and native persistence remain subject to explicit Android validation gates.

**Tech Stack:** TypeScript, React, Vite, Capacitor, MapLibre GL JS, SQLite candidate plugin, Dexie, Vitest, React Testing Library, Playwright, pnpm, GitHub Actions. Exact mutually compatible stable versions are selected and locked during initialization.

**Spec:** [V1 GPX replay design](../specs/2026-12-07-v1-replay-design.md), with [technical decisions](../../TECH_DECISION.md) and [technical review](../../reviews/2026-12-08-tech-decision-review.md).

**Status:** Task 1 is delivered through [PR #2](https://github.com/stupidniao/run-mon/pull/2), squash merged into `main` as `73ecf37459c4754c2cd48ea65d39fe16c7acdcc5` after controller review, the requested documentation fix, and successful GitHub Web CI. Check evidence uses pinned Node 24.23.0 and pnpm 11.9.0 in the [pilot record](../../execution/task-1-pilot.md) and [Task 1 report](../../execution/task-1-report.md). Tasks 2–7 are authorized for staged engineering execution through separate DeepSeek workers; the [parallel plan](../../execution/v1-parallel-plan.md) records actual dispatch state and controller review/merge gates. Task 2 is APK-first with phone/region field checks deferred. Design defaults below guide implementation; no Android/map/storage/replay PoC or full V1 acceptance is claimed. Replay precedes backup/restore.

**Pilot progress:** DeepSeek completed Task 1, its review correction, and PR creation in the original worktree. The controller accepted the result, observed successful GitHub CI, and completed the guarded squash merge; the pilot record separates local, remote, and worker evidence. Task 2 is now being dispatched under its separate user-approved engineering stage.

**Execution method:** Authorized tasks follow the [Orca and DeepSeek workflow](../../ORCA_WORKFLOW.md): this session coordinates and reviews; `dsh` workers implement, fix, and create PRs from isolated task worktrees. The controller may squash merge to `main` without asking again after accepting the latest head and verifying task validation, required CI, conflicts, and repository rules. Start from a committed baseline containing accepted prerequisite work; record PR/head/checks/merge evidence in the execution/review records. Releases, deployments, and unassigned tasks are not included. Task 1 has verified this remote merge flow.

## Global Constraints

- Always create a new branch before making any change in this git repository.
- Always keep docs inside the project consistent when making a change; update affected README, PRD, technical decisions, design, plan, and PoC records in the same change.
- Android first; Web compatibility; local-first; no backend, account, cloud sync, or real-time GPS recording.
- V1: single-file GPX 1.0/1.1 tracks, local activity list/delete, exact-file SHA-256 deduplication, replay controls, restart/upgrade persistence.
- Implementation defaults under the authorized staged plan: `30,000 ms` replay; split adjacent timestamp gaps `>300,000 ms`; maximum `20 * 1024 * 1024` bytes and `100,000` points; WGS84 latitude `[-90, 90]`, longitude `[-180, 180]`. Limits and technical acceptance remain subject to actual validation, especially the device stress gate.
- Preserve raw bytes and original segments; validation requires positive continuous distance after gap splitting. Unknown timestamps stay unknown; malformed timing triggers distance-based playback.
- No H3, fog, cities, roads, FIT/API, game systems, telemetry overlays, backup/restore UI, offline tile downloads, or premature empty modules.
- Synthetic fixtures only; default assets original or licensed; do not commit private GPS, credentials, keystores, or private character images.
- Pure packages cannot import React, Capacitor, MapLibre, browser DOM, or database implementations. Add dependencies only when consumed.

## Review Focus

- Cancellation and rejected inputs: file selection cancel, bad XML/coordinates, oversized input, and quota errors must not leave partial activities — Tasks 3, 4, 6.
- Timing and discontinuities: missing/repeated timestamps, duplicate positions, 301-second gaps, and antimeridian tracks must produce deterministic replay without bridging gaps — Tasks 3, 5.
- Identity and durability: renamed/concurrent duplicate files, interrupted writes, force-stop, migrations, and normal APK upgrades must preserve the unique stored activity — Tasks 4, 7.
- Platform/map failures: first Android launch offline, provider errors, unsupported GPU, and context loss must preserve local activities and a usable error/retry path — Tasks 2, 6, 7.
- Lifecycle and load: scrubbing while playing, switching activities, backgrounding, and a 100,000-point input must not create duplicate clocks, stale frames, or false success — Tasks 5–7.

---

## Sequence and file responsibilities

Task 1 establishes the toolchain. Task 2 exposes Android/map risk while Task 3 GPX and Task 5A clock/controls execute independently. After Task 3 review/merge, Task 4A Web storage and Task 5B replay geometry can run; Task 4B native storage also requires Task 2 engineering and Task 4A. Task 6 integrates accepted results, then Task 7 verifies available engineering checks and prepares device acceptance. Map replay wiring from Task 5 belongs to Task 6 during parallel execution. The [parallel ledger and phase briefs](../../execution/v1-parallel-plan.md) refine the original seven-task sequence and own dispatch/gate status. Commit after each task's checks pass; keep physical-device gates visibly pending until observed.

| Location                                        | Responsibility                                                          |
| ----------------------------------------------- | ----------------------------------------------------------------------- |
| Root configs and `.github/workflows/ci.yml`     | Reproducible workspace, type/lint/test/build checks                     |
| `apps/client/src/features/activities/`          | List, import orchestration, delete UI                                   |
| `apps/client/src/features/replay/`              | Playback clock, controls, lifecycle integration                         |
| `apps/client/src/platform/`                     | File selection, hashing, repository selection, native lifecycle         |
| `apps/client/src/map/`                          | MapLibre ownership, style/provider configuration, bounded trail updates |
| `apps/client/src/workers/`                      | Parsing/preparation worker and request transport                        |
| `packages/core/src/`                            | Data contracts and repository port                                      |
| `packages/activity-engine/src/`                 | GPX decoding, parsing, validation                                       |
| `packages/geo-engine/src/`                      | Concrete segment/distance/timeline sampling logic                       |
| `packages/storage/src/`                         | Dexie/SQLite adapters, migrations, shared contract suite                |
| `fixtures/gpx/`, `scripts/generate-fixtures.ts` | Small synthetic cases and deterministic larger scenarios                |
| `docs/poc/`                                     | Toolchain, platform, provider, persistence, and performance evidence    |

Add package manifests, exports, and strict TypeScript configuration when each package first gains working code. Use `workspace:*` dependencies; do not create integrations/game/content packages.

### Task 1: Runnable Web workspace and quality checks

**Files:** Create root `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `.node-version`, `tsconfig.base.json`, `eslint.config.js`, `.prettierrc.json`, `.gitignore`, `.github/workflows/ci.yml`; create `apps/client/{package.json,index.html,vite.config.ts,vitest.config.ts,tsconfig.json}` and `apps/client/src/{main.tsx,App.tsx,App.test.tsx,styles.css}`. Update `README.md`, `AGENTS.md`; create `docs/poc/toolchain.md`.

**Interfaces:** Produce package `@runmon/client`; root commands `pnpm dev`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm format:check`, `pnpm check`. `check` runs format/lint/typecheck/unit tests/Web build sequentially and fails on any failed check. Add E2E/native checks when their tasks land.

- [x] **Step 1:** Inspect Node/pnpm/Java/Android SDK and upstream version requirements; select stable compatible versions, pin Node/pnpm, and record the choice and Android prerequisites in `toolchain.md`. Do not install the full future dependency list.
- [x] **Step 2:** Create the workspace and test runner; write `App.test.tsx` asserting the visible heading `RunMon`, empty-library text, and an `Import GPX` button. Run `pnpm --filter @runmon/client exec vitest run src/App.test.tsx`; confirm assertion/import failure before implementing `App`.
- [x] **Step 3:** Implement the minimal React shell; add strict TS, ESLint, formatting, pnpm workspace scripts, and CI using `pnpm install --frozen-lockfile`. Configure pure-package import restrictions when packages appear. Do not add styling/state libraries without a consumer.
- [x] **Step 4:** Run `pnpm check` and `pnpm dev`; expect all automated checks green and a visible working shell. Verify a clean checkout can install using the committed lockfile.
- [x] **Step 5:** Update setup docs and repository context from “no code” to the actual scaffold state; commit as `chore: initialize RunMon web workspace`.

### Task 2: Packaged Android and early map PoC

**Authorization update (2026-12-08):** The user started Task 2 and chose APK generation first, no physical device for now, and mainland China plus overseas map support. Implement/review/merge the engineering stage with actual Web/native CI and a downloadable APK; keep all physical-device/field acceptance pending and ADR-006 proposed. Do not tick the complete device step or declare the full Task 2 PoC passed from compilation alone. See [assigned brief](../../tasks/task-02-android-map.md) and [execution record](../../execution/task-2-android-map.md). The later user request authorizes Tasks 3–7 in separate workers under the [parallel plan](../../execution/v1-parallel-plan.md); this worker still owns Task 2 only.

**Engineering delivery update (2026-12-08):** The worker implemented the Capacitor Android project, packaged-config guards, MapLibre synthetic-route preview, local fallback/error handling, native build scripts, and CI Web/Android jobs, with focused tests and a local browser observation. The PR/CI debug APK is the engineering evidence; see the [Task 2 report](../../execution/task-2-report.md) and [Android/map PoC](../../poc/android-map.md). The Task 2 checkboxes below stay unchecked: Steps 4 and 5 include physical-device install, offline first launch, target-region/coordinate checks, and device-recorded ADR promotion, which remain pending. No MapLibre or full Task 2 acceptance is implied.
**Files:** Create `apps/client/capacitor.config.ts`, generated `apps/client/android/` project and Gradle wrapper; create `apps/client/src/map/{MapView.tsx,map-config.ts,offline-style.json,MapView.test.tsx}`; create `apps/client/scripts/check-native-config.mjs`, `docs/poc/android-map.md`, `docs/adr/ADR-006-map-rendering.md`. Modify client scripts, app, workspace lockfile, and CI.

**Interfaces:** `MapView({ track }: { track: readonly [number, number][] }): React.JSX.Element` initially consumes a synthetic `[longitude, latitude]` track. Produce `pnpm android:sync` (Web build + native-config check + Capacitor sync), `pnpm android:build` (sync + Gradle debug build), and an explicit development-only Live Reload procedure.

- [ ] **Step 1:** Write map component tests: remote style failure selects the bundled background style; map constructor/context failure displays retry and leaves app navigation accessible; unmount disposes listeners/map. Write native-config checks rejecting a packaged `server.url` or cleartext development configuration.
- [ ] **Step 2:** Run the focused Vitest file and native-config check against a deliberately invalid test fixture; confirm meaningful failures.
- [ ] **Step 3:** Add mutually compatible Capacitor packages and MapLibre; use a provisional personal-test app ID `dev.runmon.app`, record it before data is created, set `webDir: 'dist'`, and keep development server configuration opt-in. Implement the map using one synthetic route and original marker. Choose a configurable vector provider/style for the PoC and document attribution, origin restrictions, coordinate checks, and target-network availability.
- [ ] **Step 4:** Run focused tests, `pnpm check`, and `pnpm android:build`. On the intended physical device install the packaged APK, disconnect the development server, test map/pan/zoom and first-launch airplane mode, then separately verify Live Reload. Record device/Android/WebView/GPU/versions and observations. If no device exists, record **pending**, not pass. Do not promote MapLibre until this gate passes.
- [ ] **Step 5:** Record the rendering ADR as proposed/passed/rejected according to evidence; reflect the status in technical decisions and commit as `feat: validate Android map foundation`.

### Task 3: Portable GPX and continuous-track validation

**Files:** Create `packages/core/src/{activity.ts,index.ts}`, `packages/activity-engine/src/{gpx.ts,gpx.test.ts,index.ts}`, `packages/geo-engine/src/{segments.ts,segments.test.ts,index.ts}`, their package/config files, `fixtures/gpx/README.md`, synthetic GPX fixtures, and `scripts/generate-fixtures.ts`.

**Interfaces:** Define `TrackPoint = { latitude: number; longitude: number; timestampMs: number | null }`, `TrackSegment = readonly TrackPoint[]`, and `ParsedTrack = { name: string | null; segments: readonly TrackSegment[]; timingMode: 'recorded' | 'distance'; startedAtMs: number | null; durationMs: number | null; parserVersion: 1 }` in core. Produce `parseGpx(bytes: Uint8Array): ParsedTrack` and `splitTrack(segments: readonly TrackSegment[]): readonly TrackSegment[]`. Source segments remain unchanged; split output is derived. `startedAtMs` uses the first point only when valid; `durationMs` is null unless all point timestamps are valid and strictly increasing.

- [ ] **Step 1:** Write named fixture tests for GPX 1.0/1.1, prefixed namespaces, multiple tracks/segments, ignored extensions, malformed XML, route-only files, invalid/missing coordinates, DOCTYPE/entities, zero-length tracks, `20 MiB + 1 byte`, and `100,001` points. Assert rejection with no partial result; assert timestamps with explicit offsets normalize to UTC and unknown timestamps stay null. Generate large fixtures in tests rather than committing private or huge files.
- [ ] **Step 2:** Write segment boundary tests: a `300,000 ms` edge remains continuous, a `300,001 ms` edge splits, and two distinct points `301,000 ms` apart cause `parseGpx` to throw `没有可回放的连续轨迹段`. Run both package test files and confirm failures.
- [ ] **Step 3:** Implement bounded decoding and GPX parsing with a maintained pure-JS XML parser; start by evaluating [fast-xml-parser](https://github.com/NaturalIntelligence/fast-xml-parser), pin the tested release, disable entity processing and reject declarations before parsing. Enforce size before decoding, point count during extraction, finite coordinate bounds, and positive continuous distance after splitting. Preserve raw point order. Missing/invalid/non-increasing timestamps select distance timing; they do not invalidate otherwise replayable geometry.
- [ ] **Step 4:** Run `pnpm --filter @runmon/activity-engine test`, `pnpm --filter @runmon/geo-engine test`, and `pnpm check`; expect all fixture assertions green under Node without browser DOM globals.
- [ ] **Step 5:** Document parser/version/limits and synthetic fixture construction; commit as `feat: parse and validate local GPX tracks`.

### Task 4: Atomic local repositories and persistence gate

**Files:** Create `packages/core/src/repository.ts`, `packages/storage/src/{dexie-repository.ts,sqlite-repository.ts,repository.contract.ts,dexie-repository.test.ts,migrations.ts,index.ts}`; create `apps/client/src/platform/repository.ts`, `apps/client/src/features/poc/StoragePoc.tsx`, `docs/poc/storage.md`, and `docs/adr/ADR-009-local-persistence.md`. Add package/config files and update the lockfile.

**Interfaces:** `Activity` extends `ParsedTrack` with `id: string`, `sha256: string`, `fileName: string`, `rawBytes: Uint8Array`, `importedAtMs: number`; set `id = sha256` for the single-file V1 identity. `ActivitySummary = Pick<Activity, 'id' | 'name' | 'fileName' | 'startedAtMs' | 'importedAtMs'>`. `ActivityRepository` exposes `insert(activity: Activity): Promise<{ status: 'inserted' | 'duplicate'; id: string }>`, `list(query: { limit: number; offset: number }): Promise<readonly ActivitySummary[]>`, `get(id: string): Promise<Activity | null>`, `delete(id: string): Promise<void>`, `close(): Promise<void>`. List in descending `importedAtMs`, then ascending ID for ties; list must not load raw bytes/points.

- [ ] **Step 1:** Define framework-independent `runRepositoryContract(harness: RepositoryHarness): Promise<ContractReport>`. Export `RepositoryHarness` with `open(): Promise<ActivityRepository>`, `reset(): Promise<void>`, `failNextWrite(): void`, and `seedLegacyDatabase(): Promise<void>`; `ContractReport` contains `passed: number` and `failures: readonly string[]`. Use only an isolated test database. Assert identical raw bytes and segments on reopen; unique ID after renamed/concurrent imports; deterministic summary pagination; deletion of all owned data; write failure rollback; and data preservation across a fixture migration. Unit tests call the suite and assert an empty failure list; the native harness calls the same suite without importing Vitest. Keep failure injection confined to test/debug builds.
- [ ] **Step 2:** Run `pnpm --filter @runmon/storage test`; confirm the missing adapter behavior fails before implementation. A fake IndexedDB runner is acceptable for unit tests; it is insufficient native evidence.
- [ ] **Step 3:** Implement Dexie and an evaluated SQLite plugin behind the same port; use schema/version metadata and database-enforced unique hash. Persist raw bytes, metadata, and normalized track chunks transactionally; begin with 1,000-point chunks and tune only with evidence. No external raw-file store or Web SQLite/WASM layer. Add a debug-only Android harness invoking the shared contract against real SQLite and verify it cannot enter a normal production build.
- [ ] **Step 4:** Run package tests and `pnpm check`; build the native harness and run the contract on-device, including forced termination/reopen and normal APK upgrade without uninstalling. Benchmark 10,000 and 100,000 points across the bridge. Keep failure/pending evidence explicit and do not substitute a mock for native acceptance.
- [ ] **Step 5:** Record plugin/version/schema/migration choices and status in the ADR and technical docs; commit as `feat: add transactional local activity repositories`.

### Task 5: Deterministic replay geometry and controls

**Parallel progress:** Task 5A clock/controlled UI is accepted and remotely delivered through PR #5, merge `7cf996cc4de48d3462b817f0e5427852771fc76d`; [review evidence](../../reviews/2026-12-08-task-5a-review.md) records corrected semantics, 56 tests and passing Web CI. Task 5B geometry and Task 6 map/App/lifecycle integration remain pending; the combined Task 5 steps below are not all complete.

**Files:** Create `packages/geo-engine/src/{replay.ts,replay.test.ts}`, `apps/client/src/features/replay/{playback-controller.ts,playback-controller.test.ts,ReplayControls.tsx,ReplayControls.test.tsx}`. Modify map rendering to accept sampled replay frames.

**Interfaces:** `prepareReplay(track: ParsedTrack): ReplayTimeline` produces immutable sections with normalized point progress and `durationMs: 30000`. Define/export concrete `ReplayTimeline` and `ReplayFrame` types in `replay.ts`; frame fields are `position: { latitude: number; longitude: number }`, `completedSectionCount: number`, `activeSectionIndex: number`, `activePointIndex: number`. `sampleReplay(timeline: ReplayTimeline, progress: number): ReplayFrame` clamps progress to `[0,1]`, interpolates continuous edges, and selects the next section at an exact distance-mode boundary. The `0` and `1` endpoints always return original first/last points.

- [ ] **Step 1:** Write replay tests asserting recorded-time versus distance timing, exact first/last points, no interpolated bridge across source/long-gap boundaries, no NaN with duplicate positions, and midpoint longitude at ±180 for a `179 → -179` crossing. Test that estimated timing does not invent source duration. During a recorded gap, position holds until the next section begins.
- [ ] **Step 2:** Write clock/controller tests with injected time and scheduler: pause freezes progress; `30,000 ms` reaches the end; replay restarts at zero; seek preserves prior playing/paused state; backgrounding pauses without automatic resume; dispose/switch leaves no scheduled old callbacks. Run focused package/client tests and confirm failures.
- [ ] **Step 3:** Implement timeline preparation once and binary-search sampling, a single animation clock, and accessible play/pause/replay/range controls. Precompute bounded display geometry, preserve discontinuities, and throttle trail-source updates separately from marker sampling. Keep full source data; do not call storage or reparse during animation.
- [ ] **Step 4:** Run replay/control tests and `pnpm check`; expect the assertions above to pass with no React state update required for every map frame.
- [ ] **Step 5:** Record any changed design defaults consistently before committing as `feat: add deterministic compressed track replay`.

### Task 6: Complete import, library, and replay flow

**Files:** Create `apps/client/src/platform/{files.ts,hash.ts,lifecycle.ts}`, `apps/client/src/workers/{activity.worker.ts,activity-worker-client.ts}`, `apps/client/src/features/activities/{import-activity.ts,import-activity.test.ts,ActivityList.tsx,ActivityList.test.tsx}`, `apps/client/src/features/replay/ReplayPage.tsx`, and `apps/client/e2e/replay.spec.ts`; modify app/map wiring; create `apps/client/playwright.config.ts`.

**Interfaces:** `pickGpx(): Promise<{ fileName: string; bytes: Uint8Array } | null>` maps native/browser cancel to null. `sha256(bytes: Uint8Array): Promise<string>` returns lowercase hex. `parseInWorker(bytes: Uint8Array): Promise<ParsedTrack>` preserves original bytes for persistence. `importActivity(file: { fileName: string; bytes: Uint8Array }, repository: ActivityRepository): Promise<{ status: 'inserted' | 'duplicate'; id: string }>` applies Task 3 limits, hashes original bytes, parses/prepares off-thread, and inserts only after success. Inject worker/hash/clock dependencies in tests; production uses platform implementations. Worker cancellation must settle or terminate its request and may never submit a late insert.

- [ ] **Step 1:** Write service/UI tests for cancelled picker, valid import/navigation, failed worker, database/quota refusal, renamed duplicate opening the original, concurrent duplicate imports, delete confirmation/cancel, and deletion during playback. Assert no success message before commit and no HTML execution from file/GPX names.
- [ ] **Step 2:** Add Playwright assertions for import → list/detail → play/pause/seek → reload → reopen → delete. Block tile/style requests and assert the bundled fallback still renders the track. Inject GPU/context failures and assert visible retry with stored activity retained. Run tests to confirm expected failures before integration.
- [ ] **Step 3:** Wire file selection, worker, repositories, list, and replay. Use Android system document selection without requesting location permission; test actual provider URIs and cancellation. Keep map failure separate from activity persistence; pause on native/Web lifecycle events and clear stale worker/animation results when activity changes. Hash before transferring a buffer or transfer a copy so raw bytes are not detached before saving.
- [ ] **Step 4:** Run `pnpm check`, `pnpm --filter @runmon/client exec playwright test`, and `pnpm android:build`; then verify native GPX selection/import/cancel, airplane-mode replay, switching, deletion, and five background/foreground cycles on-device. Add root `pnpm test:e2e` and CI Chromium setup; native debug build should also run in CI using the pinned JDK/SDK.
- [ ] **Step 5:** Update README and current-state notes, ensuring no future backup/exploration controls appear; commit as `feat: complete local GPX replay flow`.

### Task 7: Device performance, upgrade, and release handoff

**Files:** Create `docs/poc/v1-acceptance.md`, `docs/poc/replay-performance.md`, `apps/client/src/features/poc/replay-metrics.ts`, and `scripts/check-release.mjs`; update CI, README, relevant ADRs, TECH_DECISION, the design, and this plan.

**Interfaces:** Root `pnpm verify:v1` runs `check`, E2E, native-config/release-content checks, and debug APK build; the acceptance document separately lists physical-device results. Instrumentation records foreground frame timestamps and seek-to-render latency; a debug-only harness produces point counts and percentile summaries without GPS coordinates.

- [ ] **Step 1:** Generate deterministic 10,000- and 100,000-point GPX files within the byte cap. Record fixture seed, device/Android/WebView, versions, build mode, map source/network, sampling method, and cold/warm conditions before measuring.
- [ ] **Step 2:** Run three 30-second baseline replays while panning/zooming; each must have median frame interval ≤33.4 ms and p95 ≤100 ms, seek-to-render ≤100 ms. Complete five lifecycle cycles and 100 same-file imports with one stored activity. Run the 100,000-point import/save/reopen stress case; if it fails, revise the advertised cap and all affected docs before release. Do not lower thresholds silently.
- [ ] **Step 3:** Test migration fixtures and a same-ID/same-signature APK upgrade with existing synthetic activities, comparing raw hashes/counts/segments before and after. Force-stop and reopen. Verify the normal packaged app has no development server URL, debug harness, real GPX, secrets, or unlicensed assets. Add release-content tests and confirm their rejection fixture fails before accepting the clean build.
- [ ] **Step 4:** Run `pnpm verify:v1`; record each automated result and physical-device scenario. Do not mark V1 complete while mandatory device tests are pending. A CI debug build does not establish device acceptance or release signing readiness.
- [ ] **Step 5:** Synchronize implemented behavior, accepted ADR statuses, limits, and remaining work across project docs; commit as `chore: verify RunMon V1 replay readiness`. Produce a locally installable APK and evidence summary. Public release, final project license, and production signing/distribution remain separate decisions; preserve the user data app ID and signing identity for upgrades.

## Next milestone

After replay, design versioned backup/restore with integrity validation and Android/Web portability. Then plan exploration grids/fog/cities. FIT/APIs, road collection, content, and game engines stay on the later PRD roadmap.

## Plan self-review

The seven tasks cover the design's import, timing, map, storage, lifecycle, privacy, and acceptance requirements. Each Review Focus line has an owning test/device check. Repository/type/function names are consistent across tasks. Technology choices intentionally left to PoC have explicit evidence records; unobserved native gates remain pending. No task implements backup/restore or the former exploration-map V1 scope.
