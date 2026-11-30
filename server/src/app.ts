import { ledger, recordPayment } from './ledger';
import { writeUnit, today } from './leases';
import express, {
  type Request,
  type Response,
  type NextFunction,
} from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'node:crypto';
import { db } from './config/db';

export const app = express();
app.use(helmet(), express.json({ limit: '16kb' }), cookieParser());
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (req.method === 'POST' && !req.is('application/json')) {
    res.status(415).json({ error: 'Send a JSON request.' });
    return;
  }
  next();
});

const cookie = 'rentora_session';
const sessionMs = 7 * 24 * 60 * 60 * 1000;
const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
};
const hash = (value: string) =>
  createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(32).toString('hex');
const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const passwordOK = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length >= 10 &&
  Buffer.byteLength(value) <= 72;
type User = { id: number; email: string };
function current(req: Request): User | undefined {
  return db
    .prepare(
      'SELECT u.id,u.email FROM users u JOIN sessions s ON u.id=s.user_id WHERE s.token=? AND s.expires>?',
    )
    .get(hash(str(req.cookies[cookie])), Date.now()) as User | undefined;
}
function signIn(req: Request, res: Response, user: User) {
  db.prepare('DELETE FROM sessions WHERE token=? OR expires<=?').run(
    hash(str(req.cookies[cookie])),
    Date.now(),
  );
  const secret = token();
  db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(
    hash(secret),
    user.id,
    Date.now() + sessionMs,
  );
  res.cookie(cookie, secret, { ...cookieOptions, maxAge: sessionMs });
}
const attempts = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  message: { error: 'Too many attempts. Try again later.' },
});
app.get('/api/session', (req, res) => {
  res.json(current(req) ?? null);
});
app.post('/api/register', attempts, async (req, res) => {
  const email = str(req.body?.email).toLowerCase(),
    password = req.body?.password;
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    !passwordOK(password)
  ) {
    res.status(400).json({
      error:
        'Enter a valid email and a password of at least 10 characters (72 bytes maximum).',
    });
    return;
  }
  const recovery = token(),
    digest = await bcrypt.hash(password, 12);
  const saved = db
    .prepare(
      'INSERT INTO users(email,password,recovery) VALUES (?,?,?) ON CONFLICT(email) DO NOTHING',
    )
    .run(email, digest, hash(recovery));
  if (!saved.changes) {
    res.status(409).json({ error: 'This email is already registered.' });
    return;
  }
  const user = { id: Number(saved.lastInsertRowid), email };
  signIn(req, res, user);
  res.status(201).json({ user, recovery });
});
app.post('/api/login', attempts, async (req, res) => {
  const user = db
    .prepare('SELECT id,email,password FROM users WHERE email=?')
    .get(str(req.body?.email).toLowerCase());
  const password = req.body?.password;
  if (
    !user ||
    !passwordOK(password) ||
    !(await bcrypt.compare(password, String(user.password)))
  ) {
    res.status(401).json({ error: 'Email or password is incorrect.' });
    return;
  }
  const profile = { id: Number(user.id), email: String(user.email) };
  signIn(req, res, profile);
  res.json(profile);
});
app.post('/api/reset-password', attempts, async (req, res) => {
  const password = req.body?.password;
  if (!passwordOK(password)) {
    res
      .status(400)
      .json({ error: 'Use at least 10 characters (72 bytes maximum).' });
    return;
  }
  const email = str(req.body?.email).toLowerCase(),
    previous = hash(str(req.body?.recovery));
  const nextCode = token(),
    digest = await bcrypt.hash(password, 12);
  db.exec('BEGIN IMMEDIATE');
  try {
    const user = db
      .prepare(
        'UPDATE users SET password=?,recovery=? WHERE email=? AND recovery=? RETURNING id',
      )
      .get(digest, hash(nextCode), email, previous);
    if (!user) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: 'Email or recovery code is incorrect.' });
      return;
    }
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  res.json({ recovery: nextCode });
});
app.post('/api/logout', (req, res) => {
  db.prepare('DELETE FROM sessions WHERE token=?').run(
    hash(str(req.cookies[cookie])),
  );
  res.clearCookie(cookie, cookieOptions).sendStatus(204);
});

