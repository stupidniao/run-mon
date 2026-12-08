import type {
  Activity,
  ActivityRepository,
  ActivitySummary,
  InsertActivityResult,
  TrackPoint,
} from '@runmon/core';
import { chunkId, chunkPoints, segmentId, POINTS_PER_CHUNK } from './migrations';

/**
 * SQLite adapter schema version. Version 1 is the pre-release fixture layout
 * with inline points on each segment; version 2 is the current normalized
 * chunk layout. The numbers match the accepted Web adapter's logical versions,
 * but SQLite owns its own DDL and migration implementation.
 */
export const LEGACY_SQLITE_SCHEMA_VERSION = 1;
export const CURRENT_SQLITE_SCHEMA_VERSION = 2;
export { POINTS_PER_CHUNK };

const ACTIVITY_ID_MISMATCH =
  'Activity id must be the lowercase hexadecimal SHA-256 of its original bytes';
const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * Minimal SQL transport shared by the Capacitor plugin and the Node test
 * driver. Values are limited to what SQLite can bind without a platform
 * specific buffer type; raw file bytes travel as base64 text.
 */
export type SqlValue = string | number | null;

export interface SqliteDriver {
  /** Runs one DDL or PRAGMA statement that takes no bound values. */
  exec(statement: string): Promise<void>;
  /** Runs one INSERT/UPDATE/DELETE statement with bound values. */
  run(statement: string, values?: readonly SqlValue[]): Promise<{ changes: number }>;
  query<T>(statement: string, values?: readonly SqlValue[]): Promise<readonly T[]>;
  begin(): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  close(): Promise<void>;
}

type ActivityRow = {
  id: string;
  sha256: string;
  file_name: string;
  name: string | null;
  imported_at_ms: number;
  import_order: number;
  timing_mode: string;
  started_at_ms: number | null;
  duration_ms: number | null;
  parser_version: number;
  point_count: number;
  segment_count: number;
};

type LegacyActivityRow = Omit<ActivityRow, 'import_order'>;

type RawFileRow = {
  id: string;
  bytes_base64: string;
};

type TrackSegmentRow = {
  id: string;
  activity_id: string;
  segment_index: number;
  point_count: number;
};

type LegacyTrackSegmentRow = TrackSegmentRow & {
  points: string | null;
};

type TrackChunkRow = {
  id: string;
  activity_id: string;
  segment_index: number;
  chunk_index: number;
  points: string;
};

const LEGACY_TABLES = [
  `CREATE TABLE IF NOT EXISTS runmon_meta (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS activities (
    id TEXT PRIMARY KEY NOT NULL,
    sha256 TEXT NOT NULL UNIQUE,
    file_name TEXT NOT NULL,
    name TEXT,
    imported_at_ms INTEGER NOT NULL,
    timing_mode TEXT NOT NULL,
    started_at_ms INTEGER,
    duration_ms INTEGER,
    parser_version INTEGER NOT NULL,
    point_count INTEGER NOT NULL,
    segment_count INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS raw_files (
    id TEXT PRIMARY KEY NOT NULL,
    bytes_base64 TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS track_segments (
    id TEXT PRIMARY KEY NOT NULL,
    activity_id TEXT NOT NULL,
    segment_index INTEGER NOT NULL,
    point_count INTEGER NOT NULL,
    points TEXT NOT NULL
  )`,
] as const;

const CURRENT_TABLES = [
  `CREATE TABLE IF NOT EXISTS runmon_meta (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS activities (
    id TEXT PRIMARY KEY NOT NULL,
    sha256 TEXT NOT NULL UNIQUE,
    file_name TEXT NOT NULL,
    name TEXT,
    imported_at_ms INTEGER NOT NULL,
    import_order INTEGER NOT NULL,
    timing_mode TEXT NOT NULL,
    started_at_ms INTEGER,
    duration_ms INTEGER,
    parser_version INTEGER NOT NULL,
    point_count INTEGER NOT NULL,
    segment_count INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS raw_files (
    id TEXT PRIMARY KEY NOT NULL,
    bytes_base64 TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS track_segments (
    id TEXT PRIMARY KEY NOT NULL,
    activity_id TEXT NOT NULL,
    segment_index INTEGER NOT NULL,
    point_count INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS track_chunks (
    id TEXT PRIMARY KEY NOT NULL,
    activity_id TEXT NOT NULL,
    segment_index INTEGER NOT NULL,
    chunk_index INTEGER NOT NULL,
    points TEXT NOT NULL
  )`,
] as const;

