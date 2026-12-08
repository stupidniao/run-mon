import type Dexie from 'dexie';
import type { Transaction } from 'dexie';
import type { TrackPoint } from '@runmon/core';

/**
 * Version 1 is the pre-release legacy layout used by migration fixtures only:
 * track points were stored inline on each segment row. Version 2 is the first
 * current layout with normalized 1,000-point chunks. A freshly created
 * database is created directly at version 2; a version 1 database upgrades
 * through {@link migrateLegacyDatabase}.
 */
export const LEGACY_SCHEMA_VERSION = 1;
export const CURRENT_SCHEMA_VERSION = 2;
export const POINTS_PER_CHUNK = 1_000;

export type ActivityRow = {
  id: string;
  sha256: string;
  fileName: string;
  name: string | null;
  importedAtMs: number;
  /** Negative import time: ascending index order is newest first. */
  importOrder: number;
  timingMode: 'recorded' | 'distance';
  startedAtMs: number | null;
  durationMs: number | null;
  parserVersion: 1;
  pointCount: number;
  segmentCount: number;
};

export type LegacyActivityRow = Omit<ActivityRow, 'importOrder'>;

export type RawFileRow = {
  id: string;
  bytes: Uint8Array;
};

export type TrackSegmentRow = {
  id: string;
  activityId: string;
  segmentIndex: number;
  pointCount: number;
};

export type LegacyTrackSegmentRow = TrackSegmentRow & {
  /** Present only in version 1 rows; the v2 upgrade removes it. */
  points?: readonly TrackPoint[];
};

export type TrackChunkRow = {
  id: string;
  activityId: string;
  segmentIndex: number;
  chunkIndex: number;
  points: readonly TrackPoint[];
};

export const LEGACY_STORES = {
  activities: 'id, &sha256, importedAtMs',
  rawFiles: 'id',
  trackSegments: 'id, activityId, [activityId+segmentIndex]',
} as const;

export const CURRENT_STORES = {
  activities: 'id, &sha256, importedAtMs, importOrder, [importOrder+id]',
  rawFiles: 'id',
  trackSegments: 'id, activityId, [activityId+segmentIndex]',
  trackChunks: 'id, activityId, [activityId+segmentIndex+chunkIndex]',
} as const;

export function segmentId(activityId: string, segmentIndex: number): string {
  return `${activityId}:${segmentIndex}`;
}

export function chunkId(activityId: string, segmentIndex: number, chunkIndex: number): string {
  return `${activityId}:${segmentIndex}:${chunkIndex}`;
}

export function chunkPoints(
  points: readonly TrackPoint[],
  chunkSize = POINTS_PER_CHUNK,
): TrackPoint[][] {
  const chunks: TrackPoint[][] = [];
  for (let start = 0; start < points.length; start += chunkSize) {
    chunks.push(points.slice(start, start + chunkSize));
  }
  return chunks;
}

export function configureSchema(database: Dexie): void {
  database.version(LEGACY_SCHEMA_VERSION).stores(LEGACY_STORES);
  database
    .version(CURRENT_SCHEMA_VERSION)
    .stores(CURRENT_STORES)
    .upgrade((transaction) => migrateLegacyDatabase(transaction));
}

/**
 * Normalizes version 1 rows into the current chunked layout without changing
 * metadata, raw bytes or source segment boundaries/order.
 */
export async function migrateLegacyDatabase(transaction: Transaction): Promise<void> {
  const activities = transaction.table<ActivityRow, string>('activities');
  const segments = transaction.table<LegacyTrackSegmentRow, string>('trackSegments');
  const chunks = transaction.table<TrackChunkRow, string>('trackChunks');

  const legacySegments = await segments.toArray();
  const counts = new Map<string, { points: number; segments: number }>();

  for (const segment of legacySegments) {
    const points = segment.points ?? [];
    const count = counts.get(segment.activityId) ?? { points: 0, segments: 0 };
    count.points += points.length;
    count.segments += 1;
    counts.set(segment.activityId, count);

    const normalized: TrackSegmentRow = {
      id: segment.id,
      activityId: segment.activityId,
      segmentIndex: segment.segmentIndex,
      pointCount: points.length,
    };
    await segments.put(normalized);

    const chunkList = chunkPoints(points);
    for (let chunkIndex = 0; chunkIndex < chunkList.length; chunkIndex += 1) {
      await chunks.put({
        id: chunkId(segment.activityId, segment.segmentIndex, chunkIndex),
        activityId: segment.activityId,
        segmentIndex: segment.segmentIndex,
        chunkIndex,
        points: chunkList[chunkIndex] ?? [],
      });
    }
  }

  const legacyActivities = await activities.toArray();
  for (const activity of legacyActivities) {
    const count = counts.get(activity.id);
    await activities.put({
      ...activity,
      importOrder: -activity.importedAtMs,
      pointCount: count?.points ?? activity.pointCount ?? 0,
      segmentCount: count?.segments ?? activity.segmentCount ?? 0,
    });
  }
}
