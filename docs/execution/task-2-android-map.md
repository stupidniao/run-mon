# Task 2 Android and Map PoC Execution

Date: 2026-12-08. Controller-owned record.

## Authorization and scope

The user requested Task 2 through the established Orca/DeepSeek workflow. Follow-up answers explicitly select: generate the APK first because no physical device is currently available, keep physical-device acceptance pending, and support mainland China plus overseas map usage.

The current engineering stage covers a Capacitor Android project, production-safe packaged configuration, MapLibre/synthetic-track PoC with offline/error behavior, Web/native CI, and a downloadable debug APK. This engineering delivery can be reviewed/merged under the standing PR policy once its actual checks pass. Full Task 2 completion, mainland/overseas field validation, and MapLibre ADR acceptance still require the deferred device evidence. The user subsequently authorized orchestration of Tasks 3–7 in separate workers; see [parallel ledger](v1-parallel-plan.md). This worker's assignment remains Task 2 only. Release publication and deployment remain separately authorized.

## State

- Baseline main: `d909eb3fd084d3738be417bc23f5e8f87feb9c65` (Task 1 and its verified delivery records).
- Controller branch: `orchestrate/task-2-android-map`.
- Run: `run_cec8d28439d8`.
- Task: `task_3f00aedb834c`, dispatched as `ctx_d926c6bc560d` to `structworker_9135751c-0f94-4935-82c5-14f94ea0598a`.
- Worker worktree: `/Users/mbbljy/orca/workspaces/run-mon/runmon-task-2-android-map`, started from committed baseline `82e9aa5b8f6d3bbcca02b8ed8392cc648b1c1b84`.
- Agent: DeepSeek Harness `dsh`; verify actual selected provider/model and generation, not just discovery.
- Brief: `docs/tasks/task-02-android-map.md`.
- Worker report destination: `docs/execution/task-2-report.md` in the worker branch.
- Engineering implementation reported in [PR #4](https://github.com/stupidniao/run-mon/pull/4), head `256d20ea5b88186ee1d241451280b22a40cb169e`; Web and Android CI run `48013978283` passed and the controller verified its APK hash/config.
- Controller initial review: changes requested for post-style tile-error handling and the Manifest cleartext guard; **not accepted or merged**. See [review evidence](../reviews/2026-12-08-task-2-review.md).
- Documentation follow-up `ctx_a9351930410e`, task `task_6df01c647d73`, completed as head `ac0d828c412683c517415b8badd6cfa762874bf1`; worker reports CI `48014610786` passed. This docs-only merge does not address the two code findings. Feedback `msg_24a166022844` is now running as follow-up `ctx_04521d8c985b` in the same worker/worktree; fixes, current-head CI/APK and renewed review remain required.
- Physical device: unavailable; all handset install/WebView/GPU/lifecycle/upgrade/Live Reload checks pending.
- Regional requirement: mainland China and overseas; actual field/network verification pending.

## Preflight and rulings

| Concern                  | Evidence or ruling                                                                                                                                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Prerequisite code        | Remote main was checked and contains Task 1; no open PR was found at preflight.                                                                                                                                                      |
| Local Android tools      | No usable Java runtime, Android SDK/adb/sdkmanager, or Android Studio was found. Do not confuse local CLI shims with an installed JDK. CI-native compilation and APK generation can establish the requested engineering deliverable. |
| User-adjusted acceptance | No phone now; APK delivery first. Keep device gates pending and MapLibre proposed instead of blocking code work or claiming the full PoC passed.                                                                                     |
| Region/provider          | Both mainland China and overseas required. Include synthetic WGS84 fixtures/configurable vector provider; document single-host observations separately from two-region evidence.                                                     |
| Scope boundary           | Map fixture only; GPX import remains disabled. No persistent activity library, replay, game, integrations, or empty packages.                                                                                                        |
| Task 1 commands/tests    | Keep the existing Web quality path green while adding native build/safety checks and map boundary tests.                                                                                                                             |
| Native copied assets     | Guard packaged/generated Capacitor config as well as source config; Live Reload must never leak into the normal debug APK artifact.                                                                                                  |
| Evidence and finality    | Worker PR creation, controller latest-head review, actual CI/APK, and observed merge define engineering delivery; phone acceptance is separately pending.                                                                            |

## Review and delivery evidence

Initial review and actual CI/APK evidence are recorded in the review linked above. APK SHA-256 for the reviewed head is `4bb2fbdf745093713e2c4c8f36a1c69a3f62e5c04df510c5bc866278758f252c`. Final accepted head, corrected checks and merge SHA remain pending. The worker is also merging updated parallel-orchestration docs; any newer head requires renewed review/check evidence. Do not mark pending checks passed.
