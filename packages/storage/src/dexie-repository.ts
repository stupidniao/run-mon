import Dexie, { type Table } from 'dexie';
import type {
  Activity,
  ActivityRepository,
  ActivitySummary,
  InsertActivityResult,
  TrackPoint,
} from '@runmon/core';
import {
  chunkId,
  chunkPoints,
  configureSchema,
  segmentId,
  type ActivityRow,
  type RawFileRow,
  type TrackChunkRow,
  type TrackSegmentRow,
} from './migrations';

const ACTIVITY_ID_MISMATCH =
  'Activity id must be the lowercase hexadecimal SHA-256 of its original bytes';
const SHA256_PATTERN = /^[0-9a-f]{64}$/;

function isConstraintError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === 'ConstraintError') return true;
  const inner = (error as Error & { inner?: { name?: string } }).inner;
  return inner?.name === 'ConstraintError';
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

function toSummary(row: ActivityRow): ActivitySummary {
  return {
    id: row.id,
    name: row.name,
    fileName: row.fileName,
    startedAtMs: row.startedAtMs,
    importedAtMs: row.importedAtMs,
  };
}

export class RunmonDexie extends Dexie {
  declare activities: Table<ActivityRow, string>;
  declare rawFiles: Table<RawFileRow, string>;
  declare trackSegments: Table<TrackSegmentRow, string>;
  declare trackChunks: Table<TrackChunkRow, string>;

  constructor(databaseName: string) {
    super(databaseName);
    configureSchema(this);
  }
}

class DexieActivityRepository implements ActivityRepository {
  readonly #database: RunmonDexie;
  readonly #beforeCommit: (() => void) | undefined;

  constructor(database: RunmonDexie, beforeCommit?: () => void) {
    this.#database = database;
    this.#beforeCommit = beforeCommit;
  }

  async insert(activity: Activity): Promise<InsertActivityResult> {
    validateActivity(activity);

    try {
      return await this.#database.transaction(
        'rw',
        [
          this.#database.activities,
          this.#database.rawFiles,
          this.#database.trackSegments,
          this.#database.trackChunks,
        ],
        async () => {
          const existing = await this.#database.activities.get(activity.id);
          if (existing) {
            return { status: 'duplicate', id: existing.id };
          }
          const sameHash = await this.#database.activities
            .where('sha256')
            .equals(activity.sha256)
            .first();
          if (sameHash) {
            return { status: 'duplicate', id: sameHash.id };
          }

          await this.#database.rawFiles.add({
            id: activity.id,
            bytes: new Uint8Array(activity.rawBytes),
          });

          let pointCount = 0;
          for (let segmentIndex = 0; segmentIndex < activity.segments.length; segmentIndex += 1) {
            const points = activity.segments[segmentIndex] ?? [];
            pointCount += points.length;
            await this.#database.trackSegments.add({
              id: segmentId(activity.id, segmentIndex),
              activityId: activity.id,
              segmentIndex,
              pointCount: points.length,
            });

