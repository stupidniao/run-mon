# ADR-009: Local activity persistence

- Status: **Proposed / Web adapter awaiting controller review; native adapter and device durability pending**
- Date: 2026-12-08
- Decision owners: controller (review/acceptance), DeepSeek Harness worker (implementation evidence)
- Related: [V1 replay design](../superpowers/specs/2026-12-07-v1-replay-design.md),
  [technical decision](../TECH_DECISION.md), [Web storage PoC record](../poc/storage.md),
  [Task 4A brief](../tasks/task-04a-web-storage.md)

## Context

RunMon must keep imported activities, original file bytes, and replayable track
data across restarts and normal upgrades. V1 uses one imported GPX file per
activity, and identity is the SHA-256 of the original bytes
(`id = sha256`). The activity library lists metadata only; opening an activity
loads its raw bytes and normalized points. Writes must be atomic: a failed import
must not leave a partial activity, and a duplicate must not overwrite the
original.

The V1 design splits the repository port from platform adapters: IndexedDB/Dexie
on the Web and an evaluated SQLite plugin on Android. Task 4A covers the Web half.
No Android device is available yet, so this ADR records a candidate Web decision
and keeps the native decision open. It is **not** an accepted native-persistence
decision and must not be cited as evidence that Android durability works.

## Decision (candidate, Web)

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
- Native persistence (SQLite plugin selection, bridge cost, forced termination,
  and APK-upgrade behavior) remains a separate Task 4B decision. The same core
  port and shared contract are the intended reuse surface, not an assumption that
  Web behavior transfers to Android.

## Consequences

Positive:

- The Web adapter has real transactional writes, database-enforced deduplication,
  deterministic summary pagination, and a tested migration path.
- Raw bytes and normalized data survive close/reopen in both fake IndexedDB and
  an actual Chrome restart; the normal production entry has no test-only failure
  injection.
- `list` avoids loading raw/point data, so a library view does not pay the track
  read cost.
- The contract and harness are reusable by the future SQLite adapter without
  importing Vitest or Dexie.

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
  validate yet.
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

- Unit: `pnpm --filter @runmon/storage test` — 8 tests pass under fake IndexedDB;
  the shared contract reports 7/7 scenarios with zero failures.
- Actual browser: `pnpm --filter @runmon/storage test:browser` — Chrome
  `158.0.8127.108`, shared contract 7/7, byte/segment persistence after a browser
  restart, schema version 2, no page errors.
- Full workspace: `pnpm check` passes (format, lint, typecheck, 151 tests,
  production Web build).
- Failure injection, list-read instrumentation, chunk-size assertions, unique
  index, delete/rollback store counts, and legacy migration boundaries are covered
  by the package tests.
- No Android device, SQLite plugin, forced-termination, or APK-upgrade evidence
  exists yet.

## Promotion criteria

The Web adapter may be marked accepted after controller review of the repository
port/schema and merge of PR #8. The ADR remains **Proposed** for native persistence
until Task 4B and device work provide:

1. an evaluated, maintained SQLite plugin with compatible WebView packaging;
2. the shared contract passing against real SQLite on a physical Android device;
3. forced termination/reopen and normal same-signature APK upgrade preserving
   metadata, raw bytes, and segments;
4. transaction rollback and concurrent duplicate behavior observed on the device;
5. a 10,000/100,000-point bridge/storage benchmark, or a recorded limit revision;
6. controller acceptance of the native schema and adapter.

Until then, native durability stays pending and this ADR must not be described as
accepted for Android.
