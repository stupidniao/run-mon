import type { SQLiteDBConnection } from '@capacitor-community/sqlite';
import { describe, expect, it, vi } from 'vitest';

import { CapacitorSqliteDriver, createCapacitorSqliteRepository } from './capacitor-sqlite';
import {
  createCapacitorSqliteHarness,
  NATIVE_STORAGE_HARNESS_MARKER,
} from './capacitor-sqlite-harness';
import { createRoundTripFixture } from './repository.contract';
import { createSqliteActivityRepository, ensureSqliteSchema } from './sqlite-repository';

function fakeConnection() {
  return {
    execute: vi.fn(async (...args: unknown[]): Promise<unknown> => {
      void args;
      return { changes: { changes: 0 } };
    }),
    run: vi.fn(async (...args: unknown[]): Promise<unknown> => {
      void args;
      return { changes: { changes: 1 } };
    }),
    query: vi.fn(async (...args: unknown[]): Promise<unknown> => {
      void args;
      return { values: [{ id: 'stored' }] };
    }),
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

describe('Capacitor SQLite failure result shapes', () => {
  it('throws execute failure messages and -1 changes instead of treating them as success', async () => {
    const connection = fakeConnection();
    const driver = new CapacitorSqliteDriver(connection as unknown as SQLiteDBConnection);
    connection.execute.mockResolvedValueOnce({
      changes: { changes: -1 },
      message: 'Execute: disk I/O error',
    });

    await expect(driver.exec('CREATE TABLE broken (id TEXT)')).rejects.toThrow(
      'Execute: disk I/O error',
    );

    connection.execute.mockResolvedValueOnce({ changes: { changes: -1 } });
    await expect(driver.exec('CREATE TABLE broken (id TEXT)')).rejects.toThrow(
      /execute failed.*changes=-1/i,
    );

    connection.execute.mockRejectedValueOnce('Execute: raw string failure');
    await expect(driver.exec('CREATE TABLE broken (id TEXT)')).rejects.toThrow(
      'Execute: raw string failure',
    );
  });

  it('throws run failure messages and -1 changes while returning valid change counts', async () => {
    const connection = fakeConnection();
    const driver = new CapacitorSqliteDriver(connection as unknown as SQLiteDBConnection);
    connection.run.mockResolvedValueOnce({
      changes: { changes: -1 },
      message: 'Run: database or disk is full',
    });
    await expect(driver.run('INSERT INTO activities (id) VALUES (?)', ['a'])).rejects.toThrow(
      'Run: database or disk is full',
    );

    connection.run.mockResolvedValueOnce({ changes: { changes: -1 } });
    await expect(driver.run('INSERT INTO activities (id) VALUES (?)', ['a'])).rejects.toThrow(
      /run failed.*changes=-1/i,
    );

    connection.run.mockResolvedValueOnce({ changes: { changes: 0 } });
    await expect(driver.run('DELETE FROM activities WHERE id = ?', ['a'])).resolves.toEqual({
      changes: 0,
    });

    connection.run.mockResolvedValueOnce({ changes: 2 });
    await expect(driver.run('UPDATE activities SET name = ?', ['b'])).resolves.toEqual({
      changes: 2,
    });
  });

  it('throws query failure messages instead of returning an empty result', async () => {
    const connection = fakeConnection();
    const driver = new CapacitorSqliteDriver(connection as unknown as SQLiteDBConnection);
    connection.query.mockResolvedValueOnce({
      values: [],
      message: 'Query: no such table: activities',
    });

    await expect(driver.query('SELECT * FROM activities')).rejects.toThrow(
      'Query: no such table: activities',
    );

    connection.query.mockResolvedValueOnce({});
    await expect(driver.query('SELECT * FROM activities')).rejects.toThrow(
      /query failed.*values array/i,
    );

    connection.query.mockResolvedValueOnce(undefined);
    await expect(driver.query('SELECT * FROM activities')).rejects.toThrow(
      /query failed.*invalid result/i,
    );

    connection.query.mockResolvedValueOnce({ values: [] });
    await expect(driver.query('SELECT * FROM activities')).resolves.toEqual([]);
  });

  it('throws execute failure shapes before a repository can insert or commit', async () => {
    const connection = fakeConnection();
    const driver = new CapacitorSqliteDriver(connection as unknown as SQLiteDBConnection);
    connection.query.mockResolvedValue({ values: [] });
    connection.run.mockImplementation(async (statement: unknown) => {
      if (String(statement).startsWith('INSERT INTO raw_files')) {
        return { changes: { changes: -1 }, message: 'Run: database or disk is full' };
      }
      return { changes: { changes: 1 } };
    });
    const repository = createSqliteActivityRepository({
      databaseName: 'driver-rollback',
      driver,
    });
    const activity = await createRoundTripFixture();

    await expect(repository.insert(activity)).rejects.toThrow('Run: database or disk is full');
    expect(connection.rollbackTransaction).toHaveBeenCalledTimes(1);
    expect(connection.commitTransaction).not.toHaveBeenCalled();
    expect(
      connection.run.mock.calls.some(([statement]) =>
        String(statement).includes('INSERT INTO activities'),
      ),
    ).toBe(false);
  });

  it('throws a failed commit and rolls back instead of reporting an insert', async () => {
    const connection = fakeConnection();
    const driver = new CapacitorSqliteDriver(connection as unknown as SQLiteDBConnection);
    connection.query.mockResolvedValue({ values: [] });
    connection.commitTransaction.mockResolvedValueOnce({
      changes: { changes: -1 },
      message: 'CommitTransaction: database or disk is full',
    });
    const repository = createSqliteActivityRepository({
      databaseName: 'driver-commit-rollback',
      driver,
    });
    const activity = await createRoundTripFixture();

    await expect(repository.insert(activity)).rejects.toThrow(
      'CommitTransaction: database or disk is full',
    );
    expect(connection.commitTransaction).toHaveBeenCalledTimes(1);
    expect(connection.rollbackTransaction).toHaveBeenCalledTimes(1);
  });

  it('rolls back schema creation when execute reports a failure', async () => {
    const connection = fakeConnection();
    const driver = new CapacitorSqliteDriver(connection as unknown as SQLiteDBConnection);
    connection.query.mockResolvedValue({ values: [] });
    connection.execute.mockResolvedValue({
      changes: { changes: -1 },
      message: 'Execute: schema creation failed',
    });

    await expect(ensureSqliteSchema(driver)).rejects.toThrow('Execute: schema creation failed');
    expect(connection.beginTransaction).toHaveBeenCalledTimes(1);
    expect(connection.rollbackTransaction).toHaveBeenCalledTimes(1);
    expect(connection.commitTransaction).not.toHaveBeenCalled();
  });
});
