import { Capacitor } from '@capacitor/core';
import type { ActivityRepository } from '@runmon/core';

import {
  createCapacitorSqliteRepositoryInternal,
  deleteCapacitorSqliteDatabase,
  openCapacitorSqliteConnection,
} from './capacitor-sqlite';
import { createLegacyFixture, type RepositoryHarness } from './repository.contract';
import { createSqliteHarness, type SqliteHarnessBackend } from './sqlite-harness';
import { seedLegacySqliteDatabase } from './sqlite-repository';

/**
 * Marker carried only by the isolated debug contract bundle. The production
 * bundle guard fails if this string appears in a normal Web or Android build.
 */
export const NATIVE_STORAGE_HARNESS_MARKER = 'RUNMON_NATIVE_STORAGE_HARNESS_V1';

export type CapacitorSqliteHarnessOptions = {
  databaseName?: string;
  /** Injectable for tests; defaults to the live Capacitor platform. */
  platform?: string;
};

/**
 * Debug-only harness that runs the shared repository contract against the real
 * Capacitor SQLite plugin. It is exported through `@runmon/storage/native-harness`
 * and must never be imported by a production entry.
 */
export function createCapacitorSqliteHarness(
  options: CapacitorSqliteHarnessOptions = {},
): RepositoryHarness {
  const databaseName = options.databaseName ?? 'runmon-native-contract';
  const backend: SqliteHarnessBackend = {
    async open(beforeCommit?: () => void): Promise<ActivityRepository> {
      const platform = options.platform ?? Capacitor.getPlatform();
      if (platform !== 'android') {
        throw new Error(
          `The native SQLite contract harness requires Android; running on "${platform}" would not be native evidence`,
        );
      }
      return createCapacitorSqliteRepositoryInternal({
        databaseName,
        ...(beforeCommit ? { beforeCommit } : {}),
      });
    },
    async clear(): Promise<void> {
      await deleteCapacitorSqliteDatabase(databaseName);
    },
    async seedLegacy(): Promise<void> {
      const connection = await openCapacitorSqliteConnection(databaseName);
      try {
        await seedLegacySqliteDatabase(connection.driver, await createLegacyFixture());
      } finally {
        await connection.close();
      }
    },
  };
  return createSqliteHarness(backend);
}