const CURRENT_INDEXES = [
  'CREATE UNIQUE INDEX IF NOT EXISTS activities_sha256_unique ON activities (sha256)',
  'CREATE INDEX IF NOT EXISTS activities_import_order ON activities (import_order, id)',
  'CREATE UNIQUE INDEX IF NOT EXISTS track_segments_activity_segment ON track_segments (activity_id, segment_index)',
  'CREATE INDEX IF NOT EXISTS track_segments_activity ON track_segments (activity_id)',
  'CREATE UNIQUE INDEX IF NOT EXISTS track_chunks_activity_segment_chunk ON track_chunks (activity_id, segment_index, chunk_index)',
  'CREATE INDEX IF NOT EXISTS track_chunks_activity ON track_chunks (activity_id)',
] as const;

export function encodeBase64(bytes: Uint8Array): string {
  let output = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index] ?? 0;
    const second = bytes[index + 1];
    const third = bytes[index + 2];
    output += BASE64_ALPHABET[first >> 2] ?? '';
    output += BASE64_ALPHABET[((first & 0x03) << 4) | ((second ?? 0) >> 4)] ?? '';
    output +=
      second === undefined
        ? '='
        : (BASE64_ALPHABET[((second & 0x0f) << 2) | ((third ?? 0) >> 6)] ?? '');
    output += third === undefined ? '=' : (BASE64_ALPHABET[third & 0x3f] ?? '');
  }
  return output;
}

export function decodeBase64(value: string): Uint8Array {
  const normalized = value.replace(/\s+/g, '');
  if (normalized.length % 4 !== 0) {
    throw new TypeError('Stored raw bytes are not valid base64');
  }
  const bytes: number[] = [];
  for (let index = 0; index < normalized.length; index += 4) {
    const chunk = normalized.slice(index, index + 4);
    const values: number[] = [];
    for (let offset = 0; offset < 4; offset += 1) {
      const character = chunk[offset];
      if (character === '=') {
        values.push(0);
        continue;
      }
      const decoded = character === undefined ? -1 : BASE64_ALPHABET.indexOf(character);
      if (decoded < 0) {
        throw new TypeError('Stored raw bytes are not valid base64');
      }
      values.push(decoded);
    }
    const [first = 0, second = 0, third = 0, fourth = 0] = values;
    bytes.push(((first << 2) | (second >> 4)) & 0xff);
    if (chunk[2] !== '=') bytes.push(((second << 4) | (third >> 2)) & 0xff);
    if (chunk[3] !== '=') bytes.push(((third << 6) | fourth) & 0xff);
  }
  return Uint8Array.from(bytes);
}

async function allTableNames(driver: SqliteDriver): Promise<readonly string[]> {
  const rows = await driver.query<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
  );
  return rows.map((row) => row.name);
}

async function readSchemaVersion(driver: SqliteDriver): Promise<number> {
  const tables = await allTableNames(driver);
  if (!tables.includes('runmon_meta')) return 0;
  const rows = await driver.query<{ value: string }>(
    "SELECT value FROM runmon_meta WHERE key = 'schema_version'",
  );
  return rows[0] ? Number(rows[0].value) : 0;
}

export async function readSqliteSchemaVersion(driver: SqliteDriver): Promise<number> {
  return readSchemaVersion(driver);
}

async function setSchemaVersion(driver: SqliteDriver, version: number): Promise<void> {
  await driver.run("INSERT OR REPLACE INTO runmon_meta (key, value) VALUES ('schema_version', ?)", [
    String(version),
  ]);
}

async function tableNames(driver: SqliteDriver): Promise<readonly string[]> {
  const rows = await driver.query<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
  );
  return rows
    .map((row) => row.name)
    .filter(
      (name) =>
        name !== 'runmon_meta' && name !== 'activities_legacy' && name !== 'track_segments_legacy',
    );
}

async function legacyTableDetected(driver: SqliteDriver): Promise<boolean> {
  const tables = await tableNames(driver);
  if (!tables.includes('activities') || !tables.includes('track_segments')) {
    return false;
  }
  const columns = await driver.query<{ name: string }>('PRAGMA table_info(track_segments)');
  return columns.some((column) => column.name === 'points');
}

