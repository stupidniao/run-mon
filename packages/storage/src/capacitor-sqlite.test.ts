import type { SQLiteDBConnection } from '@capacitor-community/sqlite';
import { describe, expect, it, vi } from 'vitest';

import { CapacitorSqliteDriver, createCapacitorSqliteRepository } from './capacitor-sqlite';
import {
  createCapacitorSqliteHarness,
  NATIVE_STORAGE_HARNESS_MARKER,
} from './capacitor-sqlite-harness';

function fakeConnection() {
  return {
    execute: vi.fn(async () => ({})),
    run: vi.fn(async () => ({ changes: { changes: 1 } })),
    query: vi.fn(async () => ({ values: [{ id: 'stored' }] })),
    beginTransaction: vi.fn(async () => ({})),
    commitTransaction: vi.fn(async () => ({})),
    rollbackTransaction: vi.fn(async () => ({})),
    close: vi.fn(async () => undefined),
  };
}

describe('Capacitor SQLite plugin boundary', () => {
  it('maps driver operations to explicit plugin calls without auto-committing', async () => {
    const connection = fakeConnection();
    const driver = new CapacitorSqliteDriver(connection as unknown as SQLiteDBConnection);

    await driver.exec('PRAGMA user_version = 2');
    expect(connection.execute).toHaveBeenCalledWith('PRAGMA user_version = 2', false);

    await driver.run('INSERT INTO activities (id) VALUES (?)', ['abc']);
    expect(connection.run).toHaveBeenCalledWith(
      'INSERT INTO activities (id) VALUES (?)',
      ['abc'],
      false,
    );

    const rows = await driver.query<{ id: string }>('SELECT id FROM activities');
    expect(connection.query).toHaveBeenCalledWith('SELECT id FROM activities', []);
    expect(rows).toEqual([{ id: 'stored' }]);

    await driver.begin();
    await driver.commit();
    await driver.rollback();
    expect(connection.beginTransaction).toHaveBeenCalledTimes(1);
    expect(connection.commitTransaction).toHaveBeenCalledTimes(1);
    expect(connection.rollbackTransaction).toHaveBeenCalledTimes(1);

    await driver.close();
    expect(connection.close).toHaveBeenCalledTimes(1);
  });

  it('refuses an empty database name before creating a plugin connection', async () => {
    await expect(createCapacitorSqliteRepository({ databaseName: '  ' })).rejects.toThrow(
      /databaseName must not be empty/,
    );
  });

  it('keeps the debug marker stable and refuses non-Android harness runs', async () => {
    expect(NATIVE_STORAGE_HARNESS_MARKER).toBe('RUNMON_NATIVE_STORAGE_HARNESS_V1');

    const harness = createCapacitorSqliteHarness({ databaseName: 'contract', platform: 'web' });
    await expect(harness.open()).rejects.toThrow(/requires Android/);
  });
});
