import type { Activity, ActivitySummary, TrackPoint, TrackSegment } from '@runmon/core';
import type { ActivityRepository } from '@runmon/core';

/**
 * Adapter-specific test surface for the shared repository contract. Every
 * method must operate on an isolated test database owned by the harness.
 */
export type RepositoryHarness = {
  /** Opens a new repository connection to the harness database. */
  open(): Promise<ActivityRepository>;
  /** Deletes every harness-owned database and leaves it closed. */
  reset(): Promise<void>;
  /**
   * Arms a one-shot failure inside the next write transaction, after some
   * rows have been written but before commit, so rollback can be observed.
   */
  failNextWrite(): void;
  /**
   * Recreates the harness database in the legacy fixture schema and seeds the
   * activity returned by {@link createLegacyFixture}.
   */
  seedLegacyDatabase(): Promise<void>;
};

export type ContractReport = {
  passed: number;
  failures: readonly string[];
};

const SUMMARY_KEYS = ['fileName', 'id', 'importedAtMs', 'name', 'startedAtMs'].sort();

export function sha256Hex(bytes: Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    return Promise.reject(new Error('Web Crypto SHA-256 is not available in this environment'));
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return subtle.digest('SHA-256', copy).then((digest) => {
    let hex = '';
    for (const byte of new Uint8Array(digest)) {
      hex += byte.toString(16).padStart(2, '0');
    }
    return hex;
  });
}

function point(latitude: number, longitude: number, timestampMs: number | null): TrackPoint {
  return { latitude, longitude, timestampMs };
}

type ActivityInput = {
  fileName: string;
  name: string | null;
  importedAtMs: number;
  rawBytes: Uint8Array;
  segments: readonly TrackSegment[];
  timingMode: 'recorded' | 'distance';
  startedAtMs: number | null;
  durationMs: number | null;
};

async function buildActivity(input: ActivityInput): Promise<Activity> {
  const sha256 = await sha256Hex(input.rawBytes);
  return {
    id: sha256,
    sha256,
    fileName: input.fileName,
    name: input.name,
    importedAtMs: input.importedAtMs,
    rawBytes: input.rawBytes,
    segments: input.segments,
    timingMode: input.timingMode,
    startedAtMs: input.startedAtMs,
    durationMs: input.durationMs,
    parserVersion: 1,
  };
}

const ROUND_TRIP_BYTES = Uint8Array.from([
  0x1f, 0x8b, 0x08, 0x00, 0xff, 0x00, 0x80, 0x7f, 0x00, 0xfe, 0x47, 0x50, 0x58,
]);

export async function createRoundTripFixture(): Promise<Activity> {
  return buildActivity({
    fileName: 'round-trip.gpx',
    name: 'Round trip',
    importedAtMs: 1_700_000_100_000,
    rawBytes: ROUND_TRIP_BYTES,
    segments: [
      [point(31.2304, 121.4737, 1_700_000_000_000), point(31.2305, 121.4738, 1_700_000_001_000)],
      [point(31.2306, 121.4739, null), point(31.2307, 121.474, null)],
    ],
    timingMode: 'recorded',
    startedAtMs: 1_700_000_000_000,
    durationMs: 1_000,
  });
}

/**
 * Fixture seeded into the legacy schema by every harness. It has more than one
 * 1,000-point chunk in its first segment so migration also proves chunk
 * boundaries survive the upgrade.
 */
export async function createLegacyFixture(): Promise<Activity> {
  const firstSegment: TrackPoint[] = [];
  for (let index = 0; index < 1_500; index += 1) {
    firstSegment.push(
      point(31 + index / 100_000, 121 + index / 100_000, 1_690_000_000_000 + index * 1_000),
    );
  }
  return buildActivity({
    fileName: 'legacy-fixture.gpx',
    name: 'Legacy fixture',
    importedAtMs: 1_690_000_500_000,
    rawBytes: Uint8Array.from([0x00, 0x01, 0x02, 0x7f, 0x80, 0xff, 0x0a, 0x0d]),
    segments: [firstSegment, [point(31.5, 121.5, null), point(31.6, 121.6, null)]],
    timingMode: 'distance',
    startedAtMs: null,
    durationMs: null,
  });
}

