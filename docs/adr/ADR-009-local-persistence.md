# ADR-009: Local activity persistence

- Status: **Web adapter accepted; native adapter engineering implemented, device durability pending**
- Date: 2026-12-08
- Decision owners: controller (review/acceptance), DeepSeek Harness worker (implementation evidence)
- Related: [V1 replay design](../superpowers/specs/2026-12-07-v1-replay-design.md),
  [technical decision](../TECH_DECISION.md), [Web storage PoC record](../poc/storage.md),
  [Task 4A brief](../tasks/task-04a-web-storage.md),
  [Task 4B brief](../tasks/task-04b-native-storage.md),
  [Task 4B report](../execution/task-4b-report.md)

## Context

RunMon must keep imported activities, original file bytes, and replayable track
data across restarts and normal upgrades. V1 uses one imported GPX file per
activity, and identity is the SHA-256 of the original bytes
(`id = sha256`). The activity library lists metadata only; opening an activity
loads its raw bytes and normalized points. Writes must be atomic: a failed import
must not leave a partial activity, and a duplicate must not overwrite the
original.

The V1 design splits the repository port from platform adapters: IndexedDB/Dexie
on the Web and an evaluated SQLite plugin on Android. Task 4A delivered and
accepted the Web half. Task 4B now implements the native adapter, platform
factory, and a debug-only native contract harness. No Android phone is available,
so this ADR records the accepted Web decision and keeps the native durability
decision open. It is **not** an accepted native-persistence decision and must not
be cited as evidence that Android durability works.

## Decision (accepted, Web)

Use a database-independent `ActivityRepository` port in `@runmon/core` and a
Dexie `4.4.7`/IndexedDB adapter in `@runmon/storage`, behind
`createDexieRepository({ databaseName })`.

- `Activity` extends the accepted `ParsedTrack` contract without changing its
  fields. It adds `id`, `sha256`, `fileName`, `rawBytes`, and `importedAtMs`.
  `ActivitySummary` is the `Pick` of `id`, `name`, `fileName`, `startedAtMs`, and
  `importedAtMs`.
- IndexedDB schema version 2 stores metadata in `activities`, original bytes in
  `rawFiles`, source segment boundaries in `trackSegments`, and normalized points
  in `trackChunks`. `activities` has a database-enforced unique `sha256` index and
  a compound `[importOrder+id]` index for deterministic listing.
- One Dexie read-write transaction writes raw bytes, segment/chunk rows, and the
  metadata row. `ConstraintError` from a duplicate race maps to `duplicate`; the
  aborted transaction leaves no partial rows. `delete` removes all four owned
  stores transactionally.
- Points are normalized into chunks of 1,000 per source segment. This is an
  initial, measured-later value; it is not claimed to be optimal.
- `list` reads only `activities`, orders by descending `importedAtMs` then
  ascending `id`, and applies `limit`/`offset`. `get` is the only operation that
  reads raw bytes and tracked points.
- Raw bytes stay in IndexedDB. No external raw-file directory, Web SQL, or
  SQLite/WASM layer is introduced for the Web adapter.
- Version 1 is a pre-release fixture schema with inline segment points; the version
  2 upgrade rewrites it into chunks while preserving metadata, raw bytes, and
  source segment boundaries. Future schema changes must add versions and keep the
  shared contract green.
- `runRepositoryContract` is the cross-adapter acceptance suite. Failure
  injection and read instrumentation live in the separately exported
  `@runmon/storage/test-harness`; the normal production entry does not expose
  them.
- Native persistence uses the same core port and shared contract. Task 4B's
  plugin selection, SQLite schema, and Android build evidence are recorded in the
  native section below; device durability remains a separate open gate.

## Native adapter (Task 4B engineering, not accepted)

Task 4B selects `@capacitor-community/sqlite` `8.1.1` for Android. Upstream
evidence at selection time:

- `8.1.1` is the latest published release (2026-08-06) and the package is actively
  maintained: <https://www.npmjs.com/package/@capacitor-community/sqlite> and
  <https://github.com/capacitor-community/sqlite/releases/tag/v8.1.1>.
- The maintainers' Capacitor 9 support issue (`#716`) states that version 8 already
  works with Capacitor 9 because the plugin does not use the APIs Capacitor 9
  removed; Capacitor may only print a plugin-major warning:
  <https://github.com/capacitor-community/sqlite/issues/716>.
