export const BUNDLED_QURAN_DB_FILENAME = 'quran_v1.db';

/**
 * Metro asset reference for the bundled read-only Qur'an SQLite database.
 * Kept isolated so unit tests running on Node can inject a `node:sqlite` driver instead.
 */
export function getBundledQuranDbAssetId(): number {
  return require('../../assets/db/quran_v1.db') as number;
}
