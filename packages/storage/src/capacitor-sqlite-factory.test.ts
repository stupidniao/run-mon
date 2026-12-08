import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createConnection: vi.fn(),
  closeConnection: vi.fn(),
  retrieveConnection: vi.fn(),
}));

vi.mock('@capacitor-community/sqlite', () => {
  class SQLiteConnection {
    createConnection = mocks.createConnection;
    closeConnection = mocks.closeConnection;
    retrieveConnection = mocks.retrieveConnection;
  }

  return { CapacitorSQLite: {}, SQLiteConnection };
});

import { createCapacitorSqliteRepository } from './capacitor-sqlite';

type Deferred = {
  promise: Promise<void>;
  resolve: () => void;
  reject: (error: unknown) => void;
};

function deferred(): Deferred {
  let resolve: (() => void) | undefined;
  let reject: ((error: unknown) => void) | undefined;
  const promise = new Promise<void>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return {
    promise,
    resolve: () => resolve?.(),
    reject: (error: unknown) => reject?.(error),
  };
}

class FakeConnection {
  openCalls = 0;
  closeCalls = 0;
  execute = vi.fn(async (...args: unknown[]): Promise<unknown> => {
    void args;
    return { changes: { changes: 0 } };
  });
  run = vi.fn(async (...args: unknown[]): Promise<unknown> => {
    void args;
    return { changes: { changes: 1 } };
  });
  query = vi.fn(async (...args: unknown[]): Promise<unknown> => {
    void args;
    return { values: [] };
  });
  beginTransaction = vi.fn(async () => ({}));
  commitTransaction = vi.fn(async () => ({}));
  rollbackTransaction = vi.fn(async () => ({}));
  readonly #gate: Promise<void>;

  constructor(gate: Promise<void>) {
    this.#gate = gate;
  }

  async open(): Promise<void> {
    this.openCalls += 1;
    await this.#gate;
  }

  async close(): Promise<void> {
    this.closeCalls += 1;
  }
}

beforeEach(() => {
  mocks.createConnection.mockReset();
  mocks.closeConnection.mockReset();
  mocks.retrieveConnection.mockReset();
  mocks.closeConnection.mockResolvedValue(undefined);
  mocks.retrieveConnection.mockRejectedValue(new Error('not found'));
});

describe('Capacitor SQLite connection initialization', () => {
  it('deduplicates concurrent repository factory creation for one database', async () => {
    const gate = deferred();
    const connection = new FakeConnection(gate.promise);
    mocks.createConnection.mockResolvedValue(connection);

    const first = createCapacitorSqliteRepository({ databaseName: 'factory-race' });
    const second = createCapacitorSqliteRepository({ databaseName: 'factory-race' });

    await vi.waitFor(() => {
      expect(mocks.createConnection).toHaveBeenCalledTimes(1);
    });
    expect(connection.openCalls).toBe(1);

    gate.resolve();
    const [firstRepository, secondRepository] = await Promise.all([first, second]);
    expect(mocks.createConnection).toHaveBeenCalledTimes(1);
    expect(connection.openCalls).toBe(1);

    await firstRepository.close();
    expect(connection.closeCalls).toBe(0);
    await secondRepository.close();
    expect(connection.closeCalls).toBe(1);
    expect(mocks.closeConnection).toHaveBeenCalledWith('factory-race', false);
  });

  it('clears failed pending initialization so a later factory call can retry', async () => {
    const failingGate = deferred();
    const failingConnection = new FakeConnection(failingGate.promise);
    mocks.createConnection.mockResolvedValueOnce(failingConnection);

    const first = createCapacitorSqliteRepository({ databaseName: 'factory-retry' });
    const second = createCapacitorSqliteRepository({ databaseName: 'factory-retry' });
    await vi.waitFor(() => {
      expect(mocks.createConnection).toHaveBeenCalledTimes(1);
    });

    failingGate.reject(new Error('open failed'));
    await expect(first).rejects.toThrow('open failed');
    await expect(second).rejects.toThrow('open failed');

    const retryGate = deferred();
    retryGate.resolve();
    const retryConnection = new FakeConnection(retryGate.promise);
    mocks.createConnection.mockResolvedValueOnce(retryConnection);
    const repository = await createCapacitorSqliteRepository({ databaseName: 'factory-retry' });

    expect(mocks.createConnection).toHaveBeenCalledTimes(2);
    expect(retryConnection.openCalls).toBe(1);
    await repository.close();
    expect(retryConnection.closeCalls).toBe(1);
  });
});
