# Task 4B report — SQLite adapter and native contract harness

- Status: engineering implemented plus controller-requested native-driver fix;
  PR [#11](https://github.com/stupidniao/run-mon/pull/11) re-review pending. The
  earlier implementation/refreshed-head CI runs passed; the follow-up head's CI is
  reported through Orca after this report commit. Native durability (physical
  device) remains pending and is not claimed by this report.
- Worker branch: `stupidniao/runmon-task-4b-native-storage`
- Dispatch baseline: `04360bd1946a401228223bc8125154700ab81b7f` (`docs: record Task 4A acceptance and prepare Task 4B`)
- Report date: 2026-12-08
- Toolchain: Node `24.23.0`, pnpm `11.9.0`, Temurin JDK `21.0.13.1`, Android SDK
  platform `37.0`, build-tools `37.0.0`, Gradle `9.8.2`
- PR: [#11](https://github.com/stupidniao/run-mon/pull/11) targeting `main`.
- Implementation CI run:
  [48026487627](https://github.com/stupidniao/run-mon/actions/runs/48026487627)
  (success at implementation head `70833182454c95798f9eb253a63497f28d759aa3`).
- Refreshed-head CI run:
  [48027234732](https://github.com/stupidniao/run-mon/actions/runs/48027234732)
  (success after merging `origin/main`).
- Follow-up-fix CI: run at the new head after this report commit; the exact run,
  APK hashes, and final head are reported through Orca for re-review.

## Delivered scope

- `packages/storage/src/sqlite-repository.ts`: SQLite schema versioning, the
  version 1 inline-points fixture layout, the version 2 chunked layout, migration,
  transactional insert/delete, base64 raw-byte storage, JSON 1,000-point chunks,
  deterministic summary listing, close/reopen, and per-database operation
  serialization.
- `packages/storage/src/sqlite-harness.ts`: database-neutral SQLite contract
  harness core.
- `packages/storage/src/capacitor-sqlite.ts`: `@capacitor-community/sqlite`
  driver with strict failure-response handling, deduplicated in-flight connection
  initialization, pooled connection lifetime, production
  `createCapacitorSqliteRepository`, and the internal pre-commit hook used only by
  the debug harness.
- `packages/storage/src/capacitor-sqlite-harness.ts`: debug-only native harness
  with `NATIVE_STORAGE_HARNESS_MARKER`, Android-only platform assertion, reset,
  and legacy-fixture seeding.
- `packages/storage/src/native.ts` plus package export `./native` and
  `./native-harness`. The normal `@runmon/storage` entry still exposes only the
  Dexie factory, shared contract, and port types.
- `apps/client/src/platform/repository.ts`: explicit platform factory. Web uses
  Dexie; Android requires a `VITE_STORAGE_TARGET=native` build and uses the real
  SQLite factory. Native-on-Web, Android-without-native-target, and unsupported
  platforms throw rather than falling back to another durability model.
- `apps/client/src/features/poc/{StoragePoc.tsx,contract-main.tsx}` and
  `apps/client/contract.html` / `vite.contract.config.ts`: isolated debug contract
  runner. Its result is shown and logged for logcat capture.
- `apps/client/scripts/check-storage-harness.mjs`: production bundle guard with
  Web/native/contract modes and rejection tests.
- `apps/client/scripts/build-native-contract-apk.mjs`: packages the isolated
  contract bundle into `app-debug-contract.apk`, then restores the normal generated
  assets. This is a debug-only artifact.
- Capacitor Android generated wiring: plugin registration in
  `android/app/capacitor.build.gradle` and `android/capacitor.settings.gradle`.
- Focused CI additions: contract bundle build/upload, packaged-asset guard,
  contract APK build/hash/upload.
- Docs: updated [ADR-009](../adr/ADR-009-local-persistence.md) and
  [storage PoC](../poc/storage.md); this report.

No import/library/replay product UI was added. The app entry is unchanged.

## Plugin selection and upstream evidence

Selected `@capacitor-community/sqlite` `8.1.1`:

- `8.1.1` was the latest published release on 2026-08-06 and the repository is
  maintained:
  [npm](https://www.npmjs.com/package/@capacitor-community/sqlite),
  [v8.1.1 release](https://github.com/capacitor-community/sqlite/releases/tag/v8.1.1).
- The maintainers' Capacitor 9 support issue explicitly says version 8 works with
  Capacitor 9 because the plugin does not use the APIs Capacitor 9 removed:
  [#716](https://github.com/capacitor-community/sqlite/issues/716).
- Capacitor 9 support is merged on master in
  [#722](https://github.com/capacitor-community/sqlite/pull/722), but the `9.0.0`
  release PR [#718](https://github.com/capacitor-community/sqlite/pull/718) is
  still open. Pinning an unreleased major would not be reproducible, so the
  published `8.1.1` is pinned with Capacitor `9.1.1`.
- The plugin packages SQLCipher even for unencrypted databases; export/licence
  review is noted as release-readiness work. No encryption key or SQLCipher
  configuration is added here.

## SQLite schema and behavior

| Table            | Key   | Constraint/index                                   | Contents                                   |
| ---------------- | ----- | -------------------------------------------------- | ------------------------------------------ |
| `runmon_meta`    | `key` | primary key                                        | schema version                             |
| `activities`     | `id`  | `sha256 UNIQUE`, `(import_order, id)`              | metadata and counts only                   |
| `raw_files`      | `id`  | primary key                                        | original bytes as base64 text              |
| `track_segments` | `id`  | unique `(activity_id, segment_index)`              | source boundary and point count            |
| `track_chunks`   | `id`  | unique `(activity_id, segment_index, chunk_index)` | 1,000-point JSON chunks per source segment |

- Raw bytes are stored in SQLite as base64 text; points are JSON text. There is no
  external raw-file directory, Web SQL, or SQLite/WASM layer.
- Insert writes raw bytes, segment rows, chunk rows, and metadata in one plugin
  transaction. Plugin `run` calls pass `transaction=false`, so the plugin does not
  auto-commit each statement inside the outer transaction.
- A failed insert (including the harness's injected pre-commit failure) rolls back
  all four tables. The unique `sha256` constraint is the duplicate safeguard; a
  constraint failure after rollback maps to `duplicate` when the row is found.
- The plugin exposes one RW connection per database name. The adapter serializes
  all operations per database name so transactions cannot interleave on that
  shared connection; the contract's concurrent duplicate scenario remains one
  stored row.
- `list` selects only summary columns ordered by `import_order, id`; `get` reads
  raw bytes and chunks and validates stored counts.
- Version 1 is a fixture-only inline-points layout. The upgrade rebuilds the
  current tables, copies metadata/raw bytes, preserves segment order, writes
  1,000/500/2 chunks for the fixture, records version 2 in `runmon_meta`, and
  rejects newer unknown versions.

## Review follow-up: plugin failure responses and initialization race

Controller review found two blocking native-driver defects. Both are fixed and
covered by focused driver tests; this section records the exact evidence.

### Plugin v8.1.1 failure contract

The pinned v8.1.1 API docs have an explicit **Error Return values** section:
<https://github.com/capacitor-community/sqlite/blob/v8.1.1/docs/API.md#error-return-values>.
It states that every method may return a message containing the error, execute and
run failures return `{changes:{changes:-1}}`, and query failures return an empty
`values` array.

Inspection of the pinned implementation:

- Android `RetHandler.retChanges` / `retValues` call `call.reject(message)` when a
  failure message is present, so the Capacitor bridge normally produces a
  rejected JS promise.
- The JS `SQLiteDBConnection.execute` / `run` / `query` wrappers return the
  plugin result without validating `changes` or `values`; the TypeScript types
  also make those fields optional. A resolved failure-shaped result is therefore
  representable and was previously accepted as success by the driver.
- `changes` is nested in the Android/JS `capSQLiteChanges` shape
  (`{changes:{changes:-1}}`), but the driver also accepts a flat numeric
  `changes` for defensive compatibility.

The driver now:

- checks a resolved `message` before any result field and throws it as the error
  text;
- rejects `changes.changes === -1` (and any negative/non-integer change count)
  for `execute` and `run`;
- requires a numeric change count for `execute`/`run`, so a malformed result is
  not treated as success;
- throws a query failure when a message is present or when `values` is not an
  array, while preserving a successful empty array;
- applies the same message/`-1` validation to begin/commit/rollback so a failed
  commit cannot be reported as an inserted activity;
- normalizes non-`Error` promise rejections (for example a string) into an
  `Error` with the original text and `cause`.

### Concurrent factory initialization

The plugin exposes one read/write connection per database and its native
`createConnection` throws `Connection <db> already exists` for a duplicate. The
old `acquireDriver` registered the pool entry only after `createConnection`,
`open`, and schema setup had all awaited, so two concurrent factory calls for one
database could both create a connection.

`pendingPools` now stores the in-flight initialization promise per database
before the first await. Concurrent callers share it, the resolved pool entry is
registered before the promise resolves, and a failed initialization clears the
pending entry so a later call can retry. This is covered by focused mocked
connection tests, not by Android execution.

### Follow-up tests

`packages/storage/src/capacitor-sqlite.test.ts` adds failure-shape tests for:

- execute `-1`/message and a raw string rejection;
- run `-1`/message, valid zero changes, and flat numeric changes;
- query message, missing `values`, and successful empty values;
- a failed raw-file insert that must reject and roll back, with no metadata insert
  or commit;
- a failed commit that must reject and roll back instead of reporting an insert;
- failed schema creation that must roll back rather than mark schema v2.

`packages/storage/src/capacitor-sqlite-factory.test.ts` adds:

- two concurrent `createCapacitorSqliteRepository` calls sharing one
  `createConnection`/`open` and one pool entry;
- a failed pending initialization that rejects both callers, clears the pending
  entry, and permits a later retry.

Red evidence: before the fix these new tests failed with resolved driver promises
(`changes:-1`, empty query values), a duplicate `createConnection` call, and an
unhandled initialization rejection. After the fix the package reports 4 files /
28 tests passing. These are unit/mock guarantees; they do not replace a physical
Android contract run.

## Red then green

Before the adapter existed, the new SQLite suite failed at module resolution:

```text
FAIL src/sqlite-repository.test.ts
Error: Cannot find module './sqlite-harness'
Test Files 1 failed | 1 passed (2)
```

After implementing the schema, transactions, harness, and plugin boundary:

```text
pnpm --filter @runmon/storage test
 ✓ src/capacitor-sqlite-factory.test.ts (2 tests)
 ✓ src/capacitor-sqlite.test.ts (9 tests)
 ✓ src/sqlite-repository.test.ts (9 tests)
 ✓ src/dexie-repository.test.ts (8 tests)
 Test Files 4 passed (4)
      Tests 28 passed (28)
```

The shared contract reports 7/7 with zero failures against both Dexie and SQLite.
The SQLite tests use Node 24's built-in `node:sqlite` with real transactions,
constraints, and file reopen. **This is real SQLite in Node, not Android
evidence.**

## Coverage

| Brief requirement                       | Evidence                                                                                                                                       |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared contract preserved               | `runRepositoryContract` is unchanged and reports 7/7 for Dexie and SQLite.                                                                     |
| Atomic raw/meta/1,000-point chunks      | Contract round trip; chunk test asserts 1,000/1,000/500 chunks and raw bytes; rollback test asserts all four tables at zero.                   |
| Database unique hash                    | SQLite `sha256 UNIQUE`; direct duplicate insert rejects with `UNIQUE constraint failed`; migrated/fresh schema checked.                        |
| Concurrent duplicates                   | Contract opens two connections; adapter serialization yields exactly one inserted and one duplicate, one stored row.                           |
| Rollback                                | Injected pre-commit failure rejects, leaves zero rows, reopens empty, and a retry inserts normally.                                            |
| Deletion                                | Delete clears all four tables; get/list are empty after reopen.                                                                                |
| Close/reopen                            | Contract reopens the repository and compares exact bytes/segments/metadata; file-backed Node SQLite.                                           |
| Migration                               | Legacy fixture upgrades to 1,000/500/2 chunks and preserves metadata/raw bytes/segments; unknown newer version rejected.                       |
| Platform selection / no silent fallback | Client tests assert Web→Dexie, Android+native→SQLite, Android without native target rejects, native-on-Web rejects, iOS rejects.               |
| No Vitest/harness in native bundle      | Native adapter imports no test framework; guarded production builds; isolated contract bundle contains harness by design.                      |
| Production guard                        | Guard fixture tests reject every harness marker, plugin marker in Web, missing contract markers, and missing bundles.                          |
| Plugin failure result shapes            | Driver tests throw on execute/run `{changes:{changes:-1}}`, message-bearing results, malformed query values, and failed commit/schema results. |
| Connection initialization race          | Factory tests prove two concurrent calls share one `createConnection`/`open`; failed init rejects both callers and can be retried.             |
| Android build                           | Local debug APK build succeeded with the plugin and SQLCipher packaged; CI debug/contract APK jobs added.                                      |

## Android build evidence (local)

Environment:

| Component        | Version / path                                               |
| ---------------- | ------------------------------------------------------------ |
| JDK              | Temurin `21.0.13.1+2` at `/tmp/runmon-android-toolchain/...` |
| Android SDK      | platform `37.0`, build-tools `37.0.0`, platform-tools        |
| Gradle           | `9.8.2` (wrapper)                                            |
| Node / pnpm      | `24.23.0` / `11.9.0`                                         |
| Plugin           | `@capacitor-community/sqlite@8.1.1`                          |
| App ID / compile | `dev.runmon.app`, compileSdk/targetSdk `37`, minSdk `26`     |

`pnpm android:sync` reported:

```text
[info] Found 1 Capacitor plugin for android:
       @capacitor-community/sqlite@8.1.1
[native-config] Generated packaged config and AndroidManifest passed production safety checks.
```

`pnpm android:build` ended with `BUILD SUCCESSFUL` and produced
`apps/client/android/app/build/outputs/apk/debug/app-debug.apk`:

- Normal debug APK SHA-256:
  `95981d2791a6cde972c5c2f95d95baa1dd16118342c729ffd7cfa5f081820038`
- `libsqlcipher.so` is packaged for arm64-v8a/armeabi-v7a/x86/x86_64.
- `assets/capacitor.plugins.json` registers
  `com.getcapacitor.community.database.sqlite.CapacitorSQLitePlugin`.
- Packaged `assets/public` passes the storage guard with zero forbidden markers.

The debug contract APK was built separately with `android:contract:build`:

- Contract debug APK SHA-256:
  `a24efdd5eef6571f2eb7e19825cc4d5c35af500516cd4cbcac5f9d0a239713f4`
- Its `assets/public/index.html` is the contract runner page and the harness
  marker is present in its JS.
- The normal APK and contract APK have different hashes. The contract APK is a
  debug-only artifact and is not the product APK.

## CI and APK artifacts (remote)

The implementation CI run and the refreshed-head CI run both succeeded:

- Implementation [Web quality checks](https://github.com/stupidniao/run-mon/actions/runs/48026487627/job/147340340083)
  and [Android debug APK](https://github.com/stupidniao/run-mon/actions/runs/48026487627/job/147340340944):
  `pnpm check`, guard-clean Web/contract bundles, real Gradle `assembleDebug`,
  packaged-asset guard, and contract APK build.
- Refreshed head [run 48027234732](https://github.com/stupidniao/run-mon/actions/runs/48027234732):
  both jobs succeeded after merging `origin/main`.

Remote artifacts from the implementation run
[48026487627](https://github.com/stupidniao/run-mon/actions/runs/48026487627):

| Artifact                             | Size             | SHA-256 / evidence                                                                |
| ------------------------------------ | ---------------- | --------------------------------------------------------------------------------- |
| `runmon-android-debug-apk`           | 10,076,543 bytes | `d9dc0a3298466a276a2dc0e2afc4e7d8313a1fe60fb3d44f44a0d55ab52b5728` (debug APK)    |
| `runmon-native-storage-contract-apk` | 9,591,892 bytes  | `ecdf3336c88b17463a3522d6ce86abb26d459c4b803842bd0193189fcb674cbe` (contract APK) |
| `runmon-native-storage-contract`     | 118,131 bytes    | `dist-contract` bundle, guard reports harness + plugin present                    |

The refreshed-head run produced normal APK SHA-256
`22f725e75c14900ef2dbb0cadee009a4ce73aed4402fe5320e8f9fce9e7be088` and contract
APK SHA-256 `678837b367a690c869e72c7cf970e57ac46d8f41a3968469248d284b0742e0bd`;
debug APK hashes are not reproducible across runs because of build timestamps.
The CI debug APK is debug-signed and is not a release. The contract APK is also
debug-only and contains the harness; it is separate from the normal APK. Neither
artifact is a physical-device pass.

## Native contract execution

Not passed. A physical phone is unavailable. I installed an Android 37 ARM64
Google APIs system image and emulator locally, but the emulator failed in this
environment with repeated:

```text
qemu-system-aarch64-headless: qemu_mprotect__osdep: mprotect failed: Permission denied
```

No emulator/device was available to launch `app-debug-contract.apk`; therefore the
native contract, forced termination, same-signature APK upgrade, and bridge
benchmark remain **pending**, not passed. Build-only evidence does not accept the
full persistence ADR.

## Commands and results

All commands used the pinned toolchain:

```sh
export PATH=/tmp/runmon-toolchain/node-v24.23.0-darwin-arm64/bin:/tmp/runmon-toolchain/pnpm/node_modules/.bin:$PATH
pnpm install --frozen-lockfile
pnpm --filter @runmon/storage test
pnpm --filter @runmon/storage typecheck
pnpm --filter @runmon/client test
pnpm --filter @runmon/client typecheck
pnpm check
pnpm --filter @runmon/client build
pnpm --filter @runmon/client build:native
pnpm --filter @runmon/client build:contract
pnpm --filter @runmon/client android:sync
pnpm android:build
```

Results:

- `@runmon/storage`: 4 files / 28 tests passed; contract 7/7, zero failures.
- `@runmon/client`: 10 files / 98 tests passed.
- `pnpm check`: Prettier, ESLint, recursive typecheck, 251 tests, Web production
  build and storage guard pass.
- Web build guard: clean, zero marker kinds.
- Contract build guard: clean, seven marker kinds present (harness + plugin).
- Native build guard: clean, zero harness markers.
- Follow-up driver/factory tests: 28 storage tests pass, including the failure
  shapes, rollback/no false insert, and concurrent-initialization cases.
- Android debug build: successful as above.
- Native contract execution: not run (no device/emulator).

## Limitations and unresolved gates

- Physical Android device: unavailable; forced termination/reopen, install-over-
  upgrade with the same app ID/signature, and bridge performance remain pending.
- Native contract on an emulator: failed to start in this environment
  (`mprotect` permission denied); do not interpret the successful build as a
  contract pass.
- The plugin is a Capacitor 8-era release. Upstream states it works with
  Capacitor 9 and the debug build succeeds, but release/R8 minification and
  long-running device behavior are unverified.
- The debug APK is debug-signed. No release signing, release APK, or deployment is
  claimed.
- `node:sqlite` tests are real SQLite but not Android WebView/SQLCipher evidence.
- The new failure-shape and initialization-race guarantees are unit/mock
  guarantees against the plugin's documented/observable result shapes. They are
  not a physical-device contract result and do not close the native durability
  gates.
- The v8.1.1 Android bridge normally rejects failure messages; the driver also
  handles resolved failure shapes because the JS contract permits them. This is
  defensive coverage, not evidence that every native failure path was observed
  on a device.
- Android bridge/storage performance at 10,000/100,000 points is unmeasured; the
  1,000-point chunk size is not tuned.
- The app product entry does not yet call `createPlatformRepository`; Task 6 owns
  import/library wiring. The factory is wired and tested, not product-integrated.
- The CI run and artifacts above are build/run evidence only. The native contract
  has not executed on a device/emulator, so none of the device durability gates
  are recorded as passed.

## Files

- `packages/storage/src/{sqlite-repository.ts,sqlite-repository.test.ts,sqlite-harness.ts,capacitor-sqlite.ts,capacitor-sqlite.test.ts,capacitor-sqlite-harness.ts,native.ts}`.
- `packages/storage/package.json`, `tsconfig.json` — native exports/types.
- `apps/client/src/platform/{repository.ts,repository.test.ts}`.
- `apps/client/src/features/poc/{StoragePoc.tsx,StoragePoc.test.tsx,contract-main.tsx}`.
- `apps/client/{contract.html,vite.contract.config.ts,package.json}`.
- `apps/client/scripts/{check-storage-harness.mjs,check-storage-harness.test.mjs,build-native-contract-apk.mjs}`.
- `apps/client/android/{capacitor.settings.gradle,app/capacitor.build.gradle}` — generated plugin wiring.
- `.github/workflows/ci.yml` — contract bundle, packaged-asset guard, contract APK.
- `.gitignore`, `.prettierignore`, `eslint.config.js` — contract build output exclusions.
- `docs/adr/ADR-009-local-persistence.md`, `docs/poc/storage.md`, this report.
