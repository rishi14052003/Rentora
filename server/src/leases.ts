import { db, transaction } from './config/db';
export function problem(status: number, message: string): never {
  throw Object.assign(new Error(message), { status, publicMessage: message });
}
export const today = () => new Date().toISOString().slice(0, 10);
export function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const stamp = Date.parse(value);
  return (
    Number.isFinite(stamp) &&
    new Date(stamp).toISOString().slice(0, 10) === value
  );
}
type UnitInput = { label: string; floor: number; tenant: string; rent: number };
export function writeUnit(
  propertyId: number,
  id: number | undefined,
  input: UnitInput,
  date: string,
) {
  if (!validDate(date) || date > today())
    problem(400, 'Choose an effective date on or before today.');
  return transaction(() => {
    const { label, floor, tenant, rent } = input;
    const old =
      id === undefined
        ? undefined
        : db
            .prepare(
              'SELECT tenant,rent FROM units WHERE id=? AND property_id=?',
            )
            .get(id, propertyId);
    if (id !== undefined && !old) problem(404, 'Unit not found.');
    const result =
      id === undefined
        ? db
            .prepare(
              'INSERT OR IGNORE INTO units(property_id,label,floor,tenant,rent) VALUES(?,?,?,?,?)',
            )
            .run(propertyId, label, floor, tenant, rent)
        : db
            .prepare(
              'UPDATE OR IGNORE units SET label=?,floor=?,tenant=?,rent=? WHERE id=?',
            )
            .run(label, floor, tenant, rent, id);
    if (!result.changes) problem(409, 'This unit number is already in use.');
    const unitId = id ?? Number(result.lastInsertRowid);
    if ((old?.tenant ?? '') === tenant && (!tenant || old?.rent === rent))
      return unitId;
    const last = db
      .prepare(
        `SELECT MAX(event) AS date FROM (
      SELECT l.end AS event FROM leases l WHERE l.unit_id=?
      UNION ALL SELECT r.start FROM lease_rates r JOIN leases l ON l.id=r.lease_id WHERE l.unit_id=?)`,
      )
      .get(unitId, unitId);
    if (last?.date && date < String(last.date))
      problem(409, 'The effective date precedes the latest lease change.');
    let lease = db
      .prepare('SELECT id FROM leases WHERE unit_id=? AND end IS NULL')
      .get(unitId)?.id;
    if (!old || old.tenant !== tenant) {
      if (lease)
        db.prepare('UPDATE leases SET end=? WHERE id=?').run(date, lease);
      lease = tenant
        ? db
            .prepare('INSERT INTO leases(unit_id,tenant,start) VALUES(?,?,?)')
            .run(unitId, tenant, date).lastInsertRowid
        : undefined;
    }
    if (lease)
      db.prepare(
        'INSERT INTO lease_rates VALUES(?,?,?) ON CONFLICT(lease_id,start) DO UPDATE SET rent=excluded.rent',
      ).run(lease, date, rent);
    return unitId;
  });
}
