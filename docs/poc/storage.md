# Local storage PoC — Web Dexie and Android SQLite

- Status: Task 4A Web storage is accepted and merged. Task 4B native SQLite
  engineering is implemented with a successful local Android debug build, but
  native durability remains pending physical-device acceptance.
- Worker branch: `stupidniao/runmon-task-4b-native-storage` (Task 4B)
- Date: 2026-12-08
- Task 4A PR: [#8](https://github.com/stupidniao/run-mon/pull/8)
- Related: [Task 4A brief](../tasks/task-04a-web-storage.md),
  [Task 4B brief](../tasks/task-04b-native-storage.md), [V1 replay design](../superpowers/specs/2026-12-07-v1-replay-design.md),
  [ADR-009](../adr/ADR-009-local-persistence.md), [Task 4A report](../execution/task-4a-report.md),
  [Task 4B report](../execution/task-4b-report.md)

## Scope

Task 4A delivers the Web persistence half of the V1 repository split:

- `@runmon/core` activity types and the database-independent `ActivityRepository` port.
- `@runmon/storage` with a shared `runRepositoryContract`, a Dexie/IndexedDB adapter, schema versions and migration, and a separately exported test harness.
- An isolated browser runner that executes the same contract in an actual browser and checks persistence across a browser restart.

Task 4B adds the Android half on the same port and contract: a Capacitor SQLite
adapter, a platform repository factory, an isolated debug contract runner, a
production-bundle guard, and focused CI additions. It does not add an
import/library UI or App storage wiring; Task 6 owns that. It does not change Task
3's `ParsedTrack` fields or the accepted Web schema semantics.

## Environment and pinned dependencies

Toolchain used for all evidence:

| Component         | Version                                                     | Notes                                                                  |
| ----------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------- |
| Node.js           | `24.23.0`                                                   | Pinned toolchain at `/tmp/runmon-toolchain/node-v24.23.0-darwin-arm64` |
| pnpm              | `11.9.0`                                                    | Workspace lockfile; `pnpm install --frozen-lockfile` succeeds          |
| Dexie             | `4.4.7`                                                     | IndexedDB adapter; current registry version checked 2026-12-08         |
| fake-indexeddb    | `6.2.9`                                                     | Unit-test IndexedDB API implementation; not browser evidence           |
| Vitest            | `5.1.2`                                                     | Package unit tests                                                     |
| Vite              | `8.4.1`                                                     | Builds the isolated browser runner bundle                              |
| playwright-core   | `1.65.2`                                                    | Drives the locally installed Chrome; no browser download               |
| Google Chrome     | `158.0.8127.108` (macOS)                                    | Actual-browser evidence; headless, desktop, not Android WebView        |
| SQLite plugin     | `@capacitor-community/sqlite` `8.1.1`                       | Native Android adapter; SQLCipher is packaged even unencrypted         |
| JDK / Android SDK | Temurin `21.0.13.1` / platform `37.0`, build-tools `37.0.0` | Local Android debug build evidence, not a device                       |
| Node SQLite       | Node 24 `node:sqlite`                                       | Package tests only; real SQLite, not Android evidence                  |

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
TypeScript typecheck, 251 unit tests (98 client, 77 parser, 48 geo, 28 storage),
and the production Web build with the storage guard. The 20 storage tests include
the shared contract against real SQLite in Node (`node:sqlite`), plugin boundary
assertions, and the pre-existing Dexie suite.

## Native SQLite engineering (Task 4B)

### Plugin selection

Task 4B pins `@capacitor-community/sqlite` `8.1.1`. Selection evidence:

- Latest published release at the time (2026-08-06), with a maintained repository:
  <https://www.npmjs.com/package/@capacitor-community/sqlite> and
  <https://github.com/capacitor-community/sqlite/releases/tag/v8.1.1>.
- The maintainers' Capacitor 9 support issue states that the version 8 plugin
  already works with Capacitor 9 because it does not use removed APIs:
  <https://github.com/capacitor-community/sqlite/issues/716>.
- Capacitor 9 support is merged on master (PR `#722`), but the `9.0.0` release PR
  (`#718`) remains open. Pinning an unreleased major would not be reproducible:
  <https://github.com/capacitor-community/sqlite/pull/722> and
  <https://github.com/capacitor-community/sqlite/pull/718>.

The plugin does not have a Web fallback in this adapter. `@capacitor-community/sqlite`
bundles SQLCipher even for unencrypted databases; export classification and
licence review remain release-readiness work. No Web SQLite/WASM or external
raw-file store is introduced.

### Android schema and adapter

| Table            | Key path | Constraint/index                                   | Contents                                    |
| ---------------- | -------- | -------------------------------------------------- | ------------------------------------------- |
| `runmon_meta`    | `key`    | primary key                                        | schema version marker                       |
| `activities`     | `id`     | `sha256 UNIQUE`, `(import_order, id)`              | metadata and counts; no raw bytes or points |
| `raw_files`      | `id`     | primary key                                        | original bytes as base64 text               |
| `track_segments` | `id`     | unique `(activity_id, segment_index)`              | source boundary and point count             |
| `track_chunks`   | `id`     | unique `(activity_id, segment_index, chunk_index)` | 1,000-point JSON chunks per source segment  |

- `createPlatformRepository` selects Dexie on Web and the real Capacitor SQLite
  factory on Android. A Web bundle cannot open the native adapter, and an Android
  build without `VITE_STORAGE_TARGET=native` fails instead of falling back to
  IndexedDB.
- One plugin transaction covers raw bytes, segment boundaries, chunks, and
  metadata. Plugin `run` calls use `transaction=false` so they do not auto-commit
  inside that transaction.
- A process-level queue serializes operations per database name because the
  plugin exposes one read/write connection per database. The database `UNIQUE`
  constraint remains the duplicate safeguard; the queue makes concurrent calls
  deterministic on that shared connection.
- The driver treats the pinned v8.1.1 documented error-return values as failures:
  a resolved `message`, execute/run `{changes:{changes:-1}}`, and malformed query
  `values` throw instead of succeeding. Begin/commit/rollback results are checked
  too, so a failed commit cannot be reported as an inserted activity. Android
  `RetHandler` normally rejects with the message; the JS wrapper does not validate
  resolved failure shapes, so both paths are covered.
- Concurrent factory calls for one database share one in-flight
  create/open/schema promise (`pendingPools`). The pool entry is registered before
  the promise resolves, preventing duplicate `createConnection` calls and the
  plugin's "connection already exists" error; a failed initialization clears the
  pending entry so a later call can retry.
- Version 1 is a fixture-only inline-points layout. The upgrade rebuilds the
  current tables, preserves metadata/raw bytes/segment order, writes the same
  1,000/500/2 chunk boundaries as the Web fixture, records version 2 in
  `runmon_meta`, and rejects newer unknown versions.
- Raw bytes are base64 text and points are JSON text. This keeps the bridge
  payload platform-neutral; the trade-off is base64/JSON overhead, which the
  pending Android benchmark must measure.

### Debug runner and production guard

- `apps/client/src/features/poc/StoragePoc.tsx` runs the shared contract through
  `@runmon/storage/native-harness` on Android. It is loaded only by the isolated
  `contract.html`/`vite.contract.config.ts` entry.
- `pnpm --filter @runmon/client build:contract` builds `dist-contract`; the guard
  verifies that bundle contains both the native harness marker and the plugin.
- `pnpm --filter @runmon/client build` (Web) and `build:native` enforce the guard.
  The Web bundle contains no harness or plugin marker; the packaged Android assets
  contain no harness marker. `scripts/check-storage-harness.mjs` has fixture tests
  that fail on a marker, plugin in Web, missing contract markers, and a missing
  bundle.
- `android:contract:build` packages `dist-contract` into a clearly debug-only
  `app-debug-contract.apk` for a device/emulator run and restores the normal
  generated assets afterwards. It is not a product artifact.

### Commands and results

```sh
export PATH=/tmp/runmon-toolchain/node-v24.23.0-darwin-arm64/bin:/tmp/runmon-toolchain/pnpm/node_modules/.bin:$PATH
pnpm --filter @runmon/storage test
pnpm --filter @runmon/storage typecheck
pnpm --filter @runmon/client test
pnpm --filter @runmon/client build
pnpm --filter @runmon/client build:native
pnpm --filter @runmon/client build:contract
pnpm check
pnpm android:sync
pnpm android:build
```

Observed locally on 2026-12-08:

- Storage: 4 files / 28 tests passed; shared contract 7/7 with zero failures.
- Capacitor driver/factory tests: execute/run/query failure shapes, failed
  insert/commit/schema rollback, and concurrent initialization dedupe/retry.
- Client: 10 files / 98 tests passed, including platform selection and guard
  fixture tests.
- `pnpm check`: Prettier, ESLint, typecheck, 251 tests, Web production build and
  storage guard pass.
- `build:contract`: contract bundle built; guard reports 7 marker kinds present.
- `android:sync`: Capacitor finds `@capacitor-community/sqlite@8.1.1` and writes
  it into the generated Gradle settings; packaged config guard passes.
- Local Android debug build: Temurin JDK `21.0.13.1`, Android SDK platform
  `37.0`, build-tools `37.0.0`, Gradle `9.8.2`, **BUILD SUCCESSFUL**. The APK
  packages `libsqlcipher.so` and
  `assets/capacitor.plugins.json` registers
  `com.getcapacitor.community.database.sqlite.CapacitorSQLitePlugin`.
- Normal packaged assets pass the native storage guard; the contract APK builds
  separately with the harness marker.
- Remote CI run
  [48026487627](https://github.com/stupidniao/run-mon/actions/runs/48026487627)
  passed both jobs: Web checks + contract bundle, and the real Android debug build
  - packaged-asset guard + debug contract APK. Artifacts include
    `runmon-android-debug-apk` (SHA-256 `d9dc0a3...`) and
    `runmon-native-storage-contract-apk` (SHA-256 `ecdf333...`).

### Native limitations

- There is no physical Android phone in this task.
- An emulator was installed and booted locally but QEMU failed in this environment
  with `mprotect failed: Permission denied`; no native contract was executed.
  Do not record a native contract pass from build success.
- Forced termination/reopen, same-signature APK upgrade, transaction rollback on
  a device, concurrent duplicate behavior through the Capacitor bridge, and
  10,000/100,000-point bridge performance remain pending.
- The plugin's `8.1.1` release targets Capacitor 8; the upstream maintainers state
  it works with Capacitor 9, and the debug build succeeds, but a minified release
  build and long-running device behavior are unverified.
- Node 24 `node:sqlite` uses the same SQL/schema code but is not Android evidence.
- The plugin failure-shape and initialization-race guarantees are unit/mock
  guarantees. They are not a physical-device contract result and do not close the
  force-stop, upgrade, or bridge-performance gates.

## Mock versus actual browser

The fake-IndexedDB suite is fast and deterministic but runs on an in-memory
implementation of the IndexedDB API inside Node. It is not browser evidence and
does not prove disk persistence, quota behavior, or browser eviction. The Chrome
run executes the same contract on real IndexedDB in a real browser, and the
second Chrome launch verifies persistence after the browser process and page were
closed. Neither run proves Android WebView or SQLite durability.

## Limitations and pending evidence

- **Native durability is pending.** Task 4B implements the plugin, schema,
  transactions, platform selection, and a debug contract harness, and the debug
  APK builds locally. No device/emulator run, forced-termination/reopen, APK
  upgrade, or bridge benchmark was completed; build success is not native
  acceptance.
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
  remain in Task 6. The platform factory and native adapter are tested but not yet
  called by the product App.
- The SQLite adapter stores base64 raw bytes and JSON points; storage overhead and
  very large track behavior are unmeasured on Android.

## Files

- `packages/core/src/activity.ts`, `repository.ts`, `index.ts` — types and port.
- `packages/storage/src/repository.contract.ts` — shared contract and fixtures.
- `packages/storage/src/dexie-repository.ts` — Dexie adapter and internal test factory.
- `packages/storage/src/dexie-harness.ts` — separate test harness export.
- `packages/storage/src/migrations.ts` — schema versions, stores, chunking, upgrade.
- `packages/storage/src/dexie-repository.test.ts` — fake-IndexedDB tests.
- `packages/storage/src/sqlite-repository.ts` — SQLite schema, transactions, migration, chunk transport.
- `packages/storage/src/sqlite-harness.ts` — SQLite contract harness core.
- `packages/storage/src/capacitor-sqlite.ts` — Capacitor plugin driver, connection pool, production factory.
- `packages/storage/src/capacitor-sqlite-harness.ts` — debug-only native harness.
- `packages/storage/src/native.ts` — production native subpath.
- `packages/storage/src/sqlite-repository.test.ts`, `capacitor-sqlite.test.ts` — SQLite/plugin tests.
- `packages/storage/browser/` — isolated actual-browser runner.
- `apps/client/src/platform/repository.ts` — Web/Android platform factory.
- `apps/client/src/features/poc/` — isolated native contract runner.
- `apps/client/scripts/check-storage-harness.mjs` — production bundle guard.
- `apps/client/scripts/build-native-contract-apk.mjs` — debug contract APK packaging.
- `packages/storage/package.json`, `tsconfig.json`, `vitest.config.ts` — package config.
- `docs/adr/ADR-009-local-persistence.md`, `docs/execution/task-4a-report.md`,
  `docs/execution/task-4b-report.md` — this evidence set.
