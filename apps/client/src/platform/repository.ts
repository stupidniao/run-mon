import { Capacitor } from '@capacitor/core';
import type { ActivityRepository } from '@runmon/core';
import { createDexieRepository } from '@runmon/storage';

export type StorageTarget = 'web' | 'native';

export type PlatformRepositoryOptions = {
  databaseName: string;
  /** Injectable for tests; defaults to the live Capacitor platform. */
  platform?: string;
  /** Injectable for tests; defaults to the compiled Vite target. */
  target?: StorageTarget | undefined;
};

function compiledTarget(): StorageTarget | undefined {
  const value = import.meta.env.VITE_STORAGE_TARGET;
  return value === 'web' || value === 'native' ? value : undefined;
}

/**
 * Selects the platform repository without a silent fallback:
 *
 * - Web builds always use Dexie/IndexedDB.
 * - Android native builds use the Capacitor SQLite plugin and require an
 *   explicit `VITE_STORAGE_TARGET=native` bundle. A Web bundle running on
 *   Android, or an iOS/unsupported platform, throws rather than committing to
 *   a different durability model.
 */
export async function createPlatformRepository(
  options: PlatformRepositoryOptions,
): Promise<ActivityRepository> {
  if (options.databaseName.trim() === '') {
    throw new TypeError('databaseName must not be empty');
  }

  const platform = options.platform ?? Capacitor.getPlatform();
  const target = options.target ?? compiledTarget();

  if (platform === 'web') {
    if (target === 'native') {
      throw new Error(
        'Refusing to open the native SQLite repository in a Web runtime; build with the Web storage target for Dexie',
      );
    }
    return createDexieRepository({ databaseName: options.databaseName });
  }

  if (platform === 'android') {
    if (target !== 'native') {
      throw new Error(
        'Android requires the native SQLite repository. Rebuild with VITE_STORAGE_TARGET=native; refusing to fall back to Web storage',
      );
    }
    const { createCapacitorSqliteRepository } = await import('@runmon/storage/native');
    return createCapacitorSqliteRepository({ databaseName: options.databaseName });
  }

  throw new Error(
    `No activity repository is configured for platform "${platform}"; only Web and Android are supported`,
  );
}
