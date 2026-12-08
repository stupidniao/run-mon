import {
  CapacitorSQLite,
  SQLiteConnection,
  type SQLiteDBConnection,
} from '@capacitor-community/sqlite';
import type { ActivityRepository } from '@runmon/core';

import {
  createSqliteActivityRepository,
  ensureSqliteSchema,
  type SqlValue,
  type SqliteDriver,
  CURRENT_SQLITE_SCHEMA_VERSION,
} from './sqlite-repository';

const sqlite = new SQLiteConnection(CapacitorSQLite);

export class CapacitorSqliteDriver implements SqliteDriver {
  readonly #connection: SQLiteDBConnection;

  constructor(connection: SQLiteDBConnection) {
    this.#connection = connection;
  }

  async exec(statement: string): Promise<void> {
    await this.#connection.execute(statement, false);
  }

  async run(statement: string, values: readonly SqlValue[] = []): Promise<{ changes: number }> {
    const result = await this.#connection.run(statement, [...values], false);
    return { changes: Number(result.changes?.changes ?? 0) };
  }

  async query<T>(statement: string, values: readonly SqlValue[] = []): Promise<readonly T[]> {
    const result = await this.#connection.query(statement, [...values]);
    return (result.values ?? []) as T[];
  }

  async begin(): Promise<void> {
    await this.#connection.beginTransaction();
  }

  async commit(): Promise<void> {
    await this.#connection.commitTransaction();
  }

  async rollback(): Promise<void> {
    await this.#connection.rollbackTransaction();
  }

  async close(): Promise<void> {
    await this.#connection.close();
  }
}

type PoolEntry = {
  driver: CapacitorSqliteDriver;
  refs: number;
};

const pools = new Map<string, PoolEntry>();

async function createConnection(databaseName: string): Promise<SQLiteDBConnection> {
  const connection = await sqlite.createConnection(
    databaseName,
    false,
    'no-encryption',
    CURRENT_SQLITE_SCHEMA_VERSION,
    false,
  );
  try {
    await connection.open();
    return connection;
  } catch (error) {
    try {
      await connection.close();
    } catch {
      // Preserve the open failure.
    }
    try {
      await sqlite.closeConnection(databaseName, false);
    } catch {
      // Preserve the open failure.
    }
    throw error;
  }
}

async function acquireDriver(databaseName: string): Promise<SqliteDriver> {
  let entry = pools.get(databaseName);
  if (!entry) {
    const connection = await createConnection(databaseName);
    const driver = new CapacitorSqliteDriver(connection);
    try {
      await ensureSqliteSchema(driver);
    } catch (error) {
      try {
        await driver.close();
      } catch {
        // Preserve the schema failure.
      }
      try {
        await sqlite.closeConnection(databaseName, false);
      } catch {
        // Preserve the schema failure.
      }
      throw error;
    }
    entry = { driver, refs: 0 };
    pools.set(databaseName, entry);
  }

  const pooled = entry;
  pooled.refs += 1;
  let closed = false;
  return {
    exec: (statement) => pooled.driver.exec(statement),
    run: (statement, values) => pooled.driver.run(statement, values),
    query: <T>(statement: string, values?: readonly SqlValue[]) =>
      pooled.driver.query<T>(statement, values),
    begin: () => pooled.driver.begin(),
    commit: () => pooled.driver.commit(),
    rollback: () => pooled.driver.rollback(),
    async close() {
      if (closed) return;
      closed = true;
      pooled.refs -= 1;
      if (pooled.refs > 0) return;
      pools.delete(databaseName);
      await pooled.driver.close();
      await sqlite.closeConnection(databaseName, false);
    },
  };
}

export type CapacitorSqliteRepositoryOptions = {
  databaseName: string;
};

/**
 * Production Android factory. It selects the maintained community SQLite
 * plugin and never falls back to an in-memory or Web store.
 */
export async function createCapacitorSqliteRepository(
  options: CapacitorSqliteRepositoryOptions,
): Promise<ActivityRepository> {
  return createCapacitorSqliteRepositoryInternal(options);
}

/**
 * Internal factory used by the debug-only native contract harness to arm a
 * pre-commit failure. It is not re-exported from the production native entry.
 */
export async function createCapacitorSqliteRepositoryInternal(
  options: CapacitorSqliteRepositoryOptions & { beforeCommit?: () => void },
): Promise<ActivityRepository> {
  if (options.databaseName.trim() === '') {
    throw new TypeError('databaseName must not be empty');
  }
  const driver = await acquireDriver(options.databaseName);
  try {
    return createSqliteActivityRepository({
      databaseName: options.databaseName,
      driver,
      ...(options.beforeCommit ? { beforeCommit: options.beforeCommit } : {}),
    });
  } catch (error) {
    await driver.close();
    throw error;
  }
}

/**
 * Opens a raw plugin connection for the legacy fixture seeder. The caller must
 * close it; it is never used by the production factory.
 */
export async function openCapacitorSqliteConnection(databaseName: string): Promise<{
  driver: SqliteDriver;
  close(): Promise<void>;
}> {
  const connection = await createConnection(databaseName);
  let closed = false;
  return {
    driver: new CapacitorSqliteDriver(connection),
    async close() {
      if (closed) return;
      closed = true;
      try {
        await connection.close();
      } finally {
        await sqlite.closeConnection(databaseName, false);
      }
    },
  };
}

/**
 * Deletes a harness-owned SQLite database, creating a temporary plugin
 * connection when the native plugin requires one. All repositories must be
 * closed first.
 */
export async function deleteCapacitorSqliteDatabase(databaseName: string): Promise<void> {
  const pooled = pools.get(databaseName);
  if (pooled) {
    pools.delete(databaseName);
    pooled.refs = 0;
    await pooled.driver.close();
    await sqlite.closeConnection(databaseName, false);
  }

  let connection: SQLiteDBConnection;
  try {
    connection = await sqlite.retrieveConnection(databaseName, false);
  } catch {
    connection = await sqlite.createConnection(
      databaseName,
      false,
      'no-encryption',
      CURRENT_SQLITE_SCHEMA_VERSION,
      false,
    );
  }

  try {
    await connection.delete();
  } finally {
    try {
      await connection.close();
    } catch {
      // The plugin may already have closed the database while deleting it.
    }
    await sqlite.closeConnection(databaseName, false);
  }
}
