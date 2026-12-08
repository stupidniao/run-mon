# RunMon

Android-first, local-first running exploration project. The first release focuses on importing GPX files and replaying runs on a map. Exploration and game systems follow later.

## Current state

The repository now contains the Task 1 Web workspace: a pnpm/TypeScript monorepo with a minimal React + Vite shell in `apps/client` (package `@runmon/client`). The shell shows the `RunMon` heading, an empty activity library, and a disabled `Import GPX` entry that points to work arriving in a later task. `pnpm check` runs formatting, linting, strict type checking, unit tests, and the production Web build.

Checks were observed locally on 2026-12-08 with pinned Node `24.23.0` and pnpm `11.9.0`; see [toolchain and Android prerequisites](docs/poc/toolchain.md). Task 1 passed controller review after one documentation correction and is integrated into the local `integration/task-1-web-foundation` branch; final integration-check evidence is in the pilot record. Tasks 2–7 are unstarted, and Android packaging, map, storage, replay, and device PoCs have not been run. V1's detailed design remains draft; this Web shell is not the V1 app. Backup and restore are scheduled after the first replay release. The controller session dispatches and reviews; DeepSeek implements in an isolated task worktree.

## Getting started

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

The pilot exercised Orca dispatch, DeepSeek implementation, controller review, a DeepSeek correction, and local integration. Its initial provider-route blocker was resolved by selecting the existing DeepSeek account model; see the execution record for details.

For subsequent tasks or a new controller session, follow the [Orca and DeepSeek workflow](docs/ORCA_WORKFLOW.md). For authorized tasks, DeepSeek creates the PR and the controller squash merges into `main` after accepting the latest head and verifying task validation, required CI, conflict status, and repository rules; no repeated merge confirmation is needed. Task 1 is now completing that PR delivery too; see the pilot record for its actual remote status. A PR-delivery task is complete only after its remote merge is observed. Releases and deployments remain separately authorized.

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
