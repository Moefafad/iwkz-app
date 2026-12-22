import * as SQLite from 'expo-sqlite';

import { BUNDLED_QURAN_DB_FILENAME, getBundledQuranDbAssetId } from './quranAsset';
import { settingsStorage } from './storage';

export const QURAN_DB_SCHEMA_VERSION = 2;
export const QURAN_DB_FILENAME = `quran_v${QURAN_DB_SCHEMA_VERSION}.db`;
export const USER_DB_SCHEMA_VERSION = 2;
export const USER_DB_FILENAME = 'user.db';
export const EXPECTED_SURAH_COUNT = 114;
export const EXPECTED_AYAH_COUNT = 6236;
export const ACTIVE_QURAN_DB_KEY = 'iwkz-quran-active-db';

export type SqlBindValue = string | number | null;

export interface SqlRunResult {
  changes: number;
  lastInsertRowId: number;
}

export interface SqlDatabase {
  execAsync(source: string): Promise<void>;
  getAllAsync<T>(source: string, params?: SqlBindValue[]): Promise<T[]>;
  getFirstAsync<T>(source: string, params?: SqlBindValue[]): Promise<T | null>;
  runAsync(source: string, params?: SqlBindValue[]): Promise<SqlRunResult>;
  closeAsync(): Promise<void>;
}

export interface SqliteAssetSource {
  assetId: number;
  forceOverwrite?: boolean;
}

export interface SqliteDriver {
  importDatabaseFromAssetAsync(
    databaseName: string,
    assetSource: SqliteAssetSource,
    directory?: string,
  ): Promise<void>;
  openDatabaseAsync(databaseName: string, directory?: string): Promise<SqlDatabase>;
  deleteDatabaseAsync(databaseName: string, directory?: string): Promise<void>;
}

export interface KeyValueStore {
  getString(key: string): string | undefined;
  set(key: string, value: string): void;
}

export interface QuranDatabaseManagerOptions {
  driver: SqliteDriver;
  storage: KeyValueStore;
  getAssetId: () => number;
  schemaVersion?: number;
  databaseFilename?: string;
  userDatabaseFilename?: string;
  directory?: string;
}

const expoSqliteDriver: SqliteDriver = {
  importDatabaseFromAssetAsync: (databaseName, assetSource, directory) =>
    SQLite.importDatabaseFromAssetAsync(databaseName, assetSource, directory),
  openDatabaseAsync: async (databaseName, directory) => {
    const db = await SQLite.openDatabaseAsync(databaseName, undefined, directory);
    return {
      execAsync: (source) => db.execAsync(source),
      getAllAsync: <T>(source: string, params?: SqlBindValue[]) =>
        params && params.length > 0
          ? db.getAllAsync<T>(source, params)
          : db.getAllAsync<T>(source),
      getFirstAsync: <T>(source: string, params?: SqlBindValue[]) =>
        params && params.length > 0
          ? db.getFirstAsync<T>(source, params)
          : db.getFirstAsync<T>(source),
      runAsync: (source, params) =>
        params && params.length > 0 ? db.runAsync(source, params) : db.runAsync(source),
      closeAsync: () => db.closeAsync(),
    };
  },
  deleteDatabaseAsync: (databaseName, directory) =>
    SQLite.deleteDatabaseAsync(databaseName, directory),
};

async function validateQuranDatabase(
  db: SqlDatabase,
  expectedSchemaVersion: number,
): Promise<void> {
  const versionRow = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM meta WHERE key = 'schema_version'",
  );
  if (!versionRow || versionRow.value !== String(expectedSchemaVersion)) {
    throw new Error(
      `Invalid quran DB schema_version: expected ${expectedSchemaVersion}, got ${versionRow?.value ?? 'missing'}`,
    );
  }

  const surahRow = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM surahs',
  );
  if (!surahRow || surahRow.count !== EXPECTED_SURAH_COUNT) {
    throw new Error(
      `Invalid quran DB surah count: expected ${EXPECTED_SURAH_COUNT}, got ${surahRow?.count ?? 'missing'}`,
    );
  }

  const ayahRow = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM ayahs',
  );
  if (!ayahRow || ayahRow.count !== EXPECTED_AYAH_COUNT) {
    throw new Error(
      `Invalid quran DB ayah count: expected ${EXPECTED_AYAH_COUNT}, got ${ayahRow?.count ?? 'missing'}`,
    );
  }
  if (expectedSchemaVersion >= 2) {
    for (const table of ['topics', 'topic_ayahs']) {
      const row = await db.getFirstAsync<{ count: number }>(`SELECT COUNT(*) AS count FROM ${table}`);
      if (!row || row.count <= 0) {
        throw new Error(`Invalid quran DB: ${table} is empty`);
      }
    }
  }
}

