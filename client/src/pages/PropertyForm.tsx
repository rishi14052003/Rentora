import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { addProperty, addUnit } from '../api/property.api';
import { message } from '../api/axios';
export default function PropertyForm({
  owner,
  propertyId,
}: {
  owner: number;
  propertyId?: number;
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
        const unit = await addUnit(propertyId, {
          label: text('label'),
          floor: Number(text('floor')),
          tenant: text('tenant'),
          rent: Math.round(Number(text('rent')) * 100),
        });
        url = '/properties/' + propertyId + '/units/' + unit.id;
      } else {
        const property = await addProperty(text('name'), text('address'));
        url = '/properties/' + property.id;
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
      <summary>{propertyId ? 'Add unit' : 'Add property'}</summary>
      <form onSubmit={submit}>
        {propertyId ? (
          <>
            <label>
              Unit number
              <input name="label" required maxLength={30} />
            </label>
            <label>
              Floor
              <input name="floor" type="number" required min="-200" max="200" />
            </label>
            <label>
              Monthly rent (USD)
              <input
                name="rent"
                type="number"
                required
                min="0"
                max="10000000"
                step="0.01"
              />
            </label>
            <label>
              Tenant name (leave blank for vacant)
              <input name="tenant" maxLength={100} />
            </label>
          </>
        ) : (
          <>
            <label>
              Property name
              <input name="name" required maxLength={100} />
            </label>
            <label>
              Street address
              <input name="address" required maxLength={200} />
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
