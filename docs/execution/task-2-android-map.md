# Task 2 Android and Map PoC Execution

Date: 2026-12-08. Controller-owned record.

## Authorization and scope

The user requested Task 2 through the established Orca/DeepSeek workflow. Follow-up answers explicitly select: generate the APK first because no physical device is currently available, keep physical-device acceptance pending, and support mainland China plus overseas map usage.

The current engineering stage covers a Capacitor Android project, production-safe packaged configuration, MapLibre/synthetic-track PoC with offline/error behavior, Web/native CI, and a downloadable debug APK. This engineering delivery can be reviewed/merged under the standing PR policy once its actual checks pass. Full Task 2 completion, mainland/overseas field validation, and MapLibre ADR acceptance still require the deferred device evidence. Tasks 3–7, release publication, and deployment are not authorized.

## State

- Baseline main: `d909eb3fd084d3738be417bc23f5e8f87feb9c65` (Task 1 and its verified delivery records).
- Controller branch: `orchestrate/task-2-android-map`.
- Run: `run_cec8d28439d8`.
- Task: `task_3f00aedb834c` (ready for dispatch); Dispatch/worker identity pending startup receipt.
- Agent: DeepSeek Harness `dsh`; verify actual selected provider/model and generation, not just discovery.
- Brief: `docs/tasks/task-02-android-map.md`.
- Worker report destination: `docs/execution/task-2-report.md` in the worker branch.
- Engineering implementation, Web checks, Android CI/APK, PR review/merge: pending.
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

To be populated after the worker reports: baseline/head range, complete changed-file review, relevant checks, selected dependency/tool versions, APK artifact/run/hash, provider/coordinate observations, corrections, PR URL/CI, merge SHA, and deferred manual gates. Do not mark pending checks passed.
