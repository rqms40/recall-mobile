import { getRandomValues } from 'expo-crypto';
import { File } from 'expo-file-system';
import { getItem, setItem, WHEN_UNLOCKED_THIS_DEVICE_ONLY } from 'expo-secure-store';
import { defaultDatabaseDirectory, deleteDatabaseSync, openDatabaseSync } from 'expo-sqlite';
import { Retrieval } from '../search/index';
import { privateDirectory } from './directory';
import { previewKey, readLibrary, schemaVersion } from './database';
import { databaseKey, importLibrary, protect, type Legacy } from './protection';

const vault = 'memories.db';
const keyId = 'recall.database.v1';
const keyOptions = {
  keychainService: 'Recall.PrivateDatabase',
  keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};
const preview = 'ExpoSQLiteStorage';
const previous = 'recall.db';
function exists(name: string) {
  return new File('file://' + defaultDatabaseDirectory, name).exists;
}
function legacyDatabase<T>(name: string, read: (db: ReturnType<typeof openDatabaseSync>) => T) {
  const db = openDatabaseSync(name, { useNewConnection: true });
  try {
    return read(db);
  } finally {
    db.closeSync();
  }
}
const legacy: Legacy = {
  read() {
    const row = exists(preview)
      ? legacyDatabase(preview, (db) =>
          db.getFirstSync<{ value: string }>('SELECT value FROM storage WHERE key=?', previewKey),
        )
      : null;
    if (row && typeof row.value !== 'string') throw Error('Unreadable preview');
    // Allow developers who used the intermediate relational builds to upgrade
    // without carrying their unencrypted search index into the new database.
    if (exists(previous)) {
      if (row) throw Error('Conflicting legacy libraries');
      const data = legacyDatabase(previous, (db) => {
        const v = db.getFirstSync<{ user_version: number }>('PRAGMA user_version')?.user_version;
        if (!v || v > schemaVersion) throw Error('Unknown legacy database');
        return readLibrary(db, v);
      });
      return { source: 'relational', data };
    }
    return row ? { source: 'preview', data: row.value } : null;
  },
  cleanup(source) {
    if (source === 'relational') {
      if (exists(previous)) deleteDatabaseSync(previous);
      return;
    }
    if (!exists(preview)) return;
    const empty = legacyDatabase(preview, (db) => {
      if (!db.getFirstSync('SELECT 1 FROM storage WHERE key<>? LIMIT 1', previewKey)) return true;
      db.execSync(
        'PRAGMA secure_delete=ON; PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode=DELETE;',
      );
      db.runSync('DELETE FROM storage WHERE key=?', previewKey);
      return false;
    });
    if (empty) deleteDatabaseSync(preview);
  },
};

export function openLibrary() {
  const folder = privateDirectory();
  // A metadata lookup can return "missing" for a protected file while locked.
  // Listing the directory throws on access failure, so no key gets rotated.
  const hasVault = folder.list().some((entry) => entry.name === vault);
  const key = databaseKey(hasVault, {
    read: () => getItem(keyId, keyOptions),
    write: (key) => setItem(keyId, key, keyOptions),
    random: () => getRandomValues(new Uint8Array(32)),
  });
  const path = decodeURIComponent(folder.uri.replace(/^file:\/\//, ''));
  const db = openDatabaseSync(vault, { useNewConnection: true }, path);
  try {
    protect(db, key);
    const library = importLibrary(db, legacy);
    return { db, library, search: new Retrieval(db) };
  } catch (error) {
    db.closeSync();
    throw error;
  }
}
