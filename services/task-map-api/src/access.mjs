import { DatabaseSync } from 'node:sqlite';
import { createAccessStore } from './access-store.mjs';

export function createAccess({ path = ':memory:', ...options }) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
  const transaction = (run) => {
    db.exec('BEGIN IMMEDIATE');
    try { const result = run(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  };
  return createAccessStore({ ...options, db, transaction });
}
