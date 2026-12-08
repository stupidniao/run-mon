# Task 7: Acceptance tooling, performance, and upgrade handoff

Queued assignment; controller must review and observe Task 6's remote merge, then refresh concrete commands/paths before launch. Follow [parallel worker rules](parallel-worker-rules.md), original [Task 7](../superpowers/plans/2026-12-08-runmon-v1-initialization.md#task-7-device-performance-upgrade-and-release-handoff), and V1 design. This authorizes engineering checks and a reviewable acceptance package, not release publication or deployment.

Own `apps/client/src/features/poc/replay-metrics.ts`, `scripts/check-release.mjs`, deterministic fixture tooling additions, `docs/poc/{v1-acceptance.md,replay-performance.md,upgrade.md}`, `docs/execution/task-7-report.md`, root `verify:v1` command and CI as needed. Do not redesign product behavior; return code fixes to the owning worker or ask the controller for a bounded assignment.

- [ ] Write failing release guards for packaged server.url/cleartext, debug harness/metrics in normal production, missing artifact/config; implement checks and combine real Web/unit/E2E/native checks in `pnpm verify:v1`. Preserve all previous guards.
- [ ] Generate deterministic synthetic 10k/100k fixtures within the 20 MiB cap; provide repeatable read-only/private-coordinate-free metrics and acceptance steps. For a foreground 30-second 10k replay, record three runs with median frame <=33.4 ms, p95 <=100 ms, seek <=100 ms; retain source points and separate display tuning from source fidelity.
- [ ] Document/execute available 100k import-save-reopen, 100 duplicate imports, five lifecycle cycles, offline/retry and normal install-over-APK-upgrade scenarios, verifying persisted original-byte hashes. Never treat Web/mock/emulator evidence as physical handset evidence.
- [ ] Run actual available checks and record device/tool/build IDs, commands, results, artifacts, and pending items. With no phone, keep all physical performance, force-stop/upgrade/lifecycle and two-region checks pending. Do not mark V1 accepted/released or ADRs passed from APK build alone. Signing/release/license publication requires separate authorization.
- [ ] Commit, refresh main, create PR and report per shared rules.

Placement: this machine (local), this project and its existing orchestration Run are set up here.