async function createCurrentSchema(driver: SqliteDriver): Promise<void> {
  for (const statement of CURRENT_TABLES) {
    await driver.exec(statement);
  }
  for (const statement of CURRENT_INDEXES) {
    await driver.exec(statement);
  }
  await setSchemaVersion(driver, CURRENT_SQLITE_SCHEMA_VERSION);
}

/**
 * Creates the current schema on an empty database or upgrades the version 1
 * fixture layout. The whole upgrade runs in one SQLite transaction; a failure
 * restores the legacy tables and leaves the schema version unchanged.
 */
export async function ensureSqliteSchema(driver: SqliteDriver): Promise<void> {
  const version = await readSchemaVersion(driver);
  if (version > CURRENT_SQLITE_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported SQLite schema version ${version}; this build supports up to ${CURRENT_SQLITE_SCHEMA_VERSION}`,
    );
  }

  if (version === CURRENT_SQLITE_SCHEMA_VERSION) {
    return;
  }

  if (version === LEGACY_SQLITE_SCHEMA_VERSION) {
    await migrateLegacySchema(driver);
    return;
  }

  if (version === 0 && (await legacyTableDetected(driver))) {
    await migrateLegacySchema(driver);
    return;
  }

  const tables = await tableNames(driver);
  if (tables.length > 0) {
    throw new Error(
      `SQLite database has tables but no recognized schema version: ${tables.join(', ')}`,
    );
  }

  await driver.begin();
  try {
    await createCurrentSchema(driver);
    await driver.commit();
  } catch (error) {
    await safeRollback(driver);
    throw error;
  }
}

async function migrateLegacySchema(driver: SqliteDriver): Promise<void> {
  const activities = await driver.query<LegacyActivityRow>('SELECT * FROM activities');
  const segments = await driver.query<LegacyTrackSegmentRow>(
    'SELECT * FROM track_segments ORDER BY activity_id, segment_index',
  );
  const preparedSegments = segments.map((segment) => ({
    segment,
    points: parseStoredPoints(segment.points),
  }));
  const counts = new Map<string, { points: number; segments: number }>();
  for (const { segment, points } of preparedSegments) {
    const count = counts.get(segment.activity_id) ?? { points: 0, segments: 0 };
    count.points += points.length;
    count.segments += 1;
    counts.set(segment.activity_id, count);
  }

  await driver.begin();
  try {
    await driver.exec('ALTER TABLE activities RENAME TO activities_legacy');
    await driver.exec('ALTER TABLE track_segments RENAME TO track_segments_legacy');
    for (const statement of CURRENT_TABLES) {
      if (statement.includes('raw_files')) continue;
      await driver.exec(statement);
    }
    for (const statement of CURRENT_INDEXES) {
      await driver.exec(statement);
    }

    for (const activity of activities) {
      const count = counts.get(activity.id);
      await driver.run(
        `INSERT INTO activities (
          id, sha256, file_name, name, imported_at_ms, import_order,
          timing_mode, started_at_ms, duration_ms, parser_version, point_count, segment_count
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          activity.id,
          activity.sha256,
          activity.file_name,
          activity.name,
          Number(activity.imported_at_ms),
          -Number(activity.imported_at_ms),
          activity.timing_mode,
          activity.started_at_ms === null ? null : Number(activity.started_at_ms),
          activity.duration_ms === null ? null : Number(activity.duration_ms),
          Number(activity.parser_version),
          count?.points ?? Number(activity.point_count),
          count?.segments ?? Number(activity.segment_count),
        ],
      );
    }

    for (const { segment, points } of preparedSegments) {
      await driver.run(
        `INSERT INTO track_segments (id, activity_id, segment_index, point_count)
         VALUES (?, ?, ?, ?)`,
        [segment.id, segment.activity_id, Number(segment.segment_index), points.length],
      );
      const chunks = chunkPoints(points);
      for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex += 1) {
        await driver.run(
          `INSERT INTO track_chunks (id, activity_id, segment_index, chunk_index, points)
           VALUES (?, ?, ?, ?, ?)`,
          [
            chunkId(segment.activity_id, Number(segment.segment_index), chunkIndex),
            segment.activity_id,
            Number(segment.segment_index),
            chunkIndex,
            JSON.stringify(chunks[chunkIndex] ?? []),
          ],
        );
      }
    }

    await driver.exec('DROP TABLE track_segments_legacy');
    await driver.exec('DROP TABLE activities_legacy');
    await setSchemaVersion(driver, CURRENT_SQLITE_SCHEMA_VERSION);
    await driver.commit();
  } catch (error) {
    await safeRollback(driver);
    throw error;
  }
}

