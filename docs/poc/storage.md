# Web storage PoC — IndexedDB, Dexie, and the shared repository contract

- Status: Task 4A worker implementation evidence. Web storage is implemented and locally checked; controller review and PR merge are pending. Native/Android durability is not tested here and remains pending Task 4B.
- Date: 2026-12-08
- Worker branch: `stupidniao/runmon-task-4a-storage`
- PR: [#8](https://github.com/stupidniao/run-mon/pull/8)
- Related: [Task 4A brief](../tasks/task-04a-web-storage.md), [V1 replay design](../superpowers/specs/2026-12-07-v1-replay-design.md), [ADR-009](../adr/ADR-009-local-persistence.md), [Task 4A report](../execution/task-4a-report.md)

## Scope

Task 4A delivers the Web persistence half of the V1 repository split:

- `@runmon/core` activity types and the database-independent `ActivityRepository` port.
- `@runmon/storage` with a shared `runRepositoryContract`, a Dexie/IndexedDB adapter, schema versions and migration, and a separately exported test harness.
- An isolated browser runner that executes the same contract in an actual browser and checks persistence across a browser restart.

It does not add SQLite, Capacitor/native code, an import/library UI, App wiring, or native CI. It does not change Task 3's `ParsedTrack` fields or parser behavior.

## Environment and pinned dependencies

Toolchain used for all evidence:

| Component       | Version                  | Notes                                                                  |
| --------------- | ------------------------ | ---------------------------------------------------------------------- |
| Node.js         | `24.23.0`                | Pinned toolchain at `/tmp/runmon-toolchain/node-v24.23.0-darwin-arm64` |
| pnpm            | `11.9.0`                 | Workspace lockfile; `pnpm install --frozen-lockfile` succeeds          |
| Dexie           | `4.4.7`                  | IndexedDB adapter; current registry version checked 2026-12-08         |
| fake-indexeddb  | `6.2.9`                  | Unit-test IndexedDB API implementation; not browser evidence           |
| Vitest          | `5.1.2`                  | Package unit tests                                                     |
| Vite            | `8.4.1`                  | Builds the isolated browser runner bundle                              |
| playwright-core | `1.65.2`                 | Drives the locally installed Chrome; no browser download               |
| Google Chrome   | `158.0.8127.108` (macOS) | Actual-browser evidence; headless, desktop, not Android WebView        |

Registry/documentation references checked for dependency selection:
[Dexie](https://www.npmjs.com/package/dexie) ([docs](https://dexie.org/)),
[fake-indexeddb](https://www.npmjs.com/package/fake-indexeddb),
[Playwright](https://playwright.dev/docs/library), and the
[IndexedDB API](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API).

## Schema version 2

The database name is supplied by the caller (for example `runmon` in Task 6). The
adapter owns these object stores:

| Store           | Key path | Indexes                                                               | Contents                                                   |
| --------------- | -------- | --------------------------------------------------------------------- | ---------------------------------------------------------- |
| `activities`    | `id`     | `&sha256` (unique), `importedAtMs`, `importOrder`, `[importOrder+id]` | Metadata and counts only; no raw bytes or points           |
| `rawFiles`      | `id`     | —                                                                     | Original file bytes as `Uint8Array`                        |
| `trackSegments` | `id`     | `activityId`, `[activityId+segmentIndex]`                             | Source segment boundary and point count                    |
| `trackChunks`   | `id`     | `activityId`, `[activityId+segmentIndex+chunkIndex]`                  | Normalized points in 1,000-point chunks per source segment |

Design points:

- `id` is the lowercase hexadecimal SHA-256 of the original bytes and `sha256`
  must equal `id`; the adapter rejects mismatched or non-hex identities.
- The unique `sha256` index makes duplicate identity a database constraint, not
  only an application check.
- `importOrder = -importedAtMs` gives IndexedDB a single ascending index whose
  order is descending import time and then ascending ID for ties. `list` opens
  only `activities`.
- Raw bytes, metadata, segment boundaries, and chunks are written in one Dexie
  read-write transaction. A failure before commit leaves no partial activity.
- Points are chunked per source segment, preserving segment boundaries and order.
  The chunk size is a named constant, `POINTS_PER_CHUNK = 1000`.
- No external raw-file store, Web SQL, SQLite/WASM layer, or in-memory fake is
  used in the adapter.

### Migration fixture

Version 1 is a pre-release legacy layout used only by migration fixtures: points
were stored inline on `trackSegments` rows and `activities` had no `importOrder`.
Version 2 is the current chunked layout. A version 1 database upgrades through a
Dexie upgrade transaction that:

1. reads each legacy segment's inline points and rewrites the segment row with a
   point count only;
2. writes 1,000-point chunks into `trackChunks`;
3. adds `importOrder` and recomputes total point/segment counts without changing
   metadata or raw bytes.

A freshly created database is created directly at version 2. The fixture has a
1,500-point first segment and a 2-point second segment, so upgrade evidence also
covers chunk boundaries and multiple segments. This is a fixture-only migration
history; there is no previously released app schema to preserve yet.

## Atomicity and duplicates

`insert` executes inside one `rw` transaction over all four stores:

1. check `activities` by `id` and then by the unique `sha256` index;
2. add raw bytes;
3. add every segment boundary and its chunks;
4. add the metadata row;
5. commit.

If a competing writer wins the `sha256`/primary-key race, the transaction aborts
with `ConstraintError`; the adapter treats that as `{ status: 'duplicate', id }`.
The abort discards any rows this writer added, so a race cannot leave a partial
activity. `delete` removes chunks, segments, raw bytes, and the metadata row in
one transaction. `list` never reads `rawFiles`, `trackSegments`, or
`trackChunks`; `get` is the operation that loads raw bytes and points.

Failure injection is only available through the separately exported
`@runmon/storage/test-harness`. The normal package entry exposes
`createDexieRepository`, `runRepositoryContract`, and the port/types; it does not
expose the harness, internal factory, hooks, or `failNextWrite`.

## Shared contract

`runRepositoryContract(harness: RepositoryHarness): Promise<ContractReport>` is
database-independent and imports no test framework. The harness surface is
`open`, `reset`, `failNextWrite`, and `seedLegacyDatabase`; the report has
`passed` and `failures`.

| Contract scenario             | What it asserts                                                                                                              |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Round trip after close/reopen | Raw bytes are byte-for-byte identical; source segments, segment boundaries, timestamps, nulls, and metadata are preserved.   |
| Renamed duplicate             | Same bytes under a different file name/metadata return `duplicate` and keep the originally stored activity unchanged.        |
| Concurrent duplicate          | Two repository connections inserting the same bytes settle as exactly one `inserted` and one `duplicate`; one row remains.   |
| Summary pagination            | Descending `importedAtMs`, ascending `id` ties, exact limit/offset pages, empty pages, zero limit, and summary-only objects. |
| Deletion                      | `get` is null and `list` is empty after delete and after reopening.                                                          |
| Mid-transaction failure       | The injected failure rejects insert, no activity/summary appears, reopening stays empty, and a later retry inserts normally. |
| Legacy fixture migration      | Metadata, raw bytes, source segments, 1,500/2 point counts, and 1,000/500/2 chunk boundaries survive upgrade and reopen.     |

Unit tests additionally install Dexie `reading` hooks and prove that `list`
performs zero raw/segment/chunk reads, then `get` performs all three. They also
count every store after a failed transaction and after delete, verify the unique
`sha256` index, and assert the production entry does not expose the harness.

## Commands and results

All commands use the pinned toolchain:

```sh
export PATH=/tmp/runmon-toolchain/node-v24.23.0-darwin-arm64/bin:/tmp/runmon-toolchain/pnpm/node_modules/.bin:$PATH
pnpm install --frozen-lockfile
pnpm --filter @runmon/storage test
pnpm --filter @runmon/storage typecheck
pnpm --filter @runmon/storage test:browser
pnpm check
```

### Unit result — fake IndexedDB (mock, not browser evidence)

```text
pnpm --filter @runmon/storage test
 ✓ src/dexie-repository.test.ts (8 tests)
 Test Files  1 passed (1)
      Tests  8 passed (8)
```

The shared contract reports `passed: 7`, `failures: []`. The additional adapter
tests cover 1,000-point chunks, summary-only reads, all-store deletion and
rollback counts, the unique index, the legacy chunk boundaries, identity
validation, and the production export surface.

### Actual-browser result — Chrome 158

`pnpm --filter @runmon/storage test:browser` builds the runner under
`packages/storage/browser` with Vite, serves it on loopback, launches the locally
installed Chrome through `playwright-core`, runs the shared contract, closes the
browser context, relaunches it with the same profile, and verifies a sentinel
activity without resetting the database. `CHROME_BIN` overrides the detected
executable.

```json
{
  "environment": "actual-browser",
  "browser": "Google Chrome 158.0.8127.108",
  "contractRun": {
    "phase": "run",
    "ok": true,
    "contract": { "passed": 7, "failures": [] },
    "persistence": {
      "sentinelFound": true,
      "bytesEqual": true,
      "segmentsEqual": true,
      "schemaVersion": 2
    },
    "diagnostics": {
      "secureContext": true,
      "indexedDb": true,
      "webCrypto": true
    }
  },
  "browserRestart": {
    "phase": "reopen",
    "ok": true,
    "persistence": {
      "sentinelFound": true,
      "bytesEqual": true,
      "segmentsEqual": true,
      "schemaVersion": 2
    },
    "priorRun": { "present": true, "contractOk": true, "passed": 7 }
  },
  "pageErrors": [],
  "ok": true
}
```

The browser runner is isolated from the app entry and is not part of CI, so it is
repeatable locally but not a required CI job. The reported `passed: 7` is the
seven shared contract scenarios, not seven browser-only assertions.

### Full workspace

`pnpm check` passes under the pinned toolchain: Prettier, ESLint, recursive
TypeScript typecheck, 215 unit tests (82 client, 77 parser, 48 geo, 8 storage),
and the production Web build.

## Mock versus actual browser

The fake-IndexedDB suite is fast and deterministic but runs on an in-memory
implementation of the IndexedDB API inside Node. It is not browser evidence and
does not prove disk persistence, quota behavior, or browser eviction. The Chrome
run executes the same contract on real IndexedDB in a real browser, and the
second Chrome launch verifies persistence after the browser process and page were
closed. Neither run proves Android WebView or SQLite durability.

## Limitations and pending evidence

- **Native persistence is pending.** No SQLite plugin, Capacitor bridge, Android
  WebView storage, forced-termination/reopen, or APK upgrade check was performed
  here; Task 4B owns that. Web success must not be reported as native acceptance.
- Only desktop headless Chrome `158.0.8127.108` on macOS was exercised. Safari,
  Firefox, Android Chrome/WebView, and iOS are untested.
- Browser storage can be cleared by the user, browser policy, or quota/eviction.
  The adapter surfaces write rejection rather than success, but quota pressure,
  `navigator.storage.persist()`, and very large raw files were not tested.
- No 10,000- or 100,000-point write/replay benchmark was run. The initial
  1,000-point chunk size is a starting value, not a tuned optimum.
- The version 1 layout is a pre-release migration fixture; there is no shipped
  upgrade history yet. Future schema changes must add a new Dexie version and
  preserve this contract.
- Failure injection exists only in the test harness. It is not a production
  recovery or retry feature.
- The app entry is unchanged: import UI, file picking, and library/replay wiring
  remain in Task 6.

## Files

- `packages/core/src/activity.ts`, `repository.ts`, `index.ts` — types and port.
- `packages/storage/src/repository.contract.ts` — shared contract and fixtures.
- `packages/storage/src/dexie-repository.ts` — Dexie adapter and internal test factory.
- `packages/storage/src/dexie-harness.ts` — separate test harness export.
- `packages/storage/src/migrations.ts` — schema versions, stores, chunking, upgrade.
- `packages/storage/src/dexie-repository.test.ts` — fake-IndexedDB tests.
- `packages/storage/browser/` — isolated actual-browser runner.
- `packages/storage/package.json`, `tsconfig.json`, `vitest.config.ts` — package config.
- `docs/adr/ADR-009-local-persistence.md`, `docs/execution/task-4a-report.md` — this evidence set.