app.get('/api/properties', (req, res) => {
  res.json(
    db
      .prepare(
        `SELECT p.id,p.name,p.address,COUNT(u.id) AS units,
    COUNT(NULLIF(u.tenant,'')) AS occupied FROM properties p LEFT JOIN units u ON u.property_id=p.id
    WHERE p.owner_id IS ? GROUP BY p.id ORDER BY p.id`,
      )
      .all(current(req)?.id ?? null),
  );
});
app.get('/api/properties/:id', (req, res) => {
  const p = db
    .prepare(
      'SELECT id,name,address FROM properties WHERE id=? AND owner_id IS ?',
    )
    .get(req.params.id, current(req)?.id ?? null);
  if (!p) {
    res.status(404).json({ error: 'Property not found.' });
    return;
  }
  res.json({
    ...p,
    repairs: db
      .prepare(
        'SELECT r.id,r.unit_id,r.title,r.assignee,r.status FROM repairs r JOIN units u ON u.id=r.unit_id WHERE u.property_id=? ORDER BY r.id DESC',
      )
      .all(p.id),
    leases: db
      .prepare(
        'SELECT l.* FROM leases l JOIN units u ON u.id=l.unit_id WHERE u.property_id=? ORDER BY l.start DESC,l.id DESC',
      )
      .all(p.id),
    units: db
      .prepare(
        'SELECT id,label,floor,tenant,rent FROM units WHERE property_id=? ORDER BY floor,label',
      )
      .all(p.id),
  });
});
app.post(['/api/properties', '/api/properties/:id'], (req, res) => {
  const user = current(req);
  if (!user) {
    res.status(401).json({ error: 'Sign in to add a property.' });
    return;
  }
  const name = str(req.body?.name),
    address = str(req.body?.address);
  if (!name || name.length > 100 || !address || address.length > 200) {
    res.status(400).json({ error: 'Enter a property name and address.' });
    return;
  }
  if (req.params.id) {
    const saved = db
      .prepare(
        'UPDATE properties SET name=?,address=? WHERE id=? AND owner_id=?',
      )
      .run(name, address, String(req.params.id), user.id);
    if (!saved.changes) {
      res.status(404).json({ error: 'Property not found.' });
      return;
    }
    res.json({ id: Number(req.params.id) });
    return;
  }
  const saved = db
    .prepare('INSERT INTO properties(owner_id,name,address) VALUES (?,?,?)')
    .run(user.id, name, address);
  res.status(201).json({ id: Number(saved.lastInsertRowid) });
});
app.post(
  ['/api/properties/:id/units', '/api/properties/:id/units/:unitId'],
  (req, res) => {
    const user = current(req);
    if (!user) {
      res.status(401).json({ error: 'Sign in to add a unit.' });
      return;
    }
    const property = db
      .prepare('SELECT id FROM properties WHERE id=? AND owner_id=?')
      .get(String(req.params.id), user.id);
    if (!property) {
      res.status(404).json({ error: 'Property not found.' });
      return;
    }
    const label = str(req.body?.label),
      tenant = str(req.body?.tenant),
      floor = req.body?.floor,
      rent = req.body?.rent;
    if (
      !label ||
      label.length > 30 ||
      tenant.length > 100 ||
      !Number.isSafeInteger(floor) ||
      Math.abs(floor) > 200 ||
      !Number.isSafeInteger(rent) ||
      rent < 0 ||
      rent > 1000000000
    ) {
      res
        .status(400)
        .json({ error: 'Check the unit number, floor and monthly rent.' });
      return;
    }
    const id = writeUnit(
      Number(property.id),
      req.params.unitId ? Number(req.params.unitId) : undefined,
      { label, floor, tenant, rent },
      req.body?.effectiveDate ?? today(),
    );
    res.status(req.params.unitId ? 200 : 201).json({ id });
  },
);
app.post(
  ['/api/units/:unit/repairs', '/api/units/:unit/repairs/:repair'],
  (req, res) => {
    const user = current(req);
    if (!user) {
      res.status(401).json({ error: 'Sign in to manage repairs.' });
      return;
    }
    const unit = Number(req.params.unit);
    if (
      !db
        .prepare(
          'SELECT u.id FROM units u JOIN properties p ON p.id=u.property_id WHERE u.id=? AND p.owner_id=?',
        )
        .get(unit, user.id)
    ) {
      res.status(404).json({ error: 'Unit not found.' });
      return;
    }
    const assignee = str(req.body?.assignee);
    if (assignee.length > 100) {
      res.status(400).json({ error: 'Assignee is too long.' });
      return;
    }
    if (!req.params.repair) {
      const title = str(req.body?.title),
        key = str(req.body?.key);
      if (!title || title.length > 250 || !key || key.length > 80) {
        res.status(400).json({ error: 'Enter a repair description.' });
        return;
      }
      db.prepare(
        'INSERT INTO repairs(unit_id,title,assignee,request_key) VALUES(?,?,?,?) ON CONFLICT(unit_id,request_key) DO NOTHING',
      ).run(unit, title, assignee, key);
      res.sendStatus(204);
      return;
    }
    const id = Number(req.params.repair),
      previous = str(req.body?.previous),
      next = str(req.body?.status);
    const steps = ['Reported', 'Scheduled', 'In progress', 'Resolved'];
    const index = steps.indexOf(previous);
    if (index < 0 || !(next === previous || next === steps[index + 1])) {
      res
        .status(400)
        .json({ error: 'Choose the current or next repair stage.' });
      return;
    }
    const updated = db
      .prepare(
        'UPDATE repairs SET status=?,assignee=? WHERE id=? AND unit_id=? AND status=?',
      )
      .run(next, assignee, id, unit, previous);
    if (!updated.changes) {
      res
        .status(409)
        .json({ error: 'Request changed. Refresh and try again.' });
      return;
    }
    res.sendStatus(204);
  },
);
app.get('/api/ledger', (req, res) => {
  res.json(ledger(current(req)?.id ?? null, str(req.query.month)));
});
app.post('/api/ledger/:leaseId/payments', (req, res) => {
  const user = current(req);
  if (!user) {
    res.status(401).json({ error: 'Sign in to record payments.' });
    return;
  }
  const { month, amount, received, key } = req.body ?? {};
  const id = recordPayment(
    user.id,
    Number(req.params.leaseId),
    str(month),
    amount,
    str(received),
    str(key),
  );
  res.json({ id });
});
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Endpoint not found.' });
});
app.use(
  (
    error: Error & { status?: number; publicMessage?: string },
    _req: Request,
    res: Response,
    _next: NextFunction,
  ) => {
    const status = error.status ?? 500;
    if (status >= 500) console.error(error.message);
    res.status(status).json({
      error:
        status < 500
          ? (error.publicMessage ?? 'Invalid request.')
          : 'Unable to complete the request.',
    });
  },
);
