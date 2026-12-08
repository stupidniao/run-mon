import type { ActivityRepository } from '@runmon/core';
import type { RepositoryHarness } from './repository.contract';

/**
 * Storage-neutral half of a SQLite contract harness. Platform adapters provide
 * the real connection/factory (Capacitor plugin or the Node test driver).
 */
export type SqliteHarnessBackend = {
  open(beforeCommit?: () => void): Promise<ActivityRepository>;
  clear(): Promise<void>;
  seedLegacy(): Promise<void>;
};

export function createSqliteHarness(backend: SqliteHarnessBackend): RepositoryHarness {
  const repositories = new Set<ActivityRepository>();
  let failNextWriteArmed = false;

  const closeAll = async (): Promise<void> => {
    const open = [...repositories];
    repositories.clear();
    for (const repository of open) {
      await repository.close();
    }
  };

  return {
    async open() {
      const repository = await backend.open(() => {
        if (failNextWriteArmed) {
          failNextWriteArmed = false;
          throw new Error('Injected storage write failure');
        }
      });
      repositories.add(repository);
      return repository;
    },

    async reset() {
      await closeAll();
      await backend.clear();
      failNextWriteArmed = false;
    },

    failNextWrite() {
      failNextWriteArmed = true;
    },

    async seedLegacyDatabase() {
      await closeAll();
      await backend.clear();
      await backend.seedLegacy();
      failNextWriteArmed = false;
    },
  };
}
