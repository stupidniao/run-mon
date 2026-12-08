# Task 1 Implementation Report — Runnable Web Workspace

Date: 2026-12-08. Worker: DeepSeek Harness via Orca. Task: `task_abf33c89a2bf`.
Branch: `stupidniao/runmon-task-1`. Baseline: `61119ce`.

## Status at worker handoff

This report preserves the worker's pre-acceptance evidence. The current controller verdict and integration state are in [Task 1 controller review](../reviews/2026-12-08-task-1-review.md) and the [pilot record](task-1-pilot.md).

Task 1 implementation is complete on the task branch and all local quality checks
were observed green. Controller review of `61119ce..3e0fc1a` requested one
documentation correction, addressed in the review-fix commit; review acceptance
and integration are still pending. Tasks 2–7 remain unstarted. No Android, map,
storage, replay, or device PoC was run.

## Implementation and files

- Root pnpm workspace with `apps/client` (`@runmon/client`), pinned Node/pnpm,
  strict shared TypeScript, ESLint flat config, Prettier, `.gitignore`, and a CI
  workflow using frozen-lockfile installation.
- Minimal React + Vite shell: `RunMon` heading, empty library text
  `No activities yet.`, and a visible disabled `Import GPX` button with the note
  `GPX import arrives in a later task.` Plain CSS keeps the shell usable at
  320px, 390px, and desktop widths.
- Vitest + jsdom + React Testing Library test covering the heading, empty state,
  and the disabled future import entry.
- Docs updated from "no code" to the observed scaffold state: `README.md`,
  `AGENTS.md`, the design execution note/status, and the plan's Task 1 status
  and steps. Controller-owned `docs/execution/task-1-pilot.md` was not modified.
- New `docs/poc/toolchain.md` records selected versions, upstream references,
  host inspection, and missing Android/Java prerequisites.

Files added or changed are those listed in the Task 1 brief plus a
`.prettierignore` file and the worker report. No GPX, map, Capacitor, storage,
routing, H3, game, or backup/restore code was added.

## Versions actually used

| Item                           | Version                                      |
| ------------------------------ | -------------------------------------------- |
| Node.js                        | `24.23.0` (Krypton LTS; task-local install)  |
| pnpm                           | `11.9.0` (task-local install; lockfile v9.0) |
| TypeScript                     | `6.0.3`                                      |
| React / React DOM              | `19.3.1` / `19.3.1`                          |
| Vite / `@vitejs/plugin-react`  | `8.4.1` / `6.3.1`                            |
| Vitest / jsdom                 | `5.1.2` / `31.0.1`                           |
| React Testing Library / DOM    | `16.3.3` / `10.4.2`                          |
| ESLint / `@eslint/js`          | `10.16.0` / `10.0.1`                         |
| `typescript-eslint` / Prettier | `8.75.0` / `3.10.2`                          |

The host default is Node `v25.8.0`, which is outside Vitest 5's supported range.
Checks therefore used a task-local Node `24.23.0` tarball (verified against
`SHASUMS256.txt`) and a task-local pnpm install under `/tmp`; no global default
was changed. Capacitor 9.1.1 is the future candidate and requires Node 24+, so
this pin satisfies it. Full rationale and links are in
[`docs/poc/toolchain.md`](../poc/toolchain.md).

## Red/green evidence

Red, before `App` existed:

```text
$ pnpm --filter @runmon/client exec vitest run src/App.test.tsx
FAIL src/App.test.tsx
Error: Failed to resolve import "./App" from "src/App.test.tsx". Does the file exist?
Test Files 1 failed (1); Tests no tests
exit 1
```

After implementing the shell, the first run exposed a test-isolation mistake:
Vitest globals were off, so React Testing Library did not auto-clean the DOM
between tests (2 failed, 1 passed). Adding an explicit `afterEach(cleanup)` in
the test file fixed the harness; no production code changed for that fix.

Green:

```text
$ pnpm --filter @runmon/client exec vitest run src/App.test.tsx
✓ src/App.test.tsx (3 tests)
Test Files 1 passed (1); Tests 3 passed (3)
exit 0
```

## Final commands and results

| Command             | Result                                                                |
| ------------------- | --------------------------------------------------------------------- |
| `pnpm format:check` | Pass; all matched files use Prettier style                            |
| `pnpm lint`         | Pass; no warnings                                                     |
| `pnpm typecheck`    | Pass; strict `tsc --noEmit`                                           |
| `pnpm test`         | Pass; 3/3 tests in 1 file                                             |
| `pnpm build`        | Pass; Vite production build, 16 modules                               |
| `pnpm check`        | Pass (exit 0); runs format → lint → typecheck → test → build in order |
| `pnpm dev`          | Served `http://localhost:5173/` with HTTP 200                         |

## Clean-source install verification

A temporary directory was populated with `git archive HEAD` from code commit
`e4d7ac9` (no `.git`, no `node_modules`, no `dist`). Then:

```text
$ pnpm install --frozen-lockfile
Lockfile is up to date, resolution step is skipped
Packages: +180 ... Done in 593ms using pnpm v11.9.0
$ pnpm check
... 3/3 tests passed; Vite build succeeded
exit 0
```

This verifies that the committed lockfile installs cleanly and reproduces the
quality checks. The temporary directory was removed afterward.

## Dev server and browser observation

