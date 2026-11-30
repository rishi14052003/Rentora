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

export function transaction<T>(operation: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const value = operation();
    db.exec('COMMIT');
    return value;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
transaction(() =>
  db.exec(`
  CREATE TABLE IF NOT EXISTS leases (
    id INTEGER PRIMARY KEY, unit_id INTEGER NOT NULL REFERENCES units(id),
    tenant TEXT NOT NULL, start TEXT NOT NULL, end TEXT, imported INTEGER NOT NULL DEFAULT 0
  );
  CREATE UNIQUE INDEX IF NOT EXISTS active_lease ON leases(unit_id) WHERE end IS NULL;
  CREATE TABLE IF NOT EXISTS lease_rates (
    lease_id INTEGER NOT NULL REFERENCES leases(id), start TEXT NOT NULL, rent INTEGER NOT NULL,
    PRIMARY KEY(lease_id,start)
  );
  INSERT INTO leases(unit_id,tenant,start,imported)
    SELECT id,tenant,date('now'),1 FROM units u WHERE tenant<>'' AND NOT EXISTS
    (SELECT 1 FROM leases l WHERE l.unit_id=u.id);
  INSERT INTO lease_rates SELECT l.id,l.start,u.rent FROM leases l JOIN units u ON u.id=l.unit_id
    WHERE NOT EXISTS (SELECT 1 FROM lease_rates r WHERE r.lease_id=l.id);
`),
);

db.exec(`CREATE TABLE IF NOT EXISTS repairs (
  id INTEGER PRIMARY KEY, unit_id INTEGER NOT NULL REFERENCES units(id),
  title TEXT NOT NULL, assignee TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'Reported',
  created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, request_key TEXT NOT NULL, UNIQUE(unit_id,request_key)
);`);

db.exec(`CREATE TABLE IF NOT EXISTS payments(
 id INTEGER PRIMARY KEY, lease_id INTEGER NOT NULL REFERENCES leases(id),
 month TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0), received TEXT NOT NULL,
 request_key TEXT NOT NULL, UNIQUE(lease_id,request_key)
);
CREATE INDEX IF NOT EXISTS payment_period ON payments(month,lease_id);`);
