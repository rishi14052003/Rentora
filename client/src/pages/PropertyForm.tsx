import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  saveProperty,
  saveUnit,
  type Unit,
  type Building,
} from '../api/property.api';
import { message } from '../api/axios';
export default function PropertyForm({
  owner,
  propertyId,
  property,
  existing,
}: {
  owner: number;
  propertyId?: number;
  property?: Building;
  existing?: Unit;
}) {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const cache = useQueryClient(),
    navigate = useNavigate();
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget,
      values = new FormData(form),
      text = (name: string) => String(values.get(name)).trim();
    setError('');
    setBusy(true);
    try {
      let url: string;
      if (propertyId) {
        const unit = await saveUnit(
          propertyId,
          {
            label: text('label'),
            effectiveDate: text('effectiveDate'),
            floor: Number(text('floor')),
            tenant: text('tenant'),
            rent: Math.round(Number(text('rent')) * 100),
          },
          existing?.id,
        );
        url = '/properties/' + propertyId + '/units/' + unit.id;
      } else {
        const saved = await saveProperty(
          text('name'),
          text('address'),
          property?.id,
        );
        url = '/properties/' + saved.id;
      }
      await cache.invalidateQueries({ queryKey: ['properties', owner] });
      form.reset();
      form.closest('details')?.removeAttribute('open');
      navigate(url);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="add-form">
      <summary>
        {existing
          ? 'Edit unit'
          : property
            ? 'Edit property'
            : propertyId
              ? 'Add unit'
              : 'Add property'}
      </summary>
      <form onSubmit={submit}>
        {propertyId ? (
          <>
            <label>
              Unit number
              <input
                name="label"
                defaultValue={existing?.label}
                required
                maxLength={30}
              />
            </label>
            <label>
              Floor
              <input
                name="floor"
                defaultValue={existing?.floor}
                type="number"
                required
                min="-200"
                max="200"
              />
            </label>
            <label>
              Monthly rent (USD)
              <input
                name="rent"
                defaultValue={existing ? existing.rent / 100 : undefined}
                type="number"
                required
                min="0"
                max="10000000"
                step="0.01"
              />
            </label>
            <label>
              Lease or rent change effective date
              <input
                type="date"
                name="effectiveDate"
                required
                defaultValue={new Date().toISOString().slice(0, 10)}
                max={new Date().toISOString().slice(0, 10)}
              />
            </label>
            <label>
              Tenant name (leave blank for vacant)
              <input
                name="tenant"
                defaultValue={existing?.tenant}
                maxLength={100}
              />
            </label>
          </>
        ) : (
          <>
            <label>
              Property name
              <input
                name="name"
                defaultValue={property?.name}
                required
                maxLength={100}
              />
            </label>
            <label>
              Street address
              <input
                name="address"
                defaultValue={property?.address}
                required
                maxLength={200}
              />
            </label>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="dark" disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </form>
    </details>
  );
}
