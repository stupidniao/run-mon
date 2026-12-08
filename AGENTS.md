# Project instructions

- Always create a new branch before making any change in this git repository.
- Always keep docs inside the project consistent when making a change. Review the affected documentation and update it in the same change as the behavior, scope, architecture, or workflow it describes.
- When a decision is still proposed or awaiting approval, preserve that status across documents. Do not describe planned or unverified behavior as implemented or verified.

## Project context and documentation

RunMon is an Android-first, local-first running application. The repository contains product and technical design documents plus the Task 1 Web workspace: a pnpm monorepo whose `apps/client` package (`@runmon/client`) is a minimal React and Vite shell with strict TypeScript, ESLint, Prettier, Vitest, and React Testing Library checks. Android packaging, maps, storage, replay, and device PoCs are not implemented. Tasks 2–7 remain unstarted and V1's detailed design remains draft.

## Orca execution workflow

- Before dispatching or resuming work, read `docs/ORCA_WORKFLOW.md` and the latest task execution/review records. Preserve the verified controller/DeepSeek division of responsibilities across sessions.
- The current controller session owns planning, task briefs, design decisions, code review, progress tracking, and integration.
- DeepSeek Harness (`dsh`) workers perform implementation, tests, code fixes, and related documentation updates through Orca supervised orchestration. The controller reviews their changes rather than writing application code itself.
- Start each implementation task in an Orca-managed child worktree on a new task branch based on the committed project baseline. For an explicitly authorized task, the worker may push its task branch and create/update a PR to `main`; the controller performs review and merging under the standing policy below. Do not start unassigned tasks, publish releases, or deploy without separate authorization.
- Select a baseline commit that includes all required accepted task results and handoff documents. Do not default to `origin/main` when accepted work exists only on local integration branches.
- Workers must not delegate to additional agents or review their own work as the controller. Send questions and completion reports through Orca's dispatch context. Return branch, commit IDs, checks with outcomes, limitations, and the report path.
- A worker completion report starts controller review; it is not review acceptance. Fixes return to the assigned DeepSeek worker. Integrate only after review passes.
- Keep controller review and acceptance in the versioned execution/review records. Orca `task-update --note` is worker-only; the controller must not use it to annotate settled worker tasks.
- Standing PR policy, confirmed by the user on 2026-12-08: after the controller accepts the latest PR head, all task-required validation and required CI checks pass, conflicts are resolved, and repository branch/review rules are satisfied, the controller is authorized to squash merge the PR into `main` without asking again. Verify and bind the merge to the reviewed head SHA; any new commit requires renewed review/check evidence. Never bypass protection, required reviews, or failed/pending checks with admin privileges. Record PR URL, accepted head SHA, checks, and merge commit in the execution/review records.
- PR delivery is complete only after the controller observes the remote PR as merged and records its merge commit. Local integration, worker completion, a created PR, or queued auto-merge alone must not be reported as final delivery.
- Task 1 passed review and local integration; the user has now directed that its PR delivery be completed too. The original DeepSeek worker owns PR creation and push, while the controller owns latest-head review, CI/rule checks, and squash merge. Track current remote progress in `docs/execution/task-1-pilot.md`. Tasks 2–7 remain unstarted and their design details remain draft. The policy does not authorize additional task scope, release publication, or deployment.

- `README.md`: project entry point and documentation index.
- `docs/ORCA_WORKFLOW.md`: reusable Orca/DeepSeek procedure, task artifacts, resume instructions, and verified pilot lessons.
- `docs/PRD.md`: product vision, release scope, and roadmap.
- `docs/TECH_DECISION.md`: architectural direction and technical validation gates.
- `docs/superpowers/specs/2026-12-07-v1-replay-design.md`: current V1 GPX replay design and its approval status.
- `docs/superpowers/plans/2026-12-08-runmon-v1-initialization.md`: draft initialization and replay execution plan; keep its assumptions aligned with the design.
- `docs/reviews/2026-12-08-tech-decision-review.md`: technical review and its disposition in the V1 design.
- `docs/tasks/task-01-web-foundation.md`: self-contained DeepSeek Task 1 brief.
- `docs/tasks/task-01-pr-delivery.md`: Task 1 worker-owned PR creation closeout; supersedes the original brief's local-only restriction for delivery.
- `docs/execution/task-1-pilot.md`: controller-owned pilot status and review record.
- `docs/execution/task-1-report.md`: worker implementation report for Task 1.
- `docs/poc/toolchain.md`: selected Node/pnpm/tool versions, documentation links, and missing Android/Java prerequisites.
- `docs/reviews/2026-12-08-task-1-review.md`: controller review, correction, acceptance, and integration evidence.

When implementation plans are added, keep them consistent with the approved design. If documents conflict, reconcile the conflict explicitly rather than silently treating one document as approval of a different scope.