- Capacitor 9 support is merged on the plugin's master branch (PR `#722`), but the
  `9.0.0` release PR (`#718`) is still open. Task 4B therefore pins the published
  `8.1.1` rather than an unreleased `9.0.0`:
  <https://github.com/capacitor-community/sqlite/pull/722> and
  <https://github.com/capacitor-community/sqlite/pull/718>.

The adapter is split so the production Web entry never imports the plugin:

- `createPlatformRepository` selects Dexie for Web and the Capacitor SQLite
  factory for Android. An Android build without `VITE_STORAGE_TARGET=native`, a
  native bundle running on Web, and unsupported platforms all throw instead of
  silently choosing another store.
- SQLite schema version 2 mirrors the accepted logical model: `activities`,
  `raw_files`, `track_segments`, and 1,000-point `track_chunks`. The `sha256`
  column is `UNIQUE` in SQLite; listing uses `ORDER BY import_order, id`.
- Raw bytes are stored as base64 text inside `raw_files`; there is no external
  raw-file directory. Points are JSON text in bounded chunks. This avoids
  platform-specific BLOB encodings over the Capacitor bridge while keeping all
  owned data in the database.
- Each insert/delete runs in one plugin transaction with explicit
  `beginTransaction`/`commitTransaction`/`rollbackTransaction`; every statement is
  executed with the plugin's automatic transaction disabled. A process-level
  per-database queue serializes operations because the plugin exposes one
  read/write connection per database name, and the unique constraint remains the
  database-level duplicate safeguard.
- The driver treats the pinned plugin's documented error-return shapes as
  failures: a resolved message, execute/run `{changes:{changes:-1}}`, and
  malformed query `values` all throw instead of being reported as success. It
  validates begin/commit/rollback results too, so a failed commit cannot be
  reported as an inserted activity. Android `RetHandler` normally rejects with a
  message, but the JS contract permits resolved failure shapes.
- Concurrent factory calls for one database share a single in-flight
  create/open/schema promise. This prevents the plugin's documented
  "connection already exists" failure and registers the pool entry before the
  promise resolves; a failed initialization clears the pending entry for retry.
- Schema version 1 is a pre-release fixture with inline points and no
  `import_order`. The upgrade rebuilds the current tables, preserves metadata/raw
  bytes/source segment order, creates 1,000-point chunks, and records the version
  in a `runmon_meta` row. A newer unknown version is rejected rather than opened.
- `@runmon/storage/native` exposes only the production Capacitor factory;
  `@runmon/storage/native-harness` exposes the debug contract harness. The
  isolated `dist-contract` Vite entry is the only place that imports the harness.
  `apps/client/scripts/check-storage-harness.mjs` rejects harness, failure
  injection, or plugin markers in normal Web assets and rejects harness markers in
  the packaged Android assets.

This is engineering implementation, not native acceptance. The plugin remains a
Capacitor 8-era release and the debug APK is debug-signed; a minified release
build, physical-device force-stop, same-signature APK upgrade, and bridge
performance are still unobserved. The debug contract APK is not a normal product
artifact and the harness is not reachable from the Web or Android product entry.

## Consequences

Positive:

- The Web adapter has real transactional writes, database-enforced deduplication,
  deterministic summary pagination, and a tested migration path.
- Raw bytes and normalized data survive close/reopen in both fake IndexedDB and
  an actual Chrome restart; the normal production entry has no test-only failure
  injection.
- `list` avoids loading raw/point data, so a library view does not pay the track
  read cost.
- The same contract now passes against Dexie and SQLite without importing Vitest
  or a database implementation into the contract itself.
- The native adapter keeps raw bytes and normalized chunks inside SQLite, with an
  explicit transaction boundary and database-level unique hash.

Negative and risks:

- IndexedDB stores both the original bytes and normalized points, roughly doubling
  storage for large tracks; quota pressure and eviction are unhandled beyond
  surfacing write rejection.
- Browser storage can be cleared by the user or browser policy. Web persistence is
  not equivalent to the Android durability guarantee that still needs device
  evidence.
- Only Chrome `158.0.8127.108` on macOS was exercised. Safari, Firefox, Android
  WebView, quota pressure, and very large tracks remain unverified.
- The 1,000-point chunk size is a starting point; write/read performance at
  10,000/100,000 points and on Android is unmeasured.
