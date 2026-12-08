# RunMon

Android-first, local-first running exploration project. The first release focuses on importing GPX files and replaying runs on a map. Exploration and game systems follow later.

## Current state

The repository now contains the Task 1 Web workspace: a pnpm/TypeScript monorepo with a minimal React + Vite shell in `apps/client` (package `@runmon/client`). The shell shows the `RunMon` heading, an empty activity library, and a disabled `Import GPX` entry that points to work arriving in a later task. `pnpm check` runs formatting, linting, strict type checking, unit tests, and the production Web build.

Task 1 is delivered through [PR #2](https://github.com/stupidniao/run-mon/pull/2), squash merged into `main` as `73ecf37` on 2026-12-08 after controller review and successful GitHub Web CI. Local checks used pinned Node `24.23.0` and pnpm `11.9.0`; see [toolchain and Android prerequisites](docs/poc/toolchain.md) and the pilot record. Tasks 2–7 are authorized for staged engineering execution: Android/map, GPX parsing, and playback clock/controls form the first parallel wave; storage, replay geometry, and integration follow accepted prerequisite PR merges. See the [parallel execution ledger](docs/execution/v1-parallel-plan.md) for actual dispatch state. Task 2 and downstream implementation acceptance plus Android/map/storage/full-replay/device PoCs are still pending; this Web shell is not the V1 app. Backup and restore follow the first replay release. The controller dispatches, reviews, and merges; DeepSeek implements in isolated task worktrees.

Task 3 engineering is delivered through [PR #6](https://github.com/stupidniao/run-mon/pull/6), squash merged into `main` as `4d4e6e5` on 2026-12-08 after controller re-review. It adds the pure `@runmon/core`, `@runmon/activity-engine`, and `@runmon/geo-engine` packages, small synthetic GPX fixtures, and parser/segment tests documented in the [Task 3 implementation report](docs/execution/task-3-report.md). Import UI, file selection, storage, and replay wiring are not implemented yet, so the shell still does not import GPX.

## Getting started

Task 5A's reusable playback clock and controlled `ReplayControls` component are delivered through [PR #5](https://github.com/stupidniao/run-mon/pull/5), squash merge `7cf996c`, after controller corrections, 56 passing tests, and Web CI. They are not wired into the app yet; geometry and the complete replay screen follow in Tasks 5B/6. Task 2 has an open PR with controller-requested corrections, and Task 5B replay geometry is in progress; see the [parallel ledger](docs/execution/v1-parallel-plan.md).

Task 2 is in flight: Android packaging and map engineering will first deliver a debug APK, with physical-device acceptance explicitly pending because no phone is available yet. Map coverage must support mainland China and overseas. Task 5B replay geometry now consumes the delivered Task 3 track contract; downstream tasks have controller review/merge gates. This work has not passed implementation or PoC checks yet; see [Task 2 execution](docs/execution/task-2-android-map.md) and the [parallel plan](docs/execution/v1-parallel-plan.md).

Prerequisites:

- Node.js `24.23.0` (pinned in `.node-version`)
- pnpm `11.9.0` (pinned in `packageManager`)

```sh
pnpm install
pnpm dev
```

## Root commands

- `pnpm dev` — start the Vite development server for the client.
- `pnpm lint` — run ESLint over the workspace.
- `pnpm typecheck` — run strict TypeScript checking for each workspace package.
- `pnpm test` — run unit tests for each workspace package.
- `pnpm build` — build the production Web client.
- `pnpm format:check` — check formatting with Prettier.
- `pnpm generate:fixtures` — generate a larger deterministic synthetic GPX file under the ignored `fixtures/gpx/generated/` directory (see [fixture notes](fixtures/gpx/README.md)).
- `pnpm check` — run formatting, linting, type checking, unit tests, and the Web build in order; any failure fails the command.

The pilot exercised Orca dispatch, DeepSeek implementation, controller review, a DeepSeek correction, local integration, worker PR creation, and controller squash merge. Its initial provider-route blocker was resolved by selecting the existing DeepSeek account model; see the execution record for details.

For subsequent tasks or a new controller session, follow the [Orca and DeepSeek workflow](docs/ORCA_WORKFLOW.md). For authorized tasks, DeepSeek creates the PR and the controller squash merges into `main` after accepting the latest head and verifying task validation, required CI, conflict status, and repository rules; no repeated merge confirmation is needed. Task 1 validated this remote delivery loop too. A PR-delivery task is complete only after its remote merge is observed. Releases and deployments remain separately authorized.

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
- [Task 3 implementation report](docs/execution/task-3-report.md)
- [Synthetic GPX fixtures](fixtures/gpx/README.md)
- [Task 5A implementation report](docs/execution/task-5a-report.md)
- [Task 5B implementation report](docs/execution/task-5b-report.md)
- [V1 parallel execution, task registry and gates](docs/execution/v1-parallel-plan.md)
- [Shared parallel worker rules](docs/tasks/parallel-worker-rules.md)
