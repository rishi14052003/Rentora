import { db, transaction } from './config/db';
import { problem, today, validDate } from './leases';

type Row = {
  leaseId: number;
  unitId: number;
  propertyId: number;
  property: string;
  unit: string;
  tenant: string;
  due: number;
  dueDate: string;
};
type Receipt = {
  id: number;
  leaseId: number;
  amount: number;
  received: string;
};
export function ledger(owner: number | null, month: string) {
  const start = month + '-01';
  if (!validDate(start)) problem(400, 'Choose a valid ledger month.');
  // Rent accrues on move-in day and stops before move-out day. Round once per lease/month.
  const charges = db
    .prepare(
      `
 WITH period AS (SELECT ? AS first,date(?,'+1 month') AS after),
 terms AS (SELECT l.id AS leaseId,u.id AS unitId,p.id AS propertyId,p.name AS property,u.label AS unit,
 l.tenant,max(l.start,period.first) AS dueDate,r.rent,period.first,period.after,
 max(r.start,period.first) AS begins,
 min(coalesce(lead(r.start) OVER (PARTITION BY l.id ORDER BY r.start),period.after),
 coalesce(l.end,period.after),period.after) AS ends
 FROM leases l JOIN units u ON u.id=l.unit_id JOIN properties p ON p.id=u.property_id
 JOIN lease_rates r ON r.lease_id=l.id CROSS JOIN period
 WHERE p.owner_id IS ? AND ((l.start<period.after AND (l.end IS NULL OR l.end>period.first))
 OR EXISTS (SELECT 1 FROM payments pay WHERE pay.lease_id=l.id AND pay.month=?)))
 SELECT leaseId,unitId,propertyId,property,unit,tenant,dueDate,
 CAST(round(sum(rent*max(0,julianday(ends)-julianday(begins)))/(julianday(after)-julianday(first))) AS INTEGER) AS due
 FROM terms GROUP BY leaseId ORDER BY property,unit,dueDate
 `,
    )
    .all(start, start, owner, month) as unknown as Row[];
  const receipts = db
    .prepare(
      `SELECT pay.id,pay.lease_id AS leaseId,pay.amount,pay.received FROM payments pay
 JOIN leases l ON l.id=pay.lease_id JOIN units u ON u.id=l.unit_id JOIN properties p ON p.id=u.property_id
 WHERE p.owner_id IS ? AND month=? ORDER BY pay.received,pay.id`,
    )
    .all(owner, month) as unknown as Receipt[];
  const byLease = new Map<number, Receipt[]>();
  for (const receipt of receipts) {
    const entries = byLease.get(receipt.leaseId) ?? [];
    entries.push(receipt);
    byLease.set(receipt.leaseId, entries);
  }
  return charges.map((row) => {
    const payments = byLease.get(row.leaseId) ?? [],
      paid = payments.reduce((sum, p) => sum + p.amount, 0);
    return {
      ...row,
      paid,
      outstanding: Math.max(0, row.due - paid),
      credit: Math.max(0, paid - row.due),
      overdue: row.due > paid && row.dueDate < today(),
      payments,
    };
  });
}
export function recordPayment(
  owner: number,
  leaseId: number,
  month: string,
  amount: number,
  received: string,
  key: string,
) {
  if (
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    !validDate(received) ||
    received > today() ||
    !key ||
    key.length > 80
  )
    problem(400, 'Check payment amount and receipt date.');
  return transaction(() => {
    const entry = ledger(owner, month).find((row) => row.leaseId === leaseId);
    if (!entry) problem(404, 'Charge not found.');
    const previous = db
      .prepare(
        'SELECT id,month,amount,received FROM payments WHERE lease_id=? AND request_key=?',
      )
      .get(leaseId, key);
    if (previous) {
      if (
        previous.month !== month ||
        previous.amount !== amount ||
        previous.received !== received
      )
        problem(409, 'This receipt reference has already been used.');
      return Number(previous.id);
    }
    if (amount > entry.outstanding)
      problem(409, 'Payment exceeds the current outstanding balance.');
    return Number(
      db
        .prepare(
          'INSERT INTO payments(lease_id,month,amount,received,request_key) VALUES(?,?,?,?,?)',
        )
        .run(leaseId, month, amount, received, key).lastInsertRowid,
    );
  });
}
