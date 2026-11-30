import { useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { loadLedger, pay, type LedgerEntry } from '../api/payment.api';
import { message } from '../api/axios';
import { useSession } from '../store/authStore';
const currency = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
});
const money = (cents: number) => currency.format(cents / 100);
const date = () => new Date().toISOString().slice(0, 10);
function Charge({
  entry,
  month,
  owner,
}: {
  entry: LedgerEntry;
  month: string;
  owner: number;
}) {
  const cache = useQueryClient(),
    [key, setKey] = useState(() => crypto.randomUUID());
  const payment = useMutation({
    mutationFn: ({ amount, received }: { amount: number; received: string }) =>
      pay(entry.leaseId, month, amount, received, key),
    onSuccess: async () => {
      await cache.invalidateQueries({
        queryKey: ['properties', owner, 'ledger', month],
      });
      setKey(crypto.randomUUID());
    },
  });
  return (
    <article className="panel charge">
      <div>
        <Link to={'/properties/' + entry.propertyId + '/units/' + entry.unitId}>
          <strong>
            {entry.property} · Unit {entry.unit}
          </strong>
        </Link>
        <p>
          {entry.tenant} · Due {entry.dueDate}
        </p>
      </div>
      <dl>
        {[
          ['Due', entry.due],
          ['Paid', entry.paid],
          ['Outstanding', entry.outstanding],
          ...(entry.credit ? [['Credit', entry.credit]] : []),
        ].map(([label, n]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{money(Number(n))}</dd>
          </div>
        ))}
      </dl>
      {entry.payments.length > 0 && (
        <details>
          <summary>Receipts ({entry.payments.length})</summary>
          <ul>
            {entry.payments.map((p) => (
              <li key={p.id}>
                {p.received} · {money(p.amount)}
              </li>
            ))}
          </ul>
        </details>
      )}
      {owner > 0 && entry.outstanding > 0 && (
        <details>
          <summary>Record payment</summary>
          <form
            key={key}
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              payment.mutate({
                amount: Math.round(Number(data.get('amount')) * 100),
                received: String(data.get('received')),
              });
            }}
          >
            <label>
              Amount (USD)
              <input
                name="amount"
                type="number"
                min="0.01"
                max={entry.outstanding / 100}
                step=".01"
                required
              />
            </label>
            <label>
              Received on
              <input
                type="date"
                required
                name="received"
                defaultValue={date()}
                max={date()}
              />
            </label>
            <button disabled={payment.isPending}>Save payment</button>
            {payment.isError && <p role="alert">{message(payment.error)}</p>}
          </form>
        </details>
      )}
    </article>
  );
}
export default function Ledger() {
  const session = useSession(),
    owner = session.data?.id ?? 0;
  const [params, setParams] = useSearchParams();
  const month = params.get('month') || date().slice(0, 7),
    overdue = params.get('view') === 'overdue';
  const query = useQuery({
    queryKey: ['properties', owner, 'ledger', month],
    queryFn: () => loadLedger(month),
    enabled: session.isSuccess,
  });
  const rows = query.data ?? [],
    visible = overdue ? rows.filter((row) => row.overdue) : rows;
  const totals = rows.reduce(
    (a, r) => ({
      due: a.due + r.due,
      paid: a.paid + r.paid,
      balance: a.balance + r.outstanding,
      late: a.late + (r.overdue ? r.outstanding : 0),
    }),
    { due: 0, paid: 0, balance: 0, late: 0 },
  );
  return (
    <>
      <div className="heading">
        <h1>Rent ledger</h1>
        <label>
          Billing month
          <input
            type="month"
            value={month}
            onChange={(e) => {
              if (e.target.value)
                setParams({
                  month: e.target.value,
                  ...(overdue ? { view: 'overdue' } : {}),
                });
            }}
          />
        </label>
      </div>
      {session.isError || query.isError ? (
        <div role="alert">
          {message(session.error ?? query.error)}{' '}
          <button
            onClick={() =>
              session.isError ? session.refetch() : query.refetch()
            }
          >
            Retry
          </button>
        </div>
      ) : query.isPending ? (
        <p role="status">Loading ledger…</p>
      ) : (
        <>
          <div className="metrics">
            <div>
              <span>Due</span>
              <strong>{money(totals.due)}</strong>
            </div>
            <div>
              <span>Paid</span>
              <strong>{money(totals.paid)}</strong>
            </div>
            <div>
              <span>Outstanding</span>
              <strong>{money(totals.balance)}</strong>
            </div>
            <button
              aria-pressed={overdue}
              onClick={() =>
                setParams(overdue ? { month } : { month, view: 'overdue' })
              }
            >
              <span>Overdue</span>
              <strong>{money(totals.late)}</strong>
            </button>
          </div>
          {overdue && (
            <button onClick={() => setParams({ month })}>
              Show all charges
            </button>
          )}
          {!visible.length && (
            <p>
              {overdue
                ? 'No overdue balances.'
                : 'No lease charges for this month.'}
            </p>
          )}
          {visible.map((entry) => (
            <Charge
              key={month + ':' + entry.leaseId}
              month={month}
              owner={owner}
              entry={entry}
            />
          ))}
        </>
      )}
    </>
  );
}
