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

type PluginMessageResult = {
  message?: unknown;
};

function pluginMessage(result: unknown): string | null {
  if (result instanceof Error) {
    return result.message.trim() === '' ? null : result.message;
  }
  if (result === null || typeof result !== 'object' || !('message' in result)) {
    return null;
  }
  const message = (result as PluginMessageResult).message;
  if (typeof message === 'string') {
    return message.trim() === '' ? null : message;
  }
  if (message === undefined || message === null) return null;
  return String(message);
}

function mutationChanges(result: unknown): number | null {
  if (result === null || typeof result !== 'object') return null;
  const changes = (result as { changes?: unknown }).changes;
  if (typeof changes === 'number') return changes;
  if (changes !== null && typeof changes === 'object') {
    const nested = (changes as { changes?: unknown }).changes;
    if (typeof nested === 'number') return nested;
  }
  return null;
}

function mutationFailure(operation: string, result: unknown): never {
  const message = pluginMessage(result);
  if (message) throw new Error(message);
  const changes = mutationChanges(result);
  if (changes !== null) {
    throw new Error(
      `SQLite ${operation} failed: plugin reported changes=${changes} without an error message`,
    );
  }
  throw new Error(`SQLite ${operation} failed: plugin returned an invalid result`);
}

/**
 * v8.1.1 documents failure responses as a message plus
 * `{changes:{changes:-1}}` for execute/run and empty `values` for query. The
 * Android bridge normally rejects, but the JS contract allows resolved failure
 * shapes, so the driver treats both as failures.
 */
function mutationChangesOrThrow(operation: string, result: unknown): number {
  const message = pluginMessage(result);
  if (message) throw new Error(message);
  const changes = mutationChanges(result);
  if (changes === null || !Number.isSafeInteger(changes) || changes < 0) {
    mutationFailure(operation, result);
  }
  return changes;
}

function transactionSucceeded(operation: string, result: unknown): void {
  const message = pluginMessage(result);
  if (message) throw new Error(message);
  if (result === null || typeof result !== 'object') {
    throw new Error(`SQLite ${operation} failed: plugin returned an invalid result`);
  }
  const changes = mutationChanges(result);
  if (changes !== null && changes < 0) {
    throw new Error(
      `SQLite ${operation} failed: plugin reported changes=${changes} without an error message`,
    );
  }
}

function queryValuesOrThrow(result: unknown): readonly unknown[] {
  const message = pluginMessage(result);
  if (message) throw new Error(message);
  if (result === null || typeof result !== 'object') {
    throw new Error('SQLite query failed: plugin returned an invalid result');
  }
  const values = (result as { values?: unknown }).values;
  if (!Array.isArray(values)) {
    throw new Error('SQLite query failed: plugin returned no values array');
  }
  return values;
}

async function invokePlugin<T>(operation: string, call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof Error) throw error;
    throw new Error(
      typeof error === 'string' ? error : `SQLite ${operation} failed: ${String(error)}`,
      { cause: error },
    );
  }
}

export class CapacitorSqliteDriver implements SqliteDriver {
  readonly #connection: SQLiteDBConnection;

  constructor(connection: SQLiteDBConnection) {
    this.#connection = connection;
  }

  async exec(statement: string): Promise<void> {
    const result = await invokePlugin('execute', () => this.#connection.execute(statement, false));
    mutationChangesOrThrow('execute', result);
  }

  async run(statement: string, values: readonly SqlValue[] = []): Promise<{ changes: number }> {
    const result = await invokePlugin('run', () =>
      this.#connection.run(statement, [...values], false),
    );
    return { changes: mutationChangesOrThrow('run', result) };
  }

  async query<T>(statement: string, values: readonly SqlValue[] = []): Promise<readonly T[]> {
    const result = await invokePlugin('query', () =>
      this.#connection.query(statement, [...values]),
    );
    return queryValuesOrThrow(result) as readonly T[];
  }

  async begin(): Promise<void> {
    const result = await invokePlugin('beginTransaction', () =>
      this.#connection.beginTransaction(),
    );
    transactionSucceeded('beginTransaction', result);
  }

  async commit(): Promise<void> {
    const result = await invokePlugin('commitTransaction', () =>
      this.#connection.commitTransaction(),
    );
    transactionSucceeded('commitTransaction', result);
  }

  async rollback(): Promise<void> {
    const result = await invokePlugin('rollbackTransaction', () =>
      this.#connection.rollbackTransaction(),
    );
    transactionSucceeded('rollbackTransaction', result);
  }

  async close(): Promise<void> {
    await invokePlugin('close', () => this.#connection.close());
  }
}

type PoolEntry = {
  driver: CapacitorSqliteDriver;
  refs: number;
};

const pools = new Map<string, PoolEntry>();
const pendingPools = new Map<string, Promise<PoolEntry>>();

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

async function initializePoolEntry(databaseName: string): Promise<PoolEntry> {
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

  const entry = { driver, refs: 0 };
  pools.set(databaseName, entry);
  return entry;
}

async function acquireDriver(databaseName: string): Promise<SqliteDriver> {
  let entry = pools.get(databaseName);
  if (!entry) {
    let pending = pendingPools.get(databaseName);
    if (!pending) {
      const created = initializePoolEntry(databaseName);
      pendingPools.set(databaseName, created);
      const clearPending = (): void => {
        if (pendingPools.get(databaseName) === created) {
          pendingPools.delete(databaseName);
        }
      };
      // Attach both handlers so a failed initialization never becomes an
      // unhandled rejection and the entry can be retried later.
      created.then(clearPending, clearPending);
      pending = created;
    }
    entry = await pending;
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
      try {
        await pooled.driver.close();
      } finally {
        await sqlite.closeConnection(databaseName, false);
      }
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
  const pending = pendingPools.get(databaseName);
  if (pending) {
    try {
      await pending;
    } catch {
      // A failed initialization has no pooled connection to close.
    }
  }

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