function parseStoredPoints(value: string | null): TrackPoint[] {
  if (value === null || value.trim() === '') return [];
  const parsed: unknown = JSON.parse(value);
  if (!Array.isArray(parsed)) {
    throw new TypeError('Stored track points are not an array');
  }
  return parsed.map((point, index) => {
    if (typeof point !== 'object' || point === null) {
      throw new TypeError(`Stored track point ${index} is not an object`);
    }
    const candidate = point as Record<string, unknown>;
    if (typeof candidate.latitude !== 'number' || typeof candidate.longitude !== 'number') {
      throw new TypeError(`Stored track point ${index} has invalid coordinates`);
    }
    const timestampMs = candidate.timestampMs;
    if (timestampMs !== null && typeof timestampMs !== 'number') {
      throw new TypeError(`Stored track point ${index} has an invalid timestamp`);
    }
    return {
      latitude: candidate.latitude,
      longitude: candidate.longitude,
      timestampMs: timestampMs ?? null,
    };
  });
}

function validateActivity(activity: Activity): void {
  if (activity.id !== activity.sha256 || !SHA256_PATTERN.test(activity.id)) {
    throw new TypeError(ACTIVITY_ID_MISMATCH);
  }
  if (!(activity.rawBytes instanceof Uint8Array)) {
    throw new TypeError('Activity rawBytes must be a Uint8Array');
  }
  if (!Number.isSafeInteger(activity.importedAtMs) || activity.importedAtMs < 0) {
    throw new TypeError('Activity importedAtMs must be a non-negative safe integer');
  }
  if (!Array.isArray(activity.segments)) {
    throw new TypeError('Activity segments must be an array');
  }
}

function validateListQuery(query: { limit: number; offset: number }): void {
  if (!Number.isSafeInteger(query.limit) || query.limit < 0) {
    throw new RangeError('list limit must be a non-negative safe integer');
  }
  if (!Number.isSafeInteger(query.offset) || query.offset < 0) {
    throw new RangeError('list offset must be a non-negative safe integer');
  }
}

function isUniqueConstraintError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /unique constraint failed|sqlite_constraint_unique/i.test(message);
}

async function safeRollback(driver: SqliteDriver): Promise<void> {
  try {
    await driver.rollback();
  } catch {
    // Preserve the original failure; SQLite may already have rolled back.
  }
}

function toSummary(row: ActivityRow): ActivitySummary {
  return {
    id: row.id,
    name: row.name,
    fileName: row.file_name,
    startedAtMs: row.started_at_ms === null ? null : Number(row.started_at_ms),
    importedAtMs: Number(row.imported_at_ms),
  };
}

const databaseQueues = new Map<string, Promise<unknown>>();

/**
 * The Capacitor plugin exposes one read/write connection per database name.
 * Serializing every adapter operation per database name keeps transactions
 * from interleaving on that shared connection and makes concurrent duplicate
 * imports deterministic.
 */
async function withDatabaseLock<T>(databaseName: string, task: () => Promise<T>): Promise<T> {
  const previous = databaseQueues.get(databaseName) ?? Promise.resolve();
  const run = previous.then(task, task);
  databaseQueues.set(databaseName, run);
  try {
    return await run;
  } finally {
    if (databaseQueues.get(databaseName) === run) {
      databaseQueues.delete(databaseName);
    }
  }
}

export type SqliteRepositoryOptions = {
  databaseName: string;
  driver: SqliteDriver;
  /** Test-only hook for rollback evidence; not part of the production factory. */
  beforeCommit?: () => void;
};

class SqliteActivityRepository implements ActivityRepository {
  readonly #databaseName: string;
  readonly #driver: SqliteDriver;
  readonly #beforeCommit: (() => void) | undefined;
  #closed = false;

  constructor(options: SqliteRepositoryOptions) {
    if (options.databaseName.trim() === '') {
      throw new TypeError('databaseName must not be empty');
    }
    this.#databaseName = options.databaseName;
    this.#driver = options.driver;
    this.#beforeCommit = options.beforeCommit;
  }

  async insert(activity: Activity): Promise<InsertActivityResult> {
    validateActivity(activity);
    return withDatabaseLock(this.#databaseName, async () => {
      await this.#driver.begin();
      try {
        const existing = await this.#driver.query<{ id: string }>(
          'SELECT id FROM activities WHERE id = ? OR sha256 = ? LIMIT 1',
          [activity.id, activity.sha256],
        );
        if (existing.length > 0) {
          await this.#driver.rollback();
          return { status: 'duplicate', id: existing[0]?.id ?? activity.id };
        }

        await this.#driver.run('INSERT INTO raw_files (id, bytes_base64) VALUES (?, ?)', [
          activity.id,
          encodeBase64(activity.rawBytes),
        ]);

