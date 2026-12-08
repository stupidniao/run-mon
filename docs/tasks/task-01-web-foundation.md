# Task 1: Runnable Web workspace and quality checks

## Assignment

You are the DeepSeek implementation worker for RunMon's first Orca pilot. Implement this task only in the new Orca child worktree and task branch supplied by the coordinator. The current controller session owns review and integration. Read this brief first, then root `AGENTS.md`; consult the V1 design for context without implementing future functionality. Do not treat the rest of the implementation plan as assigned work.

## Binding constraints

- Always create a new branch before making any change in this git repository. Your newly created Orca task branch satisfies this for the assigned task; verify it before editing.
- Always keep docs inside the project consistent when making a change. Update relevant documentation in the same commit and preserve the controller's Orca workflow rules.
- Only Task 1 is authorized. Do not implement GPX parsing/import, maps, Capacitor/Android scaffolding, storage, routing systems, H3, game modules, backup/restore, or later tasks.
- Do not spawn other agents, reviewers, worker sessions, or worktrees. Do all implementation yourself. Do not merge, push, publish, or edit the controller's worktree/progress record.
- Use stable compatible versions verified against upstream requirements; pin Node and pnpm, commit the lockfile, and add only consumed dependencies. Do not change global tool defaults or install Android/Java tooling; inspect and document missing prerequisites.
- Use TypeScript strict mode, React, Vite, pnpm workspaces, ESLint, Prettier, Vitest, and React Testing Library. A DOM test environment is appropriate for the UI test. No unused state, component, styling, or native frameworks.
- Capture red/green evidence for the shell test. Run focused checks while iterating and the full quality command before committing.
- No private GPS, accounts, keys, keystores, or third-party character images in commits or reports. Shell commands and files must not expose secrets.

## Task from the plan

**Files:** Create root `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `.node-version`, `tsconfig.base.json`, `eslint.config.js`, `.prettierrc.json`, `.gitignore`, `.github/workflows/ci.yml`; create `apps/client/{package.json,index.html,vite.config.ts,vitest.config.ts,tsconfig.json}` and `apps/client/src/{main.tsx,App.tsx,App.test.tsx,styles.css}`. Update `README.md`, `AGENTS.md`; create `docs/poc/toolchain.md`.

**Interfaces:** Produce package `@runmon/client`; root commands `pnpm dev`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm format:check`, `pnpm check`. `check` runs format/lint/typecheck/unit tests/Web build sequentially and fails on any failed check. Add E2E/native checks when their tasks land.

- [ ] **Step 1:** Inspect Node/pnpm/Java/Android SDK and upstream version requirements; select stable compatible versions, pin Node/pnpm, and record the choice and Android prerequisites in `toolchain.md`. Do not install the full future dependency list.
- [ ] **Step 2:** Create the workspace and test runner; write `App.test.tsx` asserting the visible heading `RunMon`, empty-library text, and an `Import GPX` button. Run `pnpm --filter @runmon/client exec vitest run src/App.test.tsx`; confirm assertion/import failure before implementing `App`.
- [ ] **Step 3:** Implement the minimal React shell; add strict TS, ESLint, formatting, pnpm workspace scripts, and CI using `pnpm install --frozen-lockfile`. Configure pure-package import restrictions when packages appear. Do not add styling/state libraries without a consumer.
- [ ] **Step 4:** Run `pnpm check` and `pnpm dev`; expect all automated checks green and a visible working shell. Verify a clean checkout can install using the committed lockfile.
- [ ] **Step 5:** Update setup docs and repository context from “no code” to the actual scaffold state; commit as `chore: initialize RunMon web workspace`.

## Clarifications and acceptance

- Use empty-state text `No activities yet.`. Keep `Import GPX` visible but disabled, with a brief note that import arrives in a later task. Do not create a working-looking button that silently does nothing.
- Plain CSS is sufficient; no visual redesign is required. Keep the shell usable on a narrow mobile viewport and desktop.
- Pin an available supported Node patch satisfying the chosen build tools and future Capacitor candidate; do not use floating `latest` in the committed toolchain. Record actual selected versions and primary documentation links. Use a task-local toolchain if the host default differs.
- `pnpm check` must include formatting, linting, strict type checking, tests, and production Web build. The committed CI workflow installs the same pinned Node/pnpm and uses frozen-lockfile installation. Configure generated outputs/dependency folders so they are not formatted or committed accidentally.
- Update source-state language in README, AGENTS context, the design execution note, and plan status as relevant: Web shell implemented and checks observed; Task 1 controller review still pending; Tasks 2–7 unstarted; Android/map/storage/replay PoCs not run. Do not mark the whole V1 design approved or claim the V1 app exists.
- Formatting existing Markdown as required by the chosen formatter is allowed, but retain content, decisions, and links. Do not change the task brief or controller-owned `docs/execution/task-1-pilot.md`. Exclude the controller record from formatting checks if needed and explain that narrow exclusion.
- Inspect `pnpm dev` through a browser when available, or report explicitly what visual behavior could not be verified. For clean-source installation evidence, a temporary directory populated from `git archive` of your committed task files is acceptable; do not create a separate git checkout/worktree yourself.

## Report and communication

Write `docs/execution/task-1-report.md` with status, implementation/files summary, actual Node/pnpm/dependency versions, red/green test evidence, final commands and exit/results, clean-source install verification, dev-server/browser observation, self-review, commit IDs, and limitations. Keep results concise; no huge logs. Ensure the final report itself passes formatting. Commit report and implementation; if recording the final SHA would require self-reference, describe the code commit and include subsequent report commit in the completion message.

Send questions using Orca `orchestration ask` with your dispatch context, then end your turn for the controller to answer. Report completion through the supplied Orca worker completion protocol, identifying task and dispatch. Your short return should include status, branch, commits, check summary, report path, and concerns. The controller will inspect the actual diff and send review fixes back to you. Do not start another task after reporting.

Placement: this machine (local), this Run already works there.
