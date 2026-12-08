# Task 4A report — repository port, shared contract, and Dexie

- Status: accepted and merged. PR #8 head `bf0b9b3cf13f1c3f2b9bc13aa33a65a30230b95f` passed controller review and CI, then squash-merged as `a309b17c907aea7a6684a8d089ab97f3871a48af` at `2026-12-08T08:33:52Z`.
- Worker branch: `stupidniao/runmon-task-4a-storage`
- Dispatch baseline: `a1ed284` (controller documentation baseline; it did not yet contain the merged Task 3 code)
- Baseline refresh: `d6a8919` merged `origin/main` `4d4e6e5` (Task 3 PR #6); `03a75de` merged `origin/main` `ad30dbc` (Task 2 PR #4); `3bfe7ef` merged `origin/main` `47d3eed` (Task 5B PR #7) and preserved the merged replay geometry code/report
- Implementation commit: `b700b9f` (`feat: add transactional Dexie activity repository`)
- PR: [#8](https://github.com/stupidniao/run-mon/pull/8) (base `main`; the reviewed head includes this report and the docs commit)
- Toolchain: Node `24.23.0`, pnpm `11.9.0` from `/tmp/runmon-toolchain`
- Report date: 2026-12-08

## Delivered scope

- `@runmon/core` now exports `Activity`, `ActivitySummary`, `ActivityRepository`, and the insert result type. Task 3's `ParsedTrack`, `TrackPoint`, and `TrackSegment` definitions are unchanged.
- `@runmon/storage` provides:
  - `createDexieRepository({ databaseName }): Promise<ActivityRepository>` as the normal production factory;
  - `runRepositoryContract(harness): Promise<ContractReport>` with no Vitest or Dexie import;
  - `@runmon/storage/test-harness` exporting `createDexieHarness` and its test-only hooks;
  - Dexie schema version 2 with `activities`, `rawFiles`, `trackSegments`, and 1,000-point `trackChunks`;
  - a version 1 → version 2 migration for the legacy fixture layout;
  - an isolated Vite/playwright-core browser runner under `packages/storage/browser/`.
- Docs added: [Web storage PoC](../poc/storage.md), [ADR-009](../adr/ADR-009-local-persistence.md), and this report.

No Task 4A edits were made to the app entry, import UI, Capacitor/Android project, or CI. The worker refreshed its branch by merging accepted `main` changes before final validation.

## Red then green

Before the adapter existed, the shared contract test ran against a harness stub that threw `not implemented`:

```text
pnpm --filter @runmon/storage test
 ❯ src/dexie-repository.test.ts (1 test | 1 failed)
Error: not implemented
 ❯ createDexieHarness src/dexie-harness.ts:4:9
 Test Files  1 failed (1)
      Tests  1 failed (1)
```

After implementing the schema, migration, transaction, and harness:

```text
pnpm --filter @runmon/storage test
 ✓ src/dexie-repository.test.ts (8 tests)
 Test Files  1 passed (1)
      Tests  8 passed (8)
```

The shared contract itself reports `passed: 7`, `failures: []`. The other adapter tests strengthen the contract where a database-independent harness cannot inspect stores directly.

## Contract coverage

| Brief requirement                                    | Evidence                                                                                                                                                                                                           |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Byte-for-byte raw data and source segments on reopen | Contract round-trip scenario compares the exact `Uint8Array` and segment arrays before close and after reopening.                                                                                                  |
| Renamed duplicate                                    | Contract inserts the same bytes with a new file name/name/time; status is `duplicate`, the original row is unchanged, and the list still has one item.                                                             |
| Concurrent duplicate                                 | Contract opens two repository connections and inserts the same bytes concurrently; exactly one `inserted` and one `duplicate` remain, with one stored row.                                                         |
| Summary pagination and no raw/point loading          | Contract checks descending import time, ascending ID ties, limit/offset/zero-limit/empty pages, and summary-only keys. A unit test installs Dexie read hooks and proves `list` reads zero raw/segment/chunk rows.  |
| All-owned-data deletion                              | Contract checks null/empty after delete and reopen. A unit test counts all four stores at zero after delete.                                                                                                       |
| Mid-transaction write failure rollback               | The harness arms a failure after metadata/raw/chunks are staged; contract checks rejection, absent activity, empty reopen, and a later successful retry. A unit test counts every store at zero after the failure. |
| Legacy-fixture migration                             | The v1 fixture has a 1,500-point segment and a 2-point segment. Contract checks metadata, raw bytes, exact segments after upgrade/reopen; unit tests check 1,000/500/2 chunk boundaries and segment point counts.  |

Additional unit assertions cover the production export surface (no harness,
internal factory, or `failNextWrite`), the database-enforced unique `sha256`
index, 1,000-point chunk sizes, and SHA-256 identity validation.

## Actual-browser evidence

Command:

```sh
pnpm --filter @runmon/storage test:browser
```

The runner builds only `packages/storage/browser`, serves it on loopback, runs the
shared contract in Google Chrome `158.0.8127.108` (macOS, headless), closes the
browser context, relaunches Chrome with the same profile, and reads a sentinel
activity without resetting its database.

Result: `environment: actual-browser`, contract `passed: 7`, `failures: []`,
`sentinelFound: true`, `bytesEqual: true`, `segmentsEqual: true`,
`schemaVersion: 2`, `priorRun.contractOk: true`, `pageErrors: []`, overall
`ok: true`.

This distinguishes real-browser evidence from the fake-IndexedDB unit run. It is
still desktop Chrome only: it is not Android WebView, SQLite, forced termination,
APK upgrade, quota pressure, or a device benchmark. The runner is not part of
`pnpm check` or CI.

## Task 5B refresh (2026-12-08)

PR #8 became dirty after PR #7 (Task 5B) merged as `47d3eed`. I merged
`origin/main` as `3bfe7ef`; the only conflict was `README.md`. The merged
`packages/geo-engine/src/replay.ts`, `replay.test.ts`, `index.ts`, and
`docs/execution/task-5b-report.md` were preserved unchanged. README now records
Task 2, Task 3, Task 5A, and Task 5B as delivered, with Task 4A still in
controller review at the time of that refresh. The follow-up review accepted
the refreshed PR head, which was merged as recorded above.

After the refresh, `pnpm check` passes with 215 tests (82 client, 77 parser, 48
geo, 8 storage), and the storage browser contract still passes in Chrome
`158.0.8127.108` with 7/7 contract scenarios and restart persistence. The exact
refreshed PR head is reported in the coordinator dispatch because it includes
this documentation commit.

## Checks

```sh
pnpm install --frozen-lockfile          # pass, already up to date
pnpm --filter @runmon/storage typecheck # pass
pnpm --filter @runmon/storage test      # 8 tests pass
pnpm --filter @runmon/storage test:browser # Chrome 158, 7/7 contract + restart persistence
pnpm check                              # format, lint, typecheck, 215 tests, Web build pass
```

`pnpm check` includes 82 client, 77 parser, 48 geo, and 8 storage tests (215
total). The production Web build succeeds with the merged Task 2 Android/map and
Task 5B replay-geometry code.

## Dependencies

Dexie `4.4.7`, fake-indexeddb `6.2.9`, playwright-core `1.65.2`, and Vite
`8.4.1` were selected from the current registry on 2026-12-08 and pinned exactly.
`playwright-core` drives the locally installed Chrome and does not download a
browser. The lockfile was refreshed after merging Task 2; `pnpm install
--frozen-lockfile` passes.

## Limitations and remaining work

- Native persistence is not implemented or accepted here. SQLite plugin
  evaluation, Capacitor wiring, forced termination/reopen, APK upgrade, bridge
  performance, and device checks remain Task 4B and physical-device work.
- Web evidence covers one desktop Chrome version only. Safari, Firefox, Android
  WebView, quota/eviction, `navigator.storage.persist()`, and very large tracks
  are untested.
- No 10,000/100,000-point write/read benchmark was run; the 1,000-point chunk size
  is an initial value.
- Version 1 is a pre-release migration fixture, not a shipped schema.
- Controller review of the port and schema, PR checks, merge, and any requested
  fixes remain. Task 4B must not start before controller acceptance and merge.
