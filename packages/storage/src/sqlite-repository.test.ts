import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Activity, ActivityRepository } from '@runmon/core';
import { afterEach, describe, expect, it } from 'vitest';

import * as productionEntry from './index';
import { createLegacyFixture, runRepositoryContract, sha256Hex } from './repository.contract';
import { createSqliteHarness, type SqliteHarnessBackend } from './sqlite-harness';
import {
  CURRENT_SQLITE_SCHEMA_VERSION,
  createSqliteActivityRepository,
  ensureSqliteSchema,
  readSqliteSchemaVersion,
  seedLegacySqliteDatabase,
  type SqlValue,
  type SqliteDriver,
} from './sqlite-repository';

/**
 * Real SQLite through Node 24's built-in `node:sqlite`, used only by package
 * tests. It exercises the same SQL/schema/transaction code as the Capacitor
 * plugin, but it is not Android evidence.
 */
class NodeSqliteDriver implements SqliteDriver {
  readonly #database: DatabaseSync;
  #closed = false;

  constructor(file: string) {
    this.#database = new DatabaseSync(file);
    this.#database.exec('PRAGMA journal_mode = WAL');
  }

  async exec(statement: string): Promise<void> {
    this.#database.exec(statement);
  }

  async run(statement: string, values: readonly SqlValue[] = []): Promise<{ changes: number }> {
    const result = this.#database.prepare(statement).run(...values);
    return { changes: Number(result.changes) };
  }

  async query<T>(statement: string, values: readonly SqlValue[] = []): Promise<readonly T[]> {
    return this.#database.prepare(statement).all(...values) as T[];
  }

  async begin(): Promise<void> {
    this.#database.exec('BEGIN IMMEDIATE');
  }

  async commit(): Promise<void> {
    this.#database.exec('COMMIT');
  }

  async rollback(): Promise<void> {
    this.#database.exec('ROLLBACK');
  }

  async close(): Promise<void> {
    if (this.#closed) return;
    this.#closed = true;
    this.#database.close();
  }
}

class RecordingDriver implements SqliteDriver {
  readonly statements: string[] = [];
  readonly #inner: SqliteDriver;

  constructor(inner: SqliteDriver) {
    this.#inner = inner;
  }

  async exec(statement: string): Promise<void> {
    this.statements.push(statement);
    await this.#inner.exec(statement);
  }

  async run(statement: string, values: readonly SqlValue[] = []): Promise<{ changes: number }> {
    this.statements.push(statement);
    return this.#inner.run(statement, values);
  }

  async query<T>(statement: string, values: readonly SqlValue[] = []): Promise<readonly T[]> {
    this.statements.push(statement);
    return this.#inner.query<T>(statement, values);
  }

  async begin(): Promise<void> {
    this.statements.push('BEGIN');
    await this.#inner.begin();
  }

  async commit(): Promise<void> {
    this.statements.push('COMMIT');
    await this.#inner.commit();
  }

  async rollback(): Promise<void> {
    this.statements.push('ROLLBACK');
    await this.#inner.rollback();
  }

  async close(): Promise<void> {
    await this.#inner.close();
  }
}

type NodeBackend = SqliteHarnessBackend & {
  inspect(): Promise<SqliteDriver>;
};

function removeDatabaseFiles(directory: string): void {
  if (!existsSync(directory)) return;
  for (const entry of readdirSync(directory)) {
    rmSync(join(directory, entry), { force: true });
  }
}

function createNodeBackend(directory: string, databaseName: string): NodeBackend {
  const file = join(directory, `${databaseName}.db`);
  return {
    async open(beforeCommit?: () => void): Promise<ActivityRepository> {
      const driver = new NodeSqliteDriver(file);
      try {
        await ensureSqliteSchema(driver);
        return createSqliteActivityRepository({
          databaseName,
          driver,
          ...(beforeCommit ? { beforeCommit } : {}),
        });
      } catch (error) {
        await driver.close();
        throw error;
      }
    },
    async clear(): Promise<void> {
      removeDatabaseFiles(directory);
    },
    async seedLegacy(): Promise<void> {
      const driver = new NodeSqliteDriver(file);
      try {
        await seedLegacySqliteDatabase(driver, await createLegacyFixture());
      } finally {
        await driver.close();
      }
    },
    async inspect(): Promise<SqliteDriver> {
      return new NodeSqliteDriver(file);
    },
  };
}

async function buildActivity(
  bytes: number[],
  pointCount: number,
  overrides: Partial<Activity> = {},
): Promise<Activity> {
  const rawBytes = Uint8Array.from(bytes);
  const id = await sha256Hex(rawBytes);
  const points = Array.from({ length: pointCount }, (_, index) => ({
    latitude: 30 + index / 1_000_000,
    longitude: 120 + index / 1_000_000,
    timestampMs: 1_600_000_000_000 + index * 1_000,
  }));
  return {
    id,
    sha256: id,
    fileName: 'sqlite-unit-fixture.gpx',
    name: 'SQLite unit fixture',
    importedAtMs: 1_700_000_000_000,
    rawBytes,
    segments: [points],
    timingMode: 'recorded',
    startedAtMs: points[0]?.timestampMs ?? null,
    durationMs: points.length > 0 ? (points.length - 1) * 1_000 : null,
    parserVersion: 1,
    ...overrides,
  };
}

async function countRows(driver: SqliteDriver, table: string): Promise<number> {
  const rows = await driver.query<{ count: number }>(`SELECT COUNT(*) AS count FROM ${table}`);
  return Number(rows[0]?.count ?? -1);
}

async function tableCounts(
  driver: SqliteDriver,
): Promise<Record<'activities' | 'raw_files' | 'track_segments' | 'track_chunks', number>> {
  return {
    activities: await countRows(driver, 'activities'),
    raw_files: await countRows(driver, 'raw_files'),
    track_segments: await countRows(driver, 'track_segments'),
    track_chunks: await countRows(driver, 'track_chunks'),
  };
}

const directories: string[] = [];

function makeDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'runmon-sqlite-'));
  directories.push(directory);
  return directory;
}