        let pointCount = 0;
        for (let segmentIndex = 0; segmentIndex < activity.segments.length; segmentIndex += 1) {
          const points = activity.segments[segmentIndex] ?? [];
          pointCount += points.length;
          await this.#driver.run(
            `INSERT INTO track_segments (id, activity_id, segment_index, point_count)
             VALUES (?, ?, ?, ?)`,
            [segmentId(activity.id, segmentIndex), activity.id, segmentIndex, points.length],
          );
          const chunks = chunkPoints(points);
          for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex += 1) {
            await this.#driver.run(
              `INSERT INTO track_chunks (id, activity_id, segment_index, chunk_index, points)
               VALUES (?, ?, ?, ?, ?)`,
              [
                chunkId(activity.id, segmentIndex, chunkIndex),
                activity.id,
                segmentIndex,
                chunkIndex,
                JSON.stringify(chunks[chunkIndex] ?? []),
              ],
            );
          }
        }

        await this.#driver.run(
          `INSERT INTO activities (
            id, sha256, file_name, name, imported_at_ms, import_order,
            timing_mode, started_at_ms, duration_ms, parser_version, point_count, segment_count
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            activity.id,
            activity.sha256,
            activity.fileName,
            activity.name,
            activity.importedAtMs,
            -activity.importedAtMs,
            activity.timingMode,
            activity.startedAtMs,
            activity.durationMs,
            activity.parserVersion,
            pointCount,
            activity.segments.length,
          ],
        );

        this.#beforeCommit?.();
        await this.#driver.commit();
        return { status: 'inserted', id: activity.id };
      } catch (error) {
        await safeRollback(this.#driver);
        if (isUniqueConstraintError(error)) {
          const existing = await this.#driver.query<{ id: string }>(
            'SELECT id FROM activities WHERE sha256 = ? OR id = ? LIMIT 1',
            [activity.sha256, activity.id],
          );
          if (existing.length > 0) {
            return { status: 'duplicate', id: existing[0]?.id ?? activity.id };
          }
        }
        throw error;
      }
    });
  }

  async list(query: { limit: number; offset: number }): Promise<readonly ActivitySummary[]> {
    validateListQuery(query);
    return withDatabaseLock(this.#databaseName, async () => {
      const rows = await this.#driver.query<ActivityRow>(
        `SELECT id, sha256, file_name, name, imported_at_ms, import_order,
                timing_mode, started_at_ms, duration_ms, parser_version, point_count, segment_count
         FROM activities
         ORDER BY import_order ASC, id ASC
         LIMIT ? OFFSET ?`,
        [query.limit, query.offset],
      );
      return rows.map(toSummary);
    });
  }

  async get(id: string): Promise<Activity | null> {
    return withDatabaseLock(this.#databaseName, async () => {
      const rows = await this.#driver.query<ActivityRow>(
        `SELECT id, sha256, file_name, name, imported_at_ms, import_order,
                timing_mode, started_at_ms, duration_ms, parser_version, point_count, segment_count
         FROM activities WHERE id = ?`,
        [id],
      );
      const row = rows[0];
      if (!row) return null;

      const rawRows = await this.#driver.query<RawFileRow>(
        'SELECT id, bytes_base64 FROM raw_files WHERE id = ?',
        [id],
      );
      const raw = rawRows[0];
      if (!raw) {
        throw new Error(`Stored activity ${id} is missing its raw bytes`);
      }

      const segmentRows = await this.#driver.query<TrackSegmentRow>(
        `SELECT id, activity_id, segment_index, point_count
         FROM track_segments WHERE activity_id = ? ORDER BY segment_index`,
        [id],
      );
      if (segmentRows.length !== Number(row.segment_count)) {
        throw new Error(
          `Stored activity ${id} has ${segmentRows.length} segments, expected ${row.segment_count}`,
        );
      }

      const chunkRows = await this.#driver.query<TrackChunkRow>(
        `SELECT id, activity_id, segment_index, chunk_index, points
         FROM track_chunks WHERE activity_id = ? ORDER BY segment_index, chunk_index`,
        [id],
      );

      const chunksBySegment = new Map<number, TrackChunkRow[]>();
      for (const chunk of chunkRows) {
        const list = chunksBySegment.get(Number(chunk.segment_index)) ?? [];
        list.push(chunk);
        chunksBySegment.set(Number(chunk.segment_index), list);
      }

      const segments = segmentRows.map((segment) => {
        const segmentIndex = Number(segment.segment_index);
        const chunks = chunksBySegment.get(segmentIndex) ?? [];
        const points: TrackPoint[] = [];
        for (const chunk of chunks) {
          points.push(...parseStoredPoints(chunk.points));
        }
        if (points.length !== Number(segment.point_count)) {
          throw new Error(
            `Stored activity ${id} segment ${segmentIndex} has ${points.length} points, expected ${segment.point_count}`,
          );
        }
        return points;
      });

      return {
        id: row.id,
        sha256: row.sha256,
        fileName: row.file_name,
        name: row.name,
        importedAtMs: Number(row.imported_at_ms),
        rawBytes: decodeBase64(raw.bytes_base64),
        segments,
        timingMode: row.timing_mode === 'distance' ? 'distance' : 'recorded',
        startedAtMs: row.started_at_ms === null ? null : Number(row.started_at_ms),
        durationMs: row.duration_ms === null ? null : Number(row.duration_ms),
        parserVersion: 1,
      };
    });
  }

  async delete(id: string): Promise<void> {
    return withDatabaseLock(this.#databaseName, async () => {
      await this.#driver.begin();
      try {
        await this.#driver.run('DELETE FROM track_chunks WHERE activity_id = ?', [id]);
        await this.#driver.run('DELETE FROM track_segments WHERE activity_id = ?', [id]);
        await this.#driver.run('DELETE FROM raw_files WHERE id = ?', [id]);
        await this.#driver.run('DELETE FROM activities WHERE id = ?', [id]);
        await this.#driver.commit();
      } catch (error) {
        await safeRollback(this.#driver);
        throw error;
      }
    });
  }

  async close(): Promise<void> {
    if (this.#closed) return;
    this.#closed = true;
    await this.#driver.close();
  }
}

export function createSqliteActivityRepository(
  options: SqliteRepositoryOptions,
): ActivityRepository {
  return new SqliteActivityRepository(options);
}

/**
 * Seeds the legacy version 1 fixture schema. Used only by the test harnesses;
 * the production native factory never calls it.
 */
export async function seedLegacySqliteDatabase(
  driver: SqliteDriver,
  fixture: Activity,
): Promise<void> {
  await driver.begin();
  try {
    await driver.exec('DROP TABLE IF EXISTS runmon_meta');
    await driver.exec('DROP TABLE IF EXISTS track_chunks');
    await driver.exec('DROP TABLE IF EXISTS track_segments');
    await driver.exec('DROP TABLE IF EXISTS raw_files');
    await driver.exec('DROP TABLE IF EXISTS activities');
    for (const statement of LEGACY_TABLES) {
      await driver.exec(statement);
    }
    await driver.run(
      `INSERT INTO activities (
        id, sha256, file_name, name, imported_at_ms, timing_mode,
        started_at_ms, duration_ms, parser_version, point_count, segment_count
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        fixture.id,
        fixture.sha256,
        fixture.fileName,
        fixture.name,
        fixture.importedAtMs,
        fixture.timingMode,
        fixture.startedAtMs,
        fixture.durationMs,
        fixture.parserVersion,
        fixture.segments.reduce((total, segment) => total + segment.length, 0),
        fixture.segments.length,
      ],
    );
    await driver.run('INSERT INTO raw_files (id, bytes_base64) VALUES (?, ?)', [
      fixture.id,
      encodeBase64(fixture.rawBytes),
    ]);
    for (let segmentIndex = 0; segmentIndex < fixture.segments.length; segmentIndex += 1) {
      const points = fixture.segments[segmentIndex] ?? [];
      await driver.run(
        `INSERT INTO track_segments (id, activity_id, segment_index, point_count, points)
         VALUES (?, ?, ?, ?, ?)`,
        [
          segmentId(fixture.id, segmentIndex),
          fixture.id,
          segmentIndex,
          points.length,
          JSON.stringify(points),
        ],
      );
    }
    await setSchemaVersion(driver, LEGACY_SQLITE_SCHEMA_VERSION);
    await driver.commit();
  } catch (error) {
    await safeRollback(driver);
    throw error;
  }
}