async function safeClose(db: SqlDatabase | null): Promise<void> {
  if (!db) return;
  try {
    await db.closeAsync();
  } catch {
    // Ignore close errors while tearing down failed/stale handles.
  }
}

export class QuranDatabaseManager {
  private readonly driver: SqliteDriver;
  private readonly storage: KeyValueStore;
  private readonly getAssetId: () => number;
  private readonly schemaVersion: number;
  private readonly databaseFilename: string;
  private readonly userDatabaseFilename: string;
  private readonly directory?: string;

  private quranDbPromise: Promise<SqlDatabase> | null = null;
  private userDbPromise: Promise<SqlDatabase> | null = null;
  private quranDb: SqlDatabase | null = null;
  private userDb: SqlDatabase | null = null;

  constructor(options: QuranDatabaseManagerOptions) {
    this.driver = options.driver;
    this.storage = options.storage;
    this.getAssetId = options.getAssetId;
    this.schemaVersion = options.schemaVersion ?? QURAN_DB_SCHEMA_VERSION;
    this.databaseFilename =
      options.databaseFilename ?? `quran_v${this.schemaVersion}.db`;
    this.userDatabaseFilename = options.userDatabaseFilename ?? USER_DB_FILENAME;
    this.directory = options.directory;
  }

  async getQuranDatabase(): Promise<SqlDatabase> {
    if (!this.quranDbPromise) {
      this.quranDbPromise = this.openAndValidateQuranDatabase().catch((err) => {
        this.quranDbPromise = null;
        this.quranDb = null;
        throw err;
      });
    }
    return this.quranDbPromise;
  }

  async getUserDatabase(): Promise<SqlDatabase> {
    if (!this.userDbPromise) {
      this.userDbPromise = this.openAndMigrateUserDatabase().catch((err) => {
        this.userDbPromise = null;
        this.userDb = null;
        throw err;
      });
    }
    return this.userDbPromise;
  }

  async closeAll(): Promise<void> {
    const quran = this.quranDb;
    const user = this.userDb;
    this.quranDb = null;
    this.userDb = null;
    this.quranDbPromise = null;
    this.userDbPromise = null;
    await Promise.all([safeClose(quran), safeClose(user)]);
  }

  private async importOpenAndValidate(forceOverwrite: boolean): Promise<SqlDatabase> {
    const assetId = this.getAssetId();
    await this.driver.importDatabaseFromAssetAsync(
      this.databaseFilename,
      { assetId, forceOverwrite },
      this.directory,
    );
    const db = await this.driver.openDatabaseAsync(this.databaseFilename, this.directory);
    try {
      await db.execAsync('PRAGMA query_only = ON;');
      await validateQuranDatabase(db, this.schemaVersion);
      return db;
    } catch (err) {
      await safeClose(db);
      throw err;
    }
  }

  private async cleanupObsoleteQuranDatabases(): Promise<void> {
    const candidates = new Set<string>();
    const previousActive = this.storage.getString(ACTIVE_QURAN_DB_KEY);
    if (
      previousActive &&
      /^quran_v\d+\.db$/.test(previousActive) &&
      previousActive !== this.databaseFilename
    ) {
      candidates.add(previousActive);
    }
    for (let v = 1; v < this.schemaVersion; v += 1) {
      const legacyName = `quran_v${v}.db`;
      if (legacyName !== this.databaseFilename) {
        candidates.add(legacyName);
      }
    }

    for (const filename of candidates) {
      try {
        await this.driver.deleteDatabaseAsync(filename, this.directory);
      } catch {
        // Ignore missing or already-removed obsolete database files.
      }
    }
  }

