# RunMon

Android-first, local-first running exploration project. The first release focuses on importing GPX files and replaying runs on a map. Exploration and game systems follow later.

## Current state

The repository now contains the Task 1 Web workspace: a pnpm/TypeScript monorepo with a minimal React + Vite shell in `apps/client` (package `@runmon/client`). The shell shows the `RunMon` heading, an empty activity library, and a disabled `Import GPX` entry that points to work arriving in a later task. `pnpm check` runs formatting, linting, strict type checking, unit tests, and the production Web build.

Task 1 is delivered through [PR #2](https://github.com/stupidniao/run-mon/pull/2), squash merged into `main` as `73ecf37` on 2026-12-08 after controller review and successful GitHub Web CI. Local checks used pinned Node `24.23.0` and pnpm `11.9.0`; see [toolchain and Android prerequisites](docs/poc/toolchain.md) and the pilot record. Task 2 is authorized for APK-first engineering delivery; implementation and Android/map validation are still pending. Tasks 3–7 are unstarted, and storage/replay/device PoCs have not been run. V1's remaining detailed design is draft; this Web shell is not the V1 app. Backup and restore are scheduled after the first replay release. The controller session dispatches and reviews; DeepSeek implements in an isolated task worktree.

## Getting started

Task 2 is now authorized and being dispatched: Android packaging and map engineering will first deliver a debug APK, with physical-device acceptance explicitly pending because no phone is available yet. Map coverage must support mainland China and overseas. This work has not passed implementation or PoC checks yet; see [Task 2 execution](docs/execution/task-2-android-map.md).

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
