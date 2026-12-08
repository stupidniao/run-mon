import Dexie from 'dexie';
import type { ActivityRepository } from '@runmon/core';
import {
  createDexieRepositoryInternal,
  RunmonDexie,
  type DexieRepositoryHooks,
} from './dexie-repository';
import {
  LEGACY_SCHEMA_VERSION,
  LEGACY_STORES,
  segmentId,
  type LegacyActivityRow,
  type LegacyTrackSegmentRow,
  type RawFileRow,
} from './migrations';
import { createLegacyFixture, type RepositoryHarness } from './repository.contract';

export type DexieHarnessOptions = {
  databaseName: string;
  /**
   * Test-only hook invoked whenever the harness opens a database. It exists so
   * tests can install Dexie read hooks without exposing instrumentation through
   * the production repository entry point.
   */
  instrument?: (database: RunmonDexie) => void;
};

export type DexieHarness = RepositoryHarness & {
  /** The most recently opened database, for store-level assertions in tests. */
  getDatabase(): RunmonDexie | null;
};

export function createDexieHarness(options: DexieHarnessOptions): DexieHarness {
  const repositories = new Set<ActivityRepository>();
  let failNextWriteArmed = false;
  let database: RunmonDexie | null = null;

  const closeAll = async (): Promise<void> => {
    const open = [...repositories];
    repositories.clear();
    for (const repository of open) {
      await repository.close();
    }
    database = null;
  };

  const hooks: DexieRepositoryHooks = {
    beforeCommit: () => {
      if (failNextWriteArmed) {
        failNextWriteArmed = false;
        throw new Error('Injected storage write failure');
      }
    },
    onOpen: (opened) => {
      database = opened;
      options.instrument?.(opened);
    },
  };

  return {
    async open() {
      const repository = await createDexieRepositoryInternal({
        databaseName: options.databaseName,
        ...hooks,
      });
      repositories.add(repository);
      return repository;
    },

    async reset() {
      await closeAll();
      await Dexie.delete(options.databaseName);
      failNextWriteArmed = false;
    },

    failNextWrite() {
      failNextWriteArmed = true;
    },

    async seedLegacyDatabase() {
      await closeAll();
      await Dexie.delete(options.databaseName);
      const legacy = new Dexie(options.databaseName);
      legacy.version(LEGACY_SCHEMA_VERSION).stores(LEGACY_STORES);
      await legacy.open();
      try {
        const fixture = await createLegacyFixture();
        const pointCount = fixture.segments.reduce((total, segment) => total + segment.length, 0);
        const activity: LegacyActivityRow = {
          id: fixture.id,
          sha256: fixture.sha256,
          fileName: fixture.fileName,
          name: fixture.name,
          importedAtMs: fixture.importedAtMs,
          timingMode: fixture.timingMode,
          startedAtMs: fixture.startedAtMs,
          durationMs: fixture.durationMs,
          parserVersion: fixture.parserVersion,
          pointCount,
          segmentCount: fixture.segments.length,
        };
        const raw: RawFileRow = {
          id: fixture.id,
          bytes: new Uint8Array(fixture.rawBytes),
        };

        await legacy.transaction(
          'rw',
          [
            legacy.table<LegacyActivityRow, string>('activities'),
            legacy.table<RawFileRow, string>('rawFiles'),
            legacy.table<LegacyTrackSegmentRow, string>('trackSegments'),
          ],
          async () => {
            await legacy.table<LegacyActivityRow, string>('activities').add(activity);
            await legacy.table<RawFileRow, string>('rawFiles').add(raw);
            for (let segmentIndex = 0; segmentIndex < fixture.segments.length; segmentIndex += 1) {
              const points = fixture.segments[segmentIndex] ?? [];
              await legacy.table<LegacyTrackSegmentRow, string>('trackSegments').add({
                id: segmentId(fixture.id, segmentIndex),
                activityId: fixture.id,
                segmentIndex,
                pointCount: points.length,
                points,
              });
            }
          },
        );
      } finally {
        legacy.close();
      }
    },

    getDatabase() {
      return database;
    },
  };
}