  private async openAndValidateQuranDatabase(): Promise<SqlDatabase> {
    let db: SqlDatabase;
    try {
      db = await this.importOpenAndValidate(false);
    } catch {
      // Retry once with forceOverwrite in case a prior copy was interrupted or corrupted.
      db = await this.importOpenAndValidate(true);
    }

    // Only delete older quran_v*.db files AFTER the new database is fully validated.
    await this.cleanupObsoleteQuranDatabases();
    this.storage.set(ACTIVE_QURAN_DB_KEY, this.databaseFilename);
    this.quranDb = db;
    return db;
  }

  private async openAndMigrateUserDatabase(): Promise<SqlDatabase> {
    const db = await this.driver.openDatabaseAsync(
      this.userDatabaseFilename,
      this.directory,
    );
    try {
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        PRAGMA foreign_keys = ON;

        CREATE TABLE IF NOT EXISTS bookmarks (
          surah_id INTEGER NOT NULL,
          ayah_number INTEGER NOT NULL,
          created_at INTEGER NOT NULL,
          PRIMARY KEY (surah_id, ayah_number)
        );

        CREATE TABLE IF NOT EXISTS reading_progress (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          surah_id INTEGER NOT NULL,
          ayah_number INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
      `);
      await db.execAsync('BEGIN IMMEDIATE;');
      try {
        const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
        if ((version?.user_version ?? 0) < USER_DB_SCHEMA_VERSION) {
          const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(bookmarks)');
          if (!columns.some(({ name }) => name === 'note')) {
            await db.execAsync('ALTER TABLE bookmarks ADD COLUMN note TEXT;');
          }

          await db.execAsync(`
            CREATE TABLE IF NOT EXISTS quran_reading_logs (
              date_key TEXT NOT NULL,
              page_number INTEGER NOT NULL CHECK (page_number BETWEEN 1 AND 604),
              logged_at INTEGER NOT NULL,
              PRIMARY KEY (date_key, page_number)
            );
            CREATE INDEX IF NOT EXISTS idx_quran_reading_logs_date ON quran_reading_logs (date_key);

            CREATE TABLE IF NOT EXISTS quran_daily_goals (
              date_key TEXT PRIMARY KEY,
              page_goal INTEGER NOT NULL CHECK (page_goal IN (1, 2, 4, 10, 20)),
              updated_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS quran_streak_pauses (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              start_date TEXT NOT NULL,
              end_date TEXT NULL,
              created_at INTEGER NOT NULL
            );

            PRAGMA user_version = ${USER_DB_SCHEMA_VERSION};
          `);
        }
        await db.execAsync('COMMIT;');
      } catch (error) {
        await db.execAsync('ROLLBACK;');
        throw error;
      }
      this.userDb = db;
      return db;
    } catch (err) {
      await safeClose(db);
      throw err;
    }
  }
}

if (QURAN_DB_FILENAME !== BUNDLED_QURAN_DB_FILENAME) {
  throw new Error(
    `Bundled Qur'an DB mismatch: schema filename is ${QURAN_DB_FILENAME}, Metro asset is ${BUNDLED_QURAN_DB_FILENAME}`,
  );
}

const defaultManager = new QuranDatabaseManager({
  driver: expoSqliteDriver,
  storage: settingsStorage,
  getAssetId: getBundledQuranDbAssetId,
  schemaVersion: QURAN_DB_SCHEMA_VERSION,
  databaseFilename: QURAN_DB_FILENAME,
  userDatabaseFilename: USER_DB_FILENAME,
});

export function getQuranDatabase(): Promise<SqlDatabase> {
  return defaultManager.getQuranDatabase();
}

export function getUserDatabase(): Promise<SqlDatabase> {
  return defaultManager.getUserDatabase();
}

export function closeAllDatabases(): Promise<void> {
  return defaultManager.closeAll();
}
