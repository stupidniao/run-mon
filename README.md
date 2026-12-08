# RunMon

Android-first, local-first running exploration project. The first release focuses on importing GPX files and replaying runs on a map. Exploration and game systems follow later.

## Current state

The repository contains the Task 1 Web workspace: a pnpm/TypeScript monorepo with a React + Vite shell in `apps/client` (package `@runmon/client`). The shell shows the `RunMon` heading, an empty activity library, and a disabled `Import GPX` entry. Task 1 is delivered through [PR #2](https://github.com/stupidniao/run-mon/pull/2), squash merged into `main` as `73ecf37` after controller review and successful GitHub Web CI.

Task 2 engineering delivery is now implemented on a task branch/PR: a Capacitor Android project, packaged-resource safety guards, a MapLibre synthetic-route map PoC for mainland-China and overseas fixtures, an offline plain-color fallback, and a GitHub Actions job that builds a debug APK. CI passed both the existing Web quality checks and a real Android debug-build job on the implementation head; the internal debug APK (`app-debug.apk`, SHA-256 `8cfb9c24…1703c`) is uploaded as the `runmon-android-debug-apk` artifact from [run 48013460698](https://github.com/stupidniao/run-mon/actions/runs/48013460698). It is not a release or deployment. **Physical-device, WebView/GPU, and mainland/overseas field acceptance remain pending** because no phone is available for this stage, and ADR-006 stays `Proposed`. See [Android/map PoC](docs/poc/android-map.md), [ADR-006](docs/adr/ADR-006-map-rendering.md), and the [Task 2 report](docs/execution/task-2-report.md). Tasks 3–7 are unstarted, and storage/replay/device PoCs have not been run. V1's remaining detailed design is draft; this Web shell plus map preview is not the V1 app. Backup and restore are scheduled after the first replay release. The controller session dispatches and reviews; DeepSeek implements in an isolated task worktree.

## Getting started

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
- `pnpm check` — run formatting, linting, type checking, unit tests, and the Web build in order; any failure fails the command.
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