afterEach(() => {
  while (directories.length > 0) {
    const directory = directories.pop();
    if (directory) removeDatabaseFiles(directory);
  }
});

describe('SQLite activity repository', () => {
  it('passes the shared repository contract against real SQLite', async () => {
    const directory = makeDirectory();
    const harness = createSqliteHarness(createNodeBackend(directory, 'contract'));
    const report = await runRepositoryContract(harness);
    expect(report.failures).toEqual([]);
    expect(report.passed).toBeGreaterThanOrEqual(7);
  });

  it('writes normalized 1,000-point chunks and enforces the unique hash in SQLite', async () => {
    const directory = makeDirectory();
    const backend = createNodeBackend(directory, 'chunks');
    const repository = await backend.open();
    const rawDriver = await backend.inspect();
    try {
      const activity = await buildActivity([1, 2, 3, 4, 5], 2_500);
      await repository.insert(activity);

      expect(await readSqliteSchemaVersion(rawDriver)).toBe(CURRENT_SQLITE_SCHEMA_VERSION);

      const chunks = await rawDriver.query<{ points: string }>(
        'SELECT points FROM track_chunks WHERE activity_id = ? ORDER BY segment_index, chunk_index',
        [activity.id],
      );
      expect(chunks.map((chunk) => (JSON.parse(chunk.points) as unknown[]).length)).toEqual([
        1_000, 1_000, 500,
      ]);

      const segments = await rawDriver.query<{ point_count: number }>(
        'SELECT point_count FROM track_segments WHERE activity_id = ?',
        [activity.id],
      );
      expect(segments.map((segment) => Number(segment.point_count))).toEqual([2_500]);

      const tableSql = await rawDriver.query<{ sql: string }>(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'activities'",
      );
      expect(tableSql[0]?.sql).toMatch(/sha256\s+TEXT\s+NOT NULL\s+UNIQUE/i);

      await expect(
        rawDriver.run(
          `INSERT INTO activities (
            id, sha256, file_name, name, imported_at_ms, import_order,
            timing_mode, started_at_ms, duration_ms, parser_version, point_count, segment_count
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            '0000000000000000000000000000000000000000000000000000000000000000',
            activity.sha256,
            'direct-duplicate.gpx',
            null,
            activity.importedAtMs,
            -activity.importedAtMs,
            'recorded',
            null,
            null,
            1,
            0,
            0,
          ],
        ),
      ).rejects.toMatchObject({ message: expect.stringMatching(/UNIQUE constraint failed/) });
    } finally {
      await repository.close();
      await rawDriver.close();
    }
  });

  it('rolls back raw bytes, metadata, segments and chunks when a write fails', async () => {
    const directory = makeDirectory();
    const backend = createNodeBackend(directory, 'rollback');
    const harness = createSqliteHarness(backend);
    const repository = await harness.open();
    try {
      const activity = await buildActivity([9, 8, 7], 10);
      harness.failNextWrite();
      await expect(repository.insert(activity)).rejects.toThrow('Injected storage write failure');

      const rawDriver = await backend.inspect();
      try {
        expect(await tableCounts(rawDriver)).toEqual({
          activities: 0,
          raw_files: 0,
          track_segments: 0,
          track_chunks: 0,
        });
      } finally {
        await rawDriver.close();
      }

      await expect(repository.insert(activity)).resolves.toEqual({
        status: 'inserted',
        id: activity.id,
      });
    } finally {
      await repository.close();
      await harness.reset();
    }
  });

  it('deletes every owned row and stays empty after a reopen', async () => {
    const directory = makeDirectory();
    const backend = createNodeBackend(directory, 'delete');
    const harness = createSqliteHarness(backend);
    const repository = await harness.open();
    const activity = await buildActivity([4, 4, 4], 4);
    try {
      await repository.insert(activity);
      await repository.delete(activity.id);

      const rawDriver = await backend.inspect();
      try {
        expect(await tableCounts(rawDriver)).toEqual({
          activities: 0,
          raw_files: 0,
          track_segments: 0,
          track_chunks: 0,
        });
      } finally {
        await rawDriver.close();
      }

      await repository.close();
      const reopened = await backend.open();
      try {
        expect(await reopened.get(activity.id)).toBeNull();
        expect(await reopened.list({ limit: 10, offset: 0 })).toEqual([]);
      } finally {
        await reopened.close();
      }
    } finally {
      await harness.reset();
    }
  });

  it('reads only summary columns for list and loads raw/chunks for get', async () => {
    const directory = makeDirectory();
    const driver = new NodeSqliteDriver(join(directory, 'instrumented.db'));
    const recording = new RecordingDriver(driver);
    try {
      await ensureSqliteSchema(recording);
      const repository = createSqliteActivityRepository({
        databaseName: 'instrumented',
        driver: recording,
      });
      const activity = await buildActivity([2, 7], 3);
      await repository.insert(activity);

      recording.statements.length = 0;
      await repository.list({ limit: 10, offset: 0 });
      const listStatements = [...recording.statements];
      expect(listStatements.some((statement) => /raw_files/i.test(statement))).toBe(false);
      expect(listStatements.some((statement) => /track_chunks/i.test(statement))).toBe(false);
      expect(listStatements.some((statement) => /track_segments/i.test(statement))).toBe(false);

      recording.statements.length = 0;
      await repository.get(activity.id);
      const getStatements = [...recording.statements];
      expect(getStatements.some((statement) => /raw_files/i.test(statement))).toBe(true);
      expect(getStatements.some((statement) => /track_chunks/i.test(statement))).toBe(true);
      expect(getStatements.some((statement) => /track_segments/i.test(statement))).toBe(true);

      await repository.close();
    } finally {
      await driver.close();
    }
  });

  it('migrates legacy inline points into the current chunk layout', async () => {
    const directory = makeDirectory();
    const backend = createNodeBackend(directory, 'legacy');
    const harness = createSqliteHarness(backend);
    await harness.seedLegacyDatabase();
    const repository = await harness.open();
    const rawDriver = await backend.inspect();
    try {
      const fixture = await createLegacyFixture();
      expect(await readSqliteSchemaVersion(rawDriver)).toBe(CURRENT_SQLITE_SCHEMA_VERSION);
      const chunks = await rawDriver.query<{ points: string }>(
        'SELECT points FROM track_chunks WHERE activity_id = ? ORDER BY segment_index, chunk_index',
        [fixture.id],
      );
      expect(chunks.map((chunk) => (JSON.parse(chunk.points) as unknown[]).length)).toEqual([
        1_000, 500, 2,
      ]);
      const segments = await rawDriver.query<{ segment_index: number; point_count: number }>(
        'SELECT segment_index, point_count FROM track_segments WHERE activity_id = ? ORDER BY segment_index',
        [fixture.id],
      );
      expect(segments.map((segment) => Number(segment.point_count))).toEqual([1_500, 2]);
      expect(await repository.get(fixture.id)).toEqual(fixture);
    } finally {
      await rawDriver.close();
      await repository.close();
      await harness.reset();
    }
  });

  it('rejects mismatched identities and invalid list queries before writing', async () => {
    const directory = makeDirectory();
    const backend = createNodeBackend(directory, 'validation');
    const repository = await backend.open();
    try {
      const activity = await buildActivity([3, 1, 4], 2);
      await expect(repository.insert({ ...activity, id: 'not-a-hash' })).rejects.toThrow(
        /lowercase hexadecimal SHA-256/i,
      );
      await expect(repository.list({ limit: -1, offset: 0 })).rejects.toThrow(/limit/i);
      await expect(repository.list({ limit: 1, offset: -1 })).rejects.toThrow(/offset/i);
      expect(await repository.list({ limit: 10, offset: 0 })).toEqual([]);
    } finally {
      await repository.close();
    }
  });

  it('serializes concurrent duplicate calls across connections to one stored row', async () => {
    const directory = makeDirectory();
    const backend = createNodeBackend(directory, 'concurrent');
    const first = await backend.open();
    const second = await backend.open();
    try {
      const activity = await buildActivity([6, 6, 6], 5);
      const duplicate: Activity = { ...activity, fileName: 'concurrent-copy.gpx' };
      const results = await Promise.all([first.insert(activity), second.insert(duplicate)]);
      expect(results.map((result) => result.status).sort()).toEqual(['duplicate', 'inserted']);
      expect(await first.list({ limit: 10, offset: 0 })).toHaveLength(1);
    } finally {
      await first.close();
      await second.close();
    }
  });

  it('keeps the production entry free of test harness and SQLite internals', () => {
    expect(typeof productionEntry.runRepositoryContract).toBe('function');
    expect(typeof productionEntry.createDexieRepository).toBe('function');
    expect('createSqliteHarness' in productionEntry).toBe(false);
    expect('createCapacitorSqliteRepository' in productionEntry).toBe(false);
    expect('seedLegacySqliteDatabase' in productionEntry).toBe(false);
  });
});