- The version 1 migration is fixture-only; there is no shipped upgrade history to
  validate yet. The SQLite migration was exercised against Node SQLite and the
  Android debug build, but not on a device.
- The native plugin packages SQLCipher (even for unencrypted databases), so export
  classification/licence review remains part of release readiness. The debug APK
  is debug-signed and release minification was not tested.
- A database-name change or user data clearing deletes the library. There is no
  backup/restore feature in V1.

## Alternatives considered

| Alternative                                | Why not selected now                                                                                                                           |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Keep activities only in memory             | Fails restart/upgrade persistence and cannot provide durable local-first storage.                                                              |
| `localStorage`/`sessionStorage`            | Small synchronous string storage; unsuitable for binary raw bytes and large tracks, and has no transactional multi-store atomicity.            |
| Web SQL                                    | Deprecated/removed direction; not a viable forward-looking Web adapter.                                                                        |
| SQLite compiled to WASM for the Web        | Explicitly excluded by the task brief; adds a WASM layer and a different persistence/worker model before it is needed.                         |
| External raw-file store (OPFS/files)       | Would require a separate crash-recovery protocol; the V1 design keeps raw bytes in the database unless a PoC proves otherwise.                 |
| One table with inline raw bytes and points | Simpler, but metadata list queries and point loading cannot be separated; the migration fixture v1 demonstrates that layout and why v2 chunks. |
| Adopt SQLite for Web and native now        | Native plugin evaluation and device durability are not evidenced; Web IndexedDB is being validated first.                                      |

## Evidence

- Unit: `pnpm --filter @runmon/storage test` — 28 tests pass (8 Dexie/fake
  IndexedDB, 9 SQLite adapter against Node 24 `node:sqlite`, 9 Capacitor driver
  failure-shape/rollback tests, 2 concurrent-initialization tests); the shared
  contract reports 7/7 scenarios against both adapters with zero failures.
- Actual browser: `pnpm --filter @runmon/storage test:browser` — Chrome
  `158.0.8127.108`, shared contract 7/7, byte/segment persistence after a browser
  restart, schema version 2, no page errors.
- Full workspace: `pnpm check` passes (format, lint, typecheck, 251 tests,
  production Web build, storage guard).
- Failure injection, list-read instrumentation, chunk-size assertions, unique
  index, delete/rollback store counts, and legacy migration boundaries are covered
  by the package tests, including the SQLite adapter against Node 24's built-in
  SQLite. The plugin failure-shape and concurrent-initialization tests are
  unit/mock guarantees against the documented/observable plugin contract, not
  Android execution. Node SQLite is not Android evidence.
- Local Android debug build on 2026-12-08: Gradle `9.8.2`, JDK `21.0.13.1`,
  compileSdk `37`, plugin `8.1.1`; debug APK built with `libsqlcipher.so` packaged
  and the plugin registered in `assets/capacitor.plugins.json`. The packaged
  assets pass the storage guard.
- Remote CI run
  [48026487627](https://github.com/stupidniao/run-mon/actions/runs/48026487627)
  passed Web checks and the Android debug build, uploaded the normal debug APK
  (`d9dc0a3...`) and the debug contract APK (`ecdf333...`), and the packaged-asset
  guard was clean.
- No Android phone or working emulator was available. The emulator attempt failed
  in this environment with QEMU `mprotect ... Permission denied`; no native
  contract result, forced-termination, same-signature upgrade, or bridge benchmark
  exists yet. Those are review limitations, not passes.

## Promotion criteria

The Web repository port and Dexie adapter were accepted after controller review
and merge of PR #8 (`a309b17`). Task 4B now provides engineering evidence for the
first native criterion (an evaluated, maintained plugin with a schema, adapter,
tests, and a successful Android package build). The native durability decision
remains open until device work provides:

1. an evaluated, maintained SQLite plugin with compatible WebView packaging;
2. the shared contract passing against real SQLite on a physical Android device;
3. forced termination/reopen and normal same-signature APK upgrade preserving
   metadata, raw bytes, and segments;
4. transaction rollback and concurrent duplicate behavior observed on the device;
5. a 10,000/100,000-point bridge/storage benchmark, or a recorded limit revision;
6. controller acceptance of the native schema and adapter.

Until then, native durability stays pending and this ADR must not be described as
accepted for Android.
