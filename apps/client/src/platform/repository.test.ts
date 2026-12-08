import type { ActivityRepository } from '@runmon/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createDexieRepository: vi.fn(),
  createCapacitorSqliteRepository: vi.fn(),
  getPlatform: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: mocks.getPlatform },
}));

vi.mock('@runmon/storage', () => ({
  createDexieRepository: mocks.createDexieRepository,
}));

vi.mock('@runmon/storage/native', () => ({
  createCapacitorSqliteRepository: mocks.createCapacitorSqliteRepository,
}));

import { createPlatformRepository } from './repository';

function repository(name: string): ActivityRepository {
  return { name } as unknown as ActivityRepository;
}

beforeEach(() => {
  mocks.createDexieRepository.mockReset();
  mocks.createCapacitorSqliteRepository.mockReset();
  mocks.getPlatform.mockReset();
  mocks.createDexieRepository.mockResolvedValue(repository('dexie'));
  mocks.createCapacitorSqliteRepository.mockResolvedValue(repository('sqlite'));
});

describe('createPlatformRepository', () => {
  it('selects Dexie for the Web platform without loading native SQLite', async () => {
    const selected = await createPlatformRepository({
      databaseName: 'runmon',
      platform: 'web',
      target: 'web',
    });

    expect(selected).toBe(await mocks.createDexieRepository.mock.results[0]?.value);
    expect(mocks.createDexieRepository).toHaveBeenCalledWith({ databaseName: 'runmon' });
    expect(mocks.createCapacitorSqliteRepository).not.toHaveBeenCalled();
  });

  it('selects the Capacitor SQLite plugin on Android native builds', async () => {
    const selected = await createPlatformRepository({
      databaseName: 'runmon',
      platform: 'android',
      target: 'native',
    });

    expect(selected).toBe(await mocks.createCapacitorSqliteRepository.mock.results[0]?.value);
    expect(mocks.createCapacitorSqliteRepository).toHaveBeenCalledWith({ databaseName: 'runmon' });
    expect(mocks.createDexieRepository).not.toHaveBeenCalled();
  });

  it('refuses to fall back when an Android build is not explicitly native', async () => {
    await expect(
      createPlatformRepository({ databaseName: 'runmon', platform: 'android', target: 'web' }),
    ).rejects.toThrow(/refusing to fall back to Web storage/i);
    await expect(
      createPlatformRepository({ databaseName: 'runmon', platform: 'android' }),
    ).rejects.toThrow(/VITE_STORAGE_TARGET=native/i);

    expect(mocks.createDexieRepository).not.toHaveBeenCalled();
    expect(mocks.createCapacitorSqliteRepository).not.toHaveBeenCalled();
  });

  it('refuses a native-target bundle in a Web runtime', async () => {
    await expect(
      createPlatformRepository({ databaseName: 'runmon', platform: 'web', target: 'native' }),
    ).rejects.toThrow(/Refusing to open the native SQLite repository in a Web runtime/i);

    expect(mocks.createDexieRepository).not.toHaveBeenCalled();
    expect(mocks.createCapacitorSqliteRepository).not.toHaveBeenCalled();
  });

  it('rejects unsupported platforms instead of silently choosing a store', async () => {
    await expect(
      createPlatformRepository({ databaseName: 'runmon', platform: 'ios' }),
    ).rejects.toThrow(/only Web and Android are supported/i);

    expect(mocks.createDexieRepository).not.toHaveBeenCalled();
    expect(mocks.createCapacitorSqliteRepository).not.toHaveBeenCalled();
  });

  it('uses the live Capacitor platform when no override is supplied', async () => {
    mocks.getPlatform.mockReturnValue('web');

    await createPlatformRepository({ databaseName: 'runmon', target: 'web' });

    expect(mocks.getPlatform).toHaveBeenCalled();
    expect(mocks.createDexieRepository).toHaveBeenCalled();
  });

  it('rejects an empty database name', async () => {
    await expect(
      createPlatformRepository({ databaseName: '  ', platform: 'web', target: 'web' }),
    ).rejects.toThrow(/databaseName must not be empty/i);
  });
});
