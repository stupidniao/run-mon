import 'fake-indexeddb/auto';

import type { Activity, ActivityRepository } from '@runmon/core';
import { describe, expect, it } from 'vitest';
import { createDexieHarness, type DexieHarness } from './dexie-harness';
import { type RunmonDexie } from './dexie-repository';
import * as productionEntry from './index';
import { createLegacyFixture, runRepositoryContract, sha256Hex } from './repository.contract';

const DATABASE_NAME = 'runmon-storage-contract-unit';

async function buildActivity(bytes: number[], pointCount: number): Promise<Activity> {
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
    fileName: 'unit-fixture.gpx',
    name: 'Unit fixture',
    importedAtMs: 1_700_000_000_000,
    rawBytes,
    segments: [points],
    timingMode: 'recorded',
    startedAtMs: points[0]?.timestampMs ?? null,
    durationMs: points.length > 0 ? (points.length - 1) * 1_000 : null,
    parserVersion: 1,
  };
}

async function openHarness(
  name: string,
  instrument?: (database: RunmonDexie) => void,
): Promise<{ harness: DexieHarness; repository: ActivityRepository }> {
  const harness = createDexieHarness(
    instrument ? { databaseName: name, instrument } : { databaseName: name },
  );
  await harness.reset();
  const repository = await harness.open();
  return { harness, repository };
}

function requireDatabase(
  harness: DexieHarness,
): NonNullable<ReturnType<DexieHarness['getDatabase']>> {
  const database = harness.getDatabase();
  if (!database) {
    throw new Error('harness database is not open');
  }
  return database;
}

describe('Dexie activity repository', () => {
  it('passes the shared repository contract under fake IndexedDB', async () => {
    const harness = createDexieHarness({ databaseName: DATABASE_NAME });
    const report = await runRepositoryContract(harness);
    expect(report.failures).toEqual([]);
    expect(report.passed).toBeGreaterThanOrEqual(7);
  });

  it('writes normalized track data in 1,000-point chunks', async () => {
    const { harness, repository } = await openHarness('runmon-storage-chunks');
    try {
      const activity = await buildActivity([1, 2, 3, 4], 2_500);
      await repository.insert(activity);

      const database = requireDatabase(harness);
      expect(database.verno).toBe(2);
      const sha256Index = database.activities.schema.indexes.find(
        (index) => index.name === 'sha256',
      );
      expect(sha256Index?.unique).toBe(true);
      const chunks = await database.trackChunks.where('activityId').equals(activity.id).toArray();
      chunks.sort((left, right) => left.chunkIndex - right.chunkIndex);
      expect(chunks.map((chunk) => chunk.points.length)).toEqual([1_000, 1_000, 500]);

      const segments = await database.trackSegments
        .where('activityId')
        .equals(activity.id)
        .toArray();
      expect(segments.map((segment) => segment.pointCount)).toEqual([2_500]);
    } finally {
      await repository.close();
      await harness.reset();
    }
  });

  it('loads only summary rows for list and loads track data for get', async () => {
    let rawReads = 0;
    let segmentReads = 0;
    let chunkReads = 0;
    const { harness, repository } = await openHarness('runmon-storage-summary-only', (database) => {
      database.rawFiles.hook('reading', (object) => {
        rawReads += 1;
        return object;
      });
      database.trackSegments.hook('reading', (object) => {
        segmentReads += 1;
        return object;
      });
      database.trackChunks.hook('reading', (object) => {
        chunkReads += 1;
        return object;
      });
    });
    try {
      const activity = await buildActivity([5, 6, 7, 8], 10);
      await repository.insert(activity);
      rawReads = 0;
      segmentReads = 0;
      chunkReads = 0;

      const summaries = await repository.list({ limit: 5, offset: 0 });
      expect(summaries).toHaveLength(1);
      expect(summaries[0]).not.toHaveProperty('rawBytes');
      expect(summaries[0]).not.toHaveProperty('segments');
      expect(rawReads).toBe(0);
      expect(segmentReads).toBe(0);
      expect(chunkReads).toBe(0);

      await repository.get(activity.id);
      expect(rawReads).toBeGreaterThan(0);
      expect(segmentReads).toBeGreaterThan(0);
      expect(chunkReads).toBeGreaterThan(0);
    } finally {
      await repository.close();
      await harness.reset();
    }
  });

  it('deletes every owned row when an activity is deleted', async () => {
    const { harness, repository } = await openHarness('runmon-storage-delete');
    try {
      const activity = await buildActivity([9, 10, 11, 12], 30);
      await repository.insert(activity);
      await repository.delete(activity.id);

      const database = requireDatabase(harness);
      expect(await database.activities.count()).toBe(0);
      expect(await database.rawFiles.count()).toBe(0);
      expect(await database.trackSegments.count()).toBe(0);
      expect(await database.trackChunks.count()).toBe(0);
    } finally {
      await repository.close();
      await harness.reset();
    }
  });

  it('rolls back every store after an injected mid-transaction failure', async () => {
    const { harness, repository } = await openHarness('runmon-storage-rollback');
    try {
      const activity = await buildActivity([13, 14, 15, 16], 2_500);
      harness.failNextWrite();
      await expect(repository.insert(activity)).rejects.toThrow('Injected storage write failure');

      const database = requireDatabase(harness);
      expect(await database.activities.count()).toBe(0);
      expect(await database.rawFiles.count()).toBe(0);
      expect(await database.trackSegments.count()).toBe(0);
      expect(await database.trackChunks.count()).toBe(0);

      await expect(repository.insert(activity)).resolves.toEqual({
        status: 'inserted',
        id: activity.id,
      });
      expect((await repository.get(activity.id))?.segments[0]).toHaveLength(2_500);
    } finally {
      await repository.close();
      await harness.reset();
    }
  });

  it('upgrades the legacy fixture into chunked rows without changing boundaries', async () => {
    const harness = createDexieHarness({ databaseName: 'runmon-storage-migration' });
    await harness.seedLegacyDatabase();
    const repository = await harness.open();
    try {
      const legacy = await createLegacyFixture();
      const database = requireDatabase(harness);
      expect(database.verno).toBe(2);

      const row = await database.activities.get(legacy.id);
      expect(row?.importOrder).toBe(-legacy.importedAtMs);

      const segments = await database.trackSegments.where('activityId').equals(legacy.id).toArray();
      segments.sort((left, right) => left.segmentIndex - right.segmentIndex);
      expect(segments.map((segment) => segment.pointCount)).toEqual([1_500, 2]);
      expect(segments.every((segment) => !('points' in segment))).toBe(true);

      const chunks = await database.trackChunks.where('activityId').equals(legacy.id).toArray();
      chunks.sort(
        (left, right) =>
          left.segmentIndex - right.segmentIndex || left.chunkIndex - right.chunkIndex,
      );
      expect(chunks.map((chunk) => [chunk.segmentIndex, chunk.points.length])).toEqual([
        [0, 1_000],
        [0, 500],
        [1, 2],
      ]);

      await repository.delete(legacy.id);
      expect(await database.trackChunks.count()).toBe(0);
    } finally {
      await repository.close();
      await harness.reset();
    }
  });

  it('rejects an activity id that is not the original-byte SHA-256', async () => {
    const { harness, repository } = await openHarness('runmon-storage-identity');
    try {
      const activity = await buildActivity([17, 18, 19, 20], 2);
      await expect(repository.insert({ ...activity, id: '0'.repeat(64) })).rejects.toThrow(
        'Activity id must be the lowercase hexadecimal SHA-256',
      );
      await expect(
        repository.insert({
          ...activity,
          id: activity.id.toUpperCase(),
          sha256: activity.id.toUpperCase(),
        }),
      ).rejects.toThrow('Activity id must be the lowercase hexadecimal SHA-256');
      expect(await repository.list({ limit: 10, offset: 0 })).toEqual([]);
    } finally {
      await repository.close();
      await harness.reset();
    }
  });

  it('keeps failure injection and internal factories out of the production entry', () => {
    expect('createDexieRepository' in productionEntry).toBe(true);
    expect('createDexieHarness' in productionEntry).toBe(false);
    expect('createDexieRepositoryInternal' in productionEntry).toBe(false);
    expect('failNextWrite' in productionEntry).toBe(false);
  });
});
