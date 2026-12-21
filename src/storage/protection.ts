import { migrate, readLibrary, type Database } from './database.ts';
import type { Library } from '../domain/memory.ts';

export type Keyring = { read(): string | null; write(key: string): void; random(): Uint8Array };
function requireKey(key: string | null): asserts key is string {
  if (!key || !/^[a-f0-9]{64}$/.test(key)) throw Error('Device key unavailable');
}

export function databaseKey(existing: boolean, keys: Keyring) {
  // Never replace the only key to an existing file, even on a temporary
  // Keychain/Keystore error. A reinstall with no file gets a fresh key.
  if (existing) {
    const key = keys.read();
    requireKey(key);
    return key;
  }
  const bytes = keys.random();
  const key = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  bytes.fill(0);
  requireKey(key);
  keys.write(key);
  if (keys.read() !== key) throw Error('Could not persist device key');
  return key;
}

export function protect(db: Database, key: string) {
  requireKey(key);
  const cipher = db.getFirstSync<{ cipher_version: string }>('PRAGMA cipher_version');
  // Stock SQLite ignores unknown PRAGMAs, so failure must be explicit.
  if (!cipher?.cipher_version) throw Error('Encrypted storage unavailable');
  try {
    db.execSync(`PRAGMA key = "x'${key}'"`);
    // Force the first encrypted read before a schema or legacy source is touched.
    db.getFirstSync('SELECT count(*) FROM sqlite_master');
    db.execSync(
      'PRAGMA cipher_memory_security=ON; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL;',
    );
  } catch {
    throw Error('Could not unlock encrypted storage');
  }
}

export type LegacySource = 'preview' | 'relational';
export type Legacy = {
  read(): { source: LegacySource; data: string | Library } | null;
  cleanup(source: LegacySource): void;
};

export function importLibrary(db: Database, legacy: Legacy) {
  migrate(db, () => {
    const existing = legacy.read();
    if (!existing) return null;
    // Written in the same transaction as the imported records. If the process
    // stops during cleanup, retry only that cleanup, never import twice.
    db.execSync('CREATE TABLE pending_cleanup (source TEXT NOT NULL)');
    db.runSync('INSERT INTO pending_cleanup VALUES (?)', existing.source);
    return existing.data;
  });
  const library = readLibrary(db);
  if (db.getFirstSync("SELECT 1 FROM sqlite_master WHERE name='pending_cleanup'")) {
    const target = db.getFirstSync<{ source: string }>(
      'SELECT source FROM pending_cleanup',
    )?.source;
    if (target !== 'preview' && target !== 'relational') throw Error('Invalid migration receipt');
    legacy.cleanup(target);
    db.execSync('DROP TABLE pending_cleanup');
  }
  return library;
}