            const chunks = chunkPoints(points);
            for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex += 1) {
              await this.#database.trackChunks.add({
                id: chunkId(activity.id, segmentIndex, chunkIndex),
                activityId: activity.id,
                segmentIndex,
                chunkIndex,
                points: chunks[chunkIndex] ?? [],
              });
            }
          }

          await this.#database.activities.add({
            id: activity.id,
            sha256: activity.sha256,
            fileName: activity.fileName,
            name: activity.name,
            importedAtMs: activity.importedAtMs,
            importOrder: -activity.importedAtMs,
            timingMode: activity.timingMode,
            startedAtMs: activity.startedAtMs,
            durationMs: activity.durationMs,
            parserVersion: activity.parserVersion,
            pointCount,
            segmentCount: activity.segments.length,
          });

          this.#beforeCommit?.();
          return { status: 'inserted', id: activity.id };
        },
      );
    } catch (error) {
      if (!isConstraintError(error)) {
        throw error;
      }
      const existing = await this.#database.activities
        .where('sha256')
        .equals(activity.sha256)
        .first();
      return { status: 'duplicate', id: existing?.id ?? activity.id };
    }
  }

  async list(query: { limit: number; offset: number }): Promise<readonly ActivitySummary[]> {
    validateListQuery(query);
    const rows = await this.#database.activities
      .orderBy('[importOrder+id]')
      .offset(query.offset)
      .limit(query.limit)
      .toArray();
    return rows.map(toSummary);
  }

  async get(id: string): Promise<Activity | null> {
    const row = await this.#database.activities.get(id);
    if (!row) return null;

    const [raw, segmentRows, chunkRows] = await Promise.all([
      this.#database.rawFiles.get(id),
      this.#database.trackSegments.where('activityId').equals(id).toArray(),
      this.#database.trackChunks.where('activityId').equals(id).toArray(),
    ]);

    if (!raw) {
      throw new Error(`Stored activity ${id} is missing its raw bytes`);
    }
    if (segmentRows.length !== row.segmentCount) {
      throw new Error(
        `Stored activity ${id} has ${segmentRows.length} segments, expected ${row.segmentCount}`,
      );
    }

    const chunksBySegment = new Map<number, TrackChunkRow[]>();
    for (const chunk of chunkRows) {
      const list = chunksBySegment.get(chunk.segmentIndex) ?? [];
      list.push(chunk);
      chunksBySegment.set(chunk.segmentIndex, list);
    }

    const orderedSegments = [...segmentRows].sort((a, b) => a.segmentIndex - b.segmentIndex);
    const segments = orderedSegments.map((segment) => {
      const chunks = [...(chunksBySegment.get(segment.segmentIndex) ?? [])].sort(
        (a, b) => a.chunkIndex - b.chunkIndex,
      );
      const points: TrackPoint[] = [];
      for (const chunk of chunks) {
        points.push(...chunk.points);
      }
      if (points.length !== segment.pointCount) {
        throw new Error(
          `Stored activity ${id} segment ${segment.segmentIndex} has ${points.length} points, expected ${segment.pointCount}`,
        );
      }
      return points;
    });

    return {
      id: row.id,
      sha256: row.sha256,
      fileName: row.fileName,
      name: row.name,
      importedAtMs: row.importedAtMs,
      rawBytes: raw.bytes,
      segments,
      timingMode: row.timingMode,
      startedAtMs: row.startedAtMs,
      durationMs: row.durationMs,
      parserVersion: row.parserVersion,
    };
  }

  async delete(id: string): Promise<void> {
    await this.#database.transaction(
      'rw',
      [
        this.#database.activities,
        this.#database.rawFiles,
        this.#database.trackSegments,
        this.#database.trackChunks,
      ],
      async () => {
        await this.#database.trackChunks.where('activityId').equals(id).delete();
        await this.#database.trackSegments.where('activityId').equals(id).delete();
        await this.#database.rawFiles.delete(id);
        await this.#database.activities.delete(id);
      },
    );
  }

  async close(): Promise<void> {
    this.#database.close();
  }
}

export type DexieRepositoryHooks = {
  /**
   * Test-only hook. It runs after all activity rows are written but before the
   * transaction commits, so a thrown error proves rollback. Production callers
   * cannot provide it through the package entry point.
   */
  beforeCommit?: () => void;
  /** Test-only hook invoked with the opened database for read instrumentation. */
  onOpen?: (database: RunmonDexie) => void;
};

export type DexieRepositoryOptions = {
  databaseName: string;
};

export async function createDexieRepository(
  options: DexieRepositoryOptions,
): Promise<ActivityRepository> {
  return createDexieRepositoryInternal(options);
}

/**
 * Internal factory used only by the separately exported test harness. It is
 * intentionally not re-exported from the package entry point.
 */
export async function createDexieRepositoryInternal(
  options: DexieRepositoryOptions & DexieRepositoryHooks,
): Promise<ActivityRepository> {
  if (options.databaseName.trim() === '') {
    throw new TypeError('databaseName must not be empty');
  }
  const database = new RunmonDexie(options.databaseName);
  await database.open();
  options.onOpen?.(database);
  return new DexieActivityRepository(database, options.beforeCommit);
}
