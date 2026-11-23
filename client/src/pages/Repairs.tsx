import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  reportRepair,
  changeRepair,
  stages,
  type Repair,
} from '../api/maintenance.api';
import { message } from '../api/axios';
export function Repairs({
  owner,
  unit,
  repairs,
}: {
  owner: number;
  unit: number;
  repairs: Repair[];
}) {
  const cache = useQueryClient();
  const [key, setKey] = useState(() => crypto.randomUUID());
  const change = useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onSuccess: () =>
      cache.invalidateQueries({ queryKey: ['properties', owner] }),
  });
  function report(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      data = new FormData(form);
    change.mutate(
      () =>
        reportRepair(
          unit,
          String(data.get('title')),
          String(data.get('assignee')),
          key,
        ),
      {
        onSuccess: () => {
          form.reset();
          setKey(crypto.randomUUID());
        },
      },
    );
  }
  return (
    <section className="operations">
      <h4>Maintenance requests</h4>
      {!repairs.length && <p>No requests for this unit.</p>}
      {repairs.map((r) => (
        <article key={r.id}>
          <strong>{r.title}</strong>
          <p>
            {r.status} · {r.assignee || 'Unassigned'}
          </p>
          {owner > 0 && (
            <form
              key={r.status + r.assignee}
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                change.mutate(() =>
                  changeRepair(
                    r,
                    String(data.get('status')),
                    String(data.get('assignee')),
                  ),
                );
              }}
            >
              <label>
                Assigned to
                <input
                  name="assignee"
                  defaultValue={r.assignee}
                  maxLength={100}
                />
              </label>
              <label>
                Repair stage
                <select name="status" defaultValue={r.status}>
                  {stages
                    .slice(
                      stages.indexOf(r.status),
                      stages.indexOf(r.status) + 2,
                    )
                    .map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                </select>
              </label>
              <button disabled={change.isPending}>Update request</button>
            </form>
          )}
        </article>
      ))}
      {owner > 0 && (
        <details>
          <summary>Report a repair</summary>
          <form onSubmit={report}>
            <label>
              Repair description
              <input name="title" required maxLength={250} />
            </label>
            <label>
              Assigned to
              <input name="assignee" maxLength={100} />
            </label>
            <button disabled={change.isPending}>Create request</button>
          </form>
        </details>
      )}
      {change.isError && <p role="alert">{message(change.error)}</p>}
    </section>
  );
}
