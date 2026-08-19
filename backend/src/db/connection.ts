import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';
import { mkdirSync } from 'node:fs';

// Standardize database path inside data folder
const dataDir = process.env.DB_PATH 
  ? resolve(process.env.DB_PATH, '..')
  : resolve(__dirname, '../../data');

mkdirSync(dataDir, { recursive: true });

const dbPath = process.env.DB_PATH || resolve(dataDir, 'inbox.db');

export const db = new DatabaseSync(dbPath);

// Enable WAL mode and foreign key support
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  
  CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL CHECK (type IN ('note', 'url')),
    content TEXT NOT NULL,
    source_url TEXT,
    title TEXT,
    metadata TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS chunks (
    id TEXT PRIMARY KEY,
    item_id TEXT NOT NULL,
    content TEXT NOT NULL,
    embedding BLOB,
    chunk_index INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_chunks_item_id ON chunks(item_id);
  CREATE INDEX IF NOT EXISTS idx_items_created_at ON items(created_at DESC);
`);

export function getDb(): DatabaseSync {
  return db;
}

export function closeDb(): void {
  try {
    db.close();
  } catch {
    // Ignore already closed errors
  }
}