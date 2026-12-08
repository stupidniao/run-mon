# Task 2 Engineering Review

Controller review, 2026-12-08. Reviewed implementation head `256d20ea5b88186ee1d241451280b22a40cb169e` of [PR #4](https://github.com/stupidniao/run-mon/pull/4). Initial disposition: **changes requested; not accepted or merged**. A separate worker follow-up is merging the parallel-orchestration docs, so the final head must be reviewed again.

## Verified evidence

- GitHub [run 48013978283](https://github.com/stupidniao/run-mon/actions/runs/48013978283) is associated with the reviewed head and completed successfully for Web quality and the real Android debug APK build.
- Controller downloaded artifact `runmon-android-debug-apk` from that run. `app-debug.apk` is 5,165,973 bytes; SHA-256 `4bb2fbdf745093713e2c4c8f36a1c69a3f62e5c04df510c5bc866278758f252c`, matching the worker report. Packaged `assets/capacitor.config.json` contains `dev.runmon.app`, `RunMon`, `webDir: dist`, mixed content false, and no server block; bundled Web index exists.
- A clean `git archive` of the reviewed head installed with `pnpm install --frozen-lockfile` under Node 24.23.0/pnpm 11.9.0. The controller used a temporary review copy, without modifying the active worker's worktree.
- These facts do not establish physical-device, target-region, lifecycle or upgrade acceptance. ADR-006 stays Proposed.

## Findings returned to the original worker

1. **P2: provider/tile failure after style load is ignored.** `apps/client/src/map/MapView.tsx:165` handles remote errors only before `styleReadyRef` is true. When style JSON loads but subsequent tile/source requests fail, or later offline panning fails, there is no warning/fallback/retry. A controller regression appended to the temporary copy rendered MapView, fired `style.load`, then a provider tile error with source/tile metadata. Querying the Retry map tiles button failed. Command: `pnpm --filter @runmon/client exec vitest run src/map/MapView.test.tsx -t 'controller regression' --reporter=dot`; exit 1, one failed regression. Require a retained route plus visible nonblocking fallback/retry, bounded repeated-error behavior, recovery/disposal regressions, and browser evidence allowing style JSON while failing provider tiles/source requests.
2. **P2: Manifest cleartext guard misses valid single-quoted XML.** `apps/client/scripts/check-native-config.mjs:96` matches only double-quoted true. A direct call with `<application android:usesCleartextTraffic='true' />` returned an empty issues array; controller assertion exited 1 because enabled cleartext was accepted. Require quote-independent rejection and safe false/absent cases, plus packaged-file and CLI regressions with safe JSON and unsafe Manifest.

Also clarify that `assembleDebug` produces a debug-signed APK, not an unsigned release artifact; normal same-signature upgrade remains unverified. No release-signing decision is implied.

Feedback sent as `msg_24a166022844` to active follow-up `ctx_a9351930410e` (`task_6df01c647d73`, same Task 2 worker/worktree). The original Task 2 Orca completion is a handoff only. The controller requires fixes, new-head Web/Android CI, matching APK provenance, and renewed head review before merge. No downstream gate was resolved.