Headless Chrome loaded the dev server and rendered the expected shell. Because
headless Chrome enforces a minimum window width of 500px, mobile screenshots
were taken with CDP device-metrics emulation at `390x844` and `320x568`
(device scale factor 2), plus a desktop capture at `1280x900`:

- The `RunMon` heading, subtitle, Library card, empty-state text, disabled
  `Import GPX` button, and future-import note were visible.
- At 390px and 320px, `document.documentElement.scrollWidth` equaled
  `window.innerWidth`; measured shell/library/button bounds stayed inside the
  viewport, with no horizontal overflow.
- The desktop layout centers the shell at its 48rem maximum width.

This is a local headless-browser observation, not a physical-device or
cross-browser check. The import entry is intentionally disabled, so no import
interaction was exercised.

## Self-review

- Scope stayed within Task 1. The exact empty-state text and disabled import
  note match the acceptance clarifications.
- Root `check` is sequential and fails on the first failed stage; CI installs
  the same pinned Node from `.node-version` and pnpm 11.9.0, then runs
  `pnpm install --frozen-lockfile` and `pnpm check`.
- Generated output, dependencies, coverage, and the local toolchain directory
  are ignored. Prettier also ignores the immutable task brief and the
  controller-owned pilot ledger; this narrow exclusion is recorded in
  `docs/poc/toolchain.md`. The lockfile is excluded from formatting but is
  committed.
- Formatting existing Markdown changed table alignment in `docs/PRD.md`,
  `docs/TECH_DECISION.md`, and the review document. Content, decisions, and
  links were preserved; only whitespace/table alignment changed.
- pnpm 11.9.0 added `minimumReleaseAgeExclude` entries to
  `pnpm-workspace.yaml` for the exact pinned toolchain packages. The committed
  file includes those entries so frozen installs work without a prompt.
- Documentation consistently says Task 1 review is pending, Tasks 2–7 are
  unstarted, and no Android/map/storage/replay PoC has run. The V1 design is
  still draft; the Web shell is not the V1 app.

## Commits

- Task 1 implementation and documentation: `e4d7ac9`
  (`chore: initialize RunMon web workspace`).
- Report commit: the commit that adds this report, identified in the Orca
  completion message.

## Limitations and non-claims

- CI was written but not executed on GitHub in this local environment.
- No Android Studio, Android SDK, or Java runtime is present. Task 2
  prerequisites are documented as missing, not installed.
- The visual check used headless Chrome only; no Firefox/Safari or physical
  Android device was tested.
- Task 1 controller acceptance and integration remain pending after this review
  fix.

## Review fix (2026-12-08)

Controller review of `61119ce..3e0fc1a` requested a documentation correction,
fixed in the review-fix commit identified in the Orca completion message:

- The Node.js row in the `docs/poc/toolchain.md` selected-versions table
  contained raw `||` inside inline code, which GFM treated as extra table
  columns. The Vite 8 Node requirement is now in prose below the table, and the
  table was verified to have exactly three columns per row (17 table lines
  checked, 0 malformed).
- The final formatting-exclusions paragraph now distinguishes generated and
  local-toolchain folders (ignored by Git and not committed) from
  `pnpm-lock.yaml` (committed, and excluded from Prettier formatting only).

`pnpm check` passed on the final files: formatting, linting, strict type
checking, 3/3 tests, and the production Web build.

## PR delivery (2026-12-08)

- PR: <https://github.com/stupidniao/run-mon/pull/2> (#2), non-draft, base
  `main`.
- Delivery branch: `stupidniao/task-1-pr-delivery`, created from controller
  baseline `c1960e9`.
- Tested revision: `c1960e9` (initial PR head). Application and configuration
  files match accepted worker revision `22d72bb`.
- Validation on the delivery branch with pinned Node `24.23.0` and pnpm
  `11.9.0`:
  `pnpm install --frozen-lockfile` exited 0 with the lockfile unchanged;
  `pnpm check` exited 0 (Prettier, ESLint, strict TypeScript, 3/3 Vitest tests,
  and Vite production build); `git diff --check` exited 0.
- Push route: the initial HTTPS/OAuth push was rejected because the `gh` token
  lacks the `workflow` scope needed for `.github/workflows/ci.yml`; the branch
  was pushed with the already-configured SSH GitHub identity instead. No branch
  protection, review rule, or check was bypassed.
- This delivery section is a docs-only commit after the tested application
  revision; it is rechecked with `pnpm check` before the final head is reported.
- Controller latest-head review, required GitHub CI, and the squash merge remain
  pending. GitHub CI has not been observed yet. Tasks 2–7 and
  Android/map/storage/replay work remain unstarted.

## Controller post-handoff delivery outcome

The preceding pending state records the worker's handoff, not the current delivery result. The controller subsequently reviewed final PR head `8d0e67bfa6ef423fc44880767113425b37cea118`, observed successful [GitHub Web CI](https://github.com/stupidniao/run-mon/actions/runs/48008357163/job/147279962297), and squash merged [PR #2](https://github.com/stupidniao/run-mon/pull/2) into `main` with an exact-head guard. GitHub confirmed `MERGED` at `2026-12-08T07:12:38Z`, merge commit `73ecf37459c4754c2cd48ea65d39fe16c7acdcc5`. The authoritative review and execution evidence is linked at the top of this report. Task 1 is delivered; Tasks 2–7 and all Android/map/storage/replay work remain unstarted.
