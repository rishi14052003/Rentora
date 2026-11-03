import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const file =
  process.env.RENTORA_DB || resolve(__dirname, '../../data/rentora.sqlite');
if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
export const db = new DatabaseSync(file);
db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL, recovery TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS properties (
    id INTEGER PRIMARY KEY, owner_id INTEGER REFERENCES users(id), name TEXT NOT NULL, address TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS units (
    id INTEGER PRIMARY KEY, property_id INTEGER NOT NULL REFERENCES properties(id), label TEXT NOT NULL COLLATE NOCASE,
    floor INTEGER NOT NULL, tenant TEXT NOT NULL, rent INTEGER NOT NULL, UNIQUE(property_id, label)
  );
`);

// A NULL owner identifies the public, read-only example portfolio.
db.exec('BEGIN IMMEDIATE');
try {
  if (
    !db
      .prepare('SELECT id FROM properties WHERE owner_id IS NULL LIMIT 1')
      .get()
  ) {
    const property = db.prepare(
      'INSERT INTO properties (name,address) VALUES (?,?)',
    );
    const unit = db.prepare(
      'INSERT INTO units (property_id,label,floor,tenant,rent) VALUES (?,?,?,?,?)',
    );
    const alder = property.run(
      'Alder House',
      '14 Alder Lane, Portland',
    ).lastInsertRowid;
    const birch = property.run(
      'Birch Court',
      '82 Birch Street, Portland',
    ).lastInsertRowid;
    for (const [id, floors, baseRent] of [
      [alder, 3, 149000],
      [birch, 2, 132000],
    ] as const) {
      for (let floor = 1; floor <= floors; floor++) {
        for (let door = 1; door <= 3; door++) {
          const tenant = ['Riley Brooks', 'Alex Reed', '', 'Jamie Cole'][
            (floor + door) % 4
          ];
          unit.run(
            id,
            String(floor * 100 + door),
            floor,
            tenant,
            baseRent + door * 5000,
          );
        }
      }
    }
  }
  db.exec('COMMIT');
} catch (error) {
  db.exec('ROLLBACK');
  throw error;
}