function summarize(activity: Activity): ActivitySummary {
  return {
    id: activity.id,
    name: activity.name,
    fileName: activity.fileName,
    startedAtMs: activity.startedAtMs,
    importedAtMs: activity.importedAtMs,
  };
}

function describe(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (value instanceof Uint8Array) return `Uint8Array(${value.byteLength})`;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function difference(actual: unknown, expected: unknown, path: string): string | null {
  if (actual instanceof Uint8Array || expected instanceof Uint8Array) {
    if (!(actual instanceof Uint8Array) || !(expected instanceof Uint8Array)) {
      return `${path}: expected ${describe(expected)}, received ${describe(actual)}`;
    }
    return difference(Array.from(actual), Array.from(expected), path);
  }
  if (Array.isArray(actual) || Array.isArray(expected)) {
    if (!Array.isArray(actual) || !Array.isArray(expected)) {
      return `${path}: expected ${describe(expected)}, received ${describe(actual)}`;
    }
    if (actual.length !== expected.length) {
      return `${path}: expected length ${expected.length}, received ${actual.length}`;
    }
    for (let index = 0; index < expected.length; index += 1) {
      const nested = difference(actual[index], expected[index], `${path}[${index}]`);
      if (nested) return nested;
    }
    return null;
  }
  if (
    typeof actual === 'object' &&
    actual !== null &&
    typeof expected === 'object' &&
    expected !== null
  ) {
    const actualKeys = Object.keys(actual).sort();
    const expectedKeys = Object.keys(expected).sort();
    const keyDifference = difference(actualKeys, expectedKeys, `${path} keys`);
    if (keyDifference) return keyDifference;
    for (const key of expectedKeys) {
      const nested = difference(
        (actual as Record<string, unknown>)[key],
        (expected as Record<string, unknown>)[key],
        `${path}.${key}`,
      );
      if (nested) return nested;
    }
    return null;
  }
  if (!Object.is(actual, expected)) {
    return `${path}: expected ${describe(expected)}, received ${describe(actual)}`;
  }
  return null;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function assertEqual<T>(actual: T, expected: T, label: string): void {
  const diff = difference(actual, expected, label);
  if (diff) throw new Error(diff);
}

function assertSummaryShape(summary: unknown, label: string): void {
  assert(typeof summary === 'object' && summary !== null, `${label}: summary is not an object`);
  assertEqual(Object.keys(summary).sort(), SUMMARY_KEYS, `${label} keys`);
  assert(!('rawBytes' in summary), `${label}: summary must not include rawBytes`);
  assert(!('segments' in summary), `${label}: summary must not include segments`);
}

function assertActivityEqual(actual: Activity | null, expected: Activity, label: string): void {
  assert(actual !== null, `${label}: activity was not found`);
  assertEqual(actual.id, expected.id, `${label}.id`);
  assertEqual(actual.sha256, expected.sha256, `${label}.sha256`);
  assertEqual(actual.fileName, expected.fileName, `${label}.fileName`);
  assertEqual(actual.name, expected.name, `${label}.name`);
  assertEqual(actual.importedAtMs, expected.importedAtMs, `${label}.importedAtMs`);
  assertEqual(actual.timingMode, expected.timingMode, `${label}.timingMode`);
  assertEqual(actual.startedAtMs, expected.startedAtMs, `${label}.startedAtMs`);
  assertEqual(actual.durationMs, expected.durationMs, `${label}.durationMs`);
  assertEqual(actual.parserVersion, expected.parserVersion, `${label}.parserVersion`);
  assert(actual.rawBytes instanceof Uint8Array, `${label}.rawBytes is not a Uint8Array`);
  assertEqual(actual.rawBytes, expected.rawBytes, `${label}.rawBytes`);
  assertEqual(actual.segments, expected.segments, `${label}.segments`);
}

function compareActivities(
  left: { id: string; importedAtMs: number },
  right: { id: string; importedAtMs: number },
): number {
  if (left.importedAtMs !== right.importedAtMs) {
    return right.importedAtMs - left.importedAtMs;
  }
  return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

export async function runRepositoryContract(harness: RepositoryHarness): Promise<ContractReport> {
  const failures: string[] = [];
  let passed = 0;
  let openRepository: ActivityRepository | null = null;

  const open = async (): Promise<ActivityRepository> => {
    const repository = await harness.open();
    openRepository = repository;
    return repository;
  };

  const closeCurrent = async (): Promise<void> => {
    const repository = openRepository;
    openRepository = null;
    if (repository) {
      await repository.close();
    }
  };

  const closeAndReopen = async (): Promise<ActivityRepository> => {
    await closeCurrent();
    return open();
  };

  const fresh = async (): Promise<ActivityRepository> => {
    await closeCurrent();
    await harness.reset();
    return open();
  };

  const check = async (name: string, body: () => Promise<void>): Promise<void> => {
    try {
      await body();
      passed += 1;
    } catch (error) {
      failures.push(`${name}: ${errorMessage(error)}`);
    } finally {
      try {
        await closeCurrent();
      } catch (error) {
        failures.push(`${name} (cleanup): ${errorMessage(error)}`);
      }
    }
  };

  await check('insert and reopen preserve raw bytes, source segments and metadata', async () => {
    const repository = await fresh();
    const activity = await createRoundTripFixture();
    assertEqual(activity.id, await sha256Hex(activity.rawBytes), 'fixture identity');

    const inserted = await repository.insert(activity);
    assertEqual(inserted, { status: 'inserted', id: activity.id }, 'insert result');
    assertActivityEqual(await repository.get(activity.id), activity, 'before close');

    const reopened = await closeAndReopen();
    assertActivityEqual(await reopened.get(activity.id), activity, 'after reopen');

    const summaries = await reopened.list({ limit: 10, offset: 0 });
    assertEqual(summaries.length, 1, 'summary count');
    assertSummaryShape(summaries[0], 'summary[0]');
    assertEqual(summaries[0], summarize(activity), 'summary[0]');
  });

  await check('renamed duplicate keeps original metadata', async () => {
    const repository = await fresh();
    const activity = await createRoundTripFixture();
    await repository.insert(activity);

    const renamed: Activity = {
      ...activity,
      fileName: 'renamed-copy.gpx',
      name: 'Renamed copy',
      importedAtMs: activity.importedAtMs + 60_000,
    };
    assertEqual(
      await repository.insert(renamed),
      { status: 'duplicate', id: activity.id },
      'duplicate result',
    );

    const stored = await repository.get(activity.id);
    assertActivityEqual(stored, activity, 'stored activity after renamed duplicate');
    assertEqual((await repository.list({ limit: 10, offset: 0 })).length, 1, 'summary count');
  });

  await check('concurrent duplicate imports across connections settle as duplicate', async () => {
    const repository = await fresh();
    await repository.close();
    openRepository = null;

    const first = await harness.open();
    const second = await harness.open();
    let firstResult;
    let secondResult;
    try {
      const activity = await createRoundTripFixture();
      const duplicate: Activity = { ...activity, fileName: 'concurrent-copy.gpx' };
      [firstResult, secondResult] = await Promise.all([
        first.insert(activity),
        second.insert(duplicate),
      ]);
      assertEqual(firstResult.id, activity.id, 'first result id');
      assertEqual(secondResult.id, activity.id, 'second result id');
      assertEqual(
        [firstResult.status, secondResult.status].sort(),
        ['duplicate', 'inserted'],
        'concurrent statuses',
      );
    } finally {
      await first.close();
      await second.close();
    }

    const reopened = await open();
    const summaries = await reopened.list({ limit: 10, offset: 0 });
    assertEqual(summaries.length, 1, 'concurrent summary count');
    const winner = summaries[0];
    assert(winner !== undefined, 'concurrent winner missing');
    assertActivityEqual(await reopened.get(winner.id), await createRoundTripFixture(), 'winner');
  });

  await check('summary pagination is ordered and bounded', async () => {
    const repository = await fresh();
    const importedAtValues = [2_000, 1_000, 2_000, 3_000, 1_000, 3_000];
    const activities: Activity[] = [];
    for (let index = 0; index < importedAtValues.length; index += 1) {
      activities.push(
        await buildActivity({
          fileName: `pagination-${index}.gpx`,
          name: `Pagination ${index}`,
          importedAtMs: importedAtValues[index] ?? 0,
          rawBytes: Uint8Array.from([index, 0x47, 0x50, 0x58, index + 1]),
          segments: [[point(30 + index / 10, 120 + index / 10, 1_600_000_000_000 + index)]],
          timingMode: 'recorded',
          startedAtMs: 1_600_000_000_000 + index,
          durationMs: 0,
        }),
      );
    }
    for (const activity of activities) {
      assertEqual((await repository.insert(activity)).status, 'inserted', 'pagination insert');
    }

    const expected = [...activities].sort(compareActivities);
    const expectedPage = (limit: number, offset: number): ActivitySummary[] =>
      expected.slice(offset, offset + limit).map(summarize);

    const assertPage = async (limit: number, offset: number): Promise<void> => {
      const summaries = await repository.list({ limit, offset });
      summaries.forEach((summary, index) => {
        assertSummaryShape(summary, `summary[${offset + index}]`);
      });
      assertEqual(summaries, expectedPage(limit, offset), `list limit=${limit} offset=${offset}`);
    };

    await assertPage(100, 0);
    await assertPage(2, 0);
    await assertPage(2, 2);
    await assertPage(2, 4);
    await assertPage(2, 6);
    await assertPage(3, 1);
    await assertPage(0, 0);
    await assertPage(10, 10);
  });

  await check('delete removes all owned activity data', async () => {
    const repository = await fresh();
    const activity = await createRoundTripFixture();
    await repository.insert(activity);

    await repository.delete(activity.id);
    assertEqual(await repository.get(activity.id), null, 'get after delete');
    assertEqual(await repository.list({ limit: 10, offset: 0 }), [], 'list after delete');

    const reopened = await closeAndReopen();
    assertEqual(await reopened.get(activity.id), null, 'get after delete and reopen');
    assertEqual(await reopened.list({ limit: 10, offset: 0 }), [], 'list after delete and reopen');
    await reopened.delete('missing-activity');
  });

  await check('mid-transaction write failure rolls back and the repository recovers', async () => {
    const repository = await fresh();
    const activity = await createRoundTripFixture();

    harness.failNextWrite();
    let rejected = false;
    try {
      await repository.insert(activity);
    } catch {
      rejected = true;
    }
    assert(rejected, 'failure injection did not reject insert');
    assertEqual(await repository.get(activity.id), null, 'get after failed insert');
    assertEqual(await repository.list({ limit: 10, offset: 0 }), [], 'list after failed insert');

    const reopened = await closeAndReopen();
    assertEqual(await reopened.get(activity.id), null, 'get after failed insert and reopen');
    assertEqual(
      await reopened.list({ limit: 10, offset: 0 }),
      [],
      'list after failed insert and reopen',
    );

    assertEqual(
      await reopened.insert(activity),
      { status: 'inserted', id: activity.id },
      'retry result',
    );
    assertActivityEqual(await reopened.get(activity.id), activity, 'retry activity');
  });

  await check('legacy fixture migration preserves metadata, raw bytes and segments', async () => {
    await closeCurrent();
    await harness.seedLegacyDatabase();
    const repository = await open();
    const legacy = await createLegacyFixture();

    assertActivityEqual(await repository.get(legacy.id), legacy, 'migrated activity');
    const summaries = await repository.list({ limit: 10, offset: 0 });
    assertEqual(summaries.length, 1, 'migrated summary count');
    assertSummaryShape(summaries[0], 'migrated summary[0]');
    assertEqual(summaries[0], summarize(legacy), 'migrated summary');

    const reopened = await closeAndReopen();
    assertActivityEqual(await reopened.get(legacy.id), legacy, 'migrated activity after reopen');
  });

  return { passed, failures };
}
