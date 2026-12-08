# RunMon

Android-first, local-first running exploration project. The first release focuses on importing GPX files and replaying runs on a map. Exploration and game systems follow later.

## Current state

The repository contains the Task 1 Web workspace: a pnpm/TypeScript monorepo with a React + Vite shell in `apps/client` (package `@runmon/client`). The shell shows the `RunMon` heading, an empty activity library, and a disabled `Import GPX` entry. Task 1 is delivered through [PR #2](https://github.com/stupidniao/run-mon/pull/2), squash merged into `main` as `73ecf37` after controller review and successful GitHub Web CI.

Task 5A's reusable playback clock and controlled `ReplayControls` component are delivered through [PR #5](https://github.com/stupidniao/run-mon/pull/5), squash merge `7cf996c`, after controller corrections, 56 passing tests, and Web CI. They are not wired into the app yet; Task 5B delivers replay geometry and the complete replay screen wiring follows in Task 6.

Task 3 engineering is delivered through [PR #6](https://github.com/stupidniao/run-mon/pull/6), squash merged into `main` as `4d4e6e5` after controller re-review. It adds the pure `@runmon/core`, `@runmon/activity-engine`, and `@runmon/geo-engine` packages, small synthetic GPX fixtures, and parser/segment tests documented in the [Task 3 implementation report](docs/execution/task-3-report.md). Import UI, file selection, storage, and replay wiring are not implemented yet, so the shell still does not import GPX.

Task 4A delivers the Web persistence foundation: a database-independent activity repository port, a shared repository contract, and a transactional Dexie/IndexedDB adapter with schema migrations and 1,000-point chunks. The Web adapter is accepted and merged; app import integration and physical-device native durability remain separate work. See the [Web storage PoC](docs/poc/storage.md), [ADR-009](docs/adr/ADR-009-local-persistence.md), and [Task 4A report](docs/execution/task-4a-report.md).

Task 2 engineering is delivered through [PR #4](https://github.com/stupidniao/run-mon/pull/4), squash merged into `main` as `ad30dbc`: a Capacitor Android project, packaged-resource safety guards, a MapLibre synthetic-route map PoC for mainland-China and overseas fixtures, an offline plain-color fallback, and a GitHub Actions job that builds a debug APK. Web and Android CI passed on the review-fix head; the internal debug-signed APK (`app-debug.apk`; not release-signed) is uploaded as the `runmon-android-debug-apk` artifact. It is not a release or deployment. Tasks 2–7 are authorized for staged engineering execution through Orca/DeepSeek; downstream phases follow accepted prerequisite PR merges. **Physical-device, WebView/GPU, mainland/overseas field, storage, and replay PoCs remain pending** because no phone is available for this stage, and ADR-006 stays `Proposed`. See [Android/map PoC](docs/poc/android-map.md), [ADR-006](docs/adr/ADR-006-map-rendering.md), the [Task 2 report](docs/execution/task-2-report.md), the [Task 5A report](docs/execution/task-5a-report.md), and the [parallel execution ledger](docs/execution/v1-parallel-plan.md). V1's remaining detailed design is draft; this Web shell plus map preview is not the V1 app. Backup and restore follow the first replay release. The controller dispatches, reviews, and merges; DeepSeek implements in isolated task worktrees.

## Getting started

Task 2, Task 3, Task 4A, Task 5A, and Task 5B are delivered. Task 4B native SQLite engineering is implemented in [PR #11](https://github.com/stupidniao/run-mon/pull/11) and awaiting controller review; native device durability and Task 6 integration remain pending, as do all physical-device and target-region checks. See [Task 2 execution](docs/execution/task-2-android-map.md), the [Task 2 report](docs/execution/task-2-report.md), and the [parallel plan](docs/execution/v1-parallel-plan.md).

Prerequisites:

- Node.js `24.23.0` (pinned in `.node-version`)
- pnpm `11.9.0` (pinned in `packageManager`)

```sh
pnpm install
pnpm dev
```

For the packaged Android debug build you also need JDK 21 and an Android SDK with
platform 37; the CI job provides these. This development host currently has
neither, so local `pnpm android:build` stops in a preflight with actionable
prerequisite details. The generated Gradle wrapper is committed; no desktop IDE is
required. See [Android/map PoC](docs/poc/android-map.md) for the full native setup,
Live Reload (development-only), and pending device checklist.

## Root commands

- `pnpm dev` — start the Vite development server for the client.
- `pnpm lint` — run ESLint over the workspace.
- `pnpm typecheck` — run strict TypeScript checking for each workspace package.
- `pnpm test` — run unit tests for each workspace package.
- `pnpm build` — build the production Web client.
- `pnpm format:check` — check formatting with Prettier.
- `pnpm generate:fixtures` — generate a larger deterministic synthetic GPX file under the ignored `fixtures/gpx/generated/` directory (see [fixture notes](fixtures/gpx/README.md)).
- `pnpm check` — run formatting, linting, type checking, unit tests, and the Web build in order; any failure fails the command.
- `pnpm --filter @runmon/storage test:browser` — run the isolated storage contract in a locally installed Chrome and verify persistence across a browser restart; requires Chrome and is not part of `pnpm check`/CI.
- `pnpm android:sync` — build the Web client, validate the evaluated Capacitor config, sync the Android project, then validate the generated packaged config and manifest.
- `pnpm android:build` — run the Android toolchain preflight, then `android:sync`, then a Gradle debug APK build. Fails with prerequisite instructions when JDK/SDK tooling is missing.

The map PoC defaults to the no-key OpenFreeMap Liberty vector style. Override it
locally through `apps/client/.env.local` (ignored by Git):

```sh
VITE_MAP_STYLE_URL=https://example.com/style.json
```

Do not commit tokens; any browser token is public and must be documented as such.
The bundled fallback style needs no network, but it is not an offline tile cache
and does not make the Web/PWA installable offline.

## Workflow and delivery

The pilot exercised Orca dispatch, DeepSeek implementation, controller review, a DeepSeek correction, local integration, worker PR creation, and controller squash merge. For subsequent tasks or a new controller session, follow the [Orca and DeepSeek workflow](docs/ORCA_WORKFLOW.md). For authorized tasks, DeepSeek creates the PR and the controller squash merges into `main` after accepting the latest head and verifying task validation, required CI, conflict status, and repository rules. A PR-delivery task is complete only after its remote merge is observed. Releases and deployments remain separately authorized.

## Project documents

- [Project instructions](AGENTS.md)
- [Orca and DeepSeek workflow](docs/ORCA_WORKFLOW.md)
- [Product requirements and roadmap](docs/PRD.md)
- [Technical decisions](docs/TECH_DECISION.md)
- [V1 GPX replay design](docs/superpowers/specs/2026-12-07-v1-replay-design.md)
- [Draft V1 initialization and execution plan](docs/superpowers/plans/2026-12-08-runmon-v1-initialization.md)
- [Technical decision review](docs/reviews/2026-12-08-tech-decision-review.md)
- [Task 1 pilot status](docs/execution/task-1-pilot.md)
- [Task 1 implementation report](docs/execution/task-1-report.md)
- [Toolchain and Android prerequisites](docs/poc/toolchain.md)
- [Task 1 controller review](docs/reviews/2026-12-08-task-1-review.md)
- [Task 2 brief](docs/tasks/task-02-android-map.md)
- [Task 2 execution and pending device gates](docs/execution/task-2-android-map.md)
- [Android package and map PoC record](docs/poc/android-map.md)
- [ADR-006: MapLibre map rendering (proposed)](docs/adr/ADR-006-map-rendering.md)
- [Task 2 implementation report](docs/execution/task-2-report.md)
- [Task 3 implementation report](docs/execution/task-3-report.md)
- [Synthetic GPX fixtures](fixtures/gpx/README.md)
- [Task 5A implementation report](docs/execution/task-5a-report.md)
- [Task 5B implementation report](docs/execution/task-5b-report.md)
- [Web storage PoC](docs/poc/storage.md)
- [ADR-009: Local activity persistence (Web accepted; native pending)](docs/adr/ADR-009-local-persistence.md)
- [Task 4A implementation report](docs/execution/task-4a-report.md)
- [Task 4B implementation report](docs/execution/task-4b-report.md)
- [Task 4B execution record](docs/execution/task-4b-native-storage.md)
- [Task 4A controller review](docs/reviews/2026-12-08-task-4a-review.md)
- [V1 parallel execution, task registry and gates](docs/execution/v1-parallel-plan.md)
- [Shared parallel worker rules](docs/tasks/parallel-worker-rules.md)
