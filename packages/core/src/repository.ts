import type { Activity, ActivitySummary } from './activity';

export type InsertActivityResult = {
  status: 'inserted' | 'duplicate';
  id: string;
};

/**
 * Database-independent activity port shared by the Web (Dexie/IndexedDB) and
 * native (SQLite) adapters.
 *
 * `insert` is atomic: it either commits the activity together with its raw
 * bytes and normalized track, or leaves no partial activity behind. Duplicate
 * identity is the SHA-256 of the original bytes; re-importing the same bytes
 * under another file name returns `duplicate` without changing stored data.
 */
export interface ActivityRepository {
  insert(activity: Activity): Promise<InsertActivityResult>;
  /**
   * Returns summaries only, ordered by descending `importedAtMs` and then
   * ascending `id` for ties.
   */
  list(query: { limit: number; offset: number }): Promise<readonly ActivitySummary[]>;
  get(id: string): Promise<Activity | null>;
  /** Removes the activity, its raw bytes and all of its normalized track data. */
  delete(id: string): Promise<void>;
  close(): Promise<void>;
}
