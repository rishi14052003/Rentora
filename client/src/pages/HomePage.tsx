import { useEffect, useRef } from 'react';
import {
  Link,
  useParams,
  useSearchParams,
  useNavigate,
} from 'react-router-dom';
import { ArrowUpRight, Building2, MapPin } from 'lucide-react';
import { useSession } from '../store/authStore';
import { useBuilding, useProperties } from '../store/propertyStore';
import { message } from '../api/axios';
import { Repairs } from './Repairs';
import PropertyForm from './PropertyForm';
import type { Unit } from '../api/property.api';

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
});
function Status({ tenant }: { tenant: string }) {
  return (
    <span className={'status ' + (tenant ? 'occupied' : 'vacant')}>
      {tenant ? 'Occupied' : 'Vacant'}
    </span>
  );
}
function LoadError({ retry, error }: { retry: () => void; error: unknown }) {
  return (
    <div className="panel" role="alert">
      <p>{message(error)}</p>
      <button onClick={retry}>Retry</button> <Link to="/">All properties</Link>
    </div>
  );
}
function UnitPanel({
  children,
  onClose,
  unitId,
}: {
  children: React.ReactNode;
  onClose: () => void;
  unitId: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const panel = dialog.current!;
    const media = window.matchMedia('(max-width:720px)');
    function display() {
      panel.close();
      if (media.matches) panel.showModal();
      else panel.show();
    }
    display();
    media.addEventListener('change', display);
    return () => {
      media.removeEventListener('change', display);
      panel.close();
    };
  }, [unitId]);
  return (
    <dialog
      ref={dialog}
      className="unit-detail"
      aria-label="Unit details"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <button onClick={onClose}>Close details</button>
      {children}
    </dialog>
  );
}
function Portfolio({ owner }: { owner: number }) {
  const { propertyId, unitId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const filter = params.get('status') || 'all';
  const search = params.toString() ? '?' + params.toString() : '';
  const list = useProperties(owner);
  const selectedId = propertyId
    ? Number(propertyId)
    : (list.data?.[0]?.id ?? 0);
  const detail = useBuilding(owner, selectedId);
  if (list.isPending) return <p role="status">Loading properties…</p>;
  if (list.isError)
    return <LoadError error={list.error} retry={() => list.refetch()} />;
  const properties = list.data,
    building = detail.data;
  const total = properties.reduce((n, p) => n + p.units, 0),
    occupied = properties.reduce((n, p) => n + p.occupied, 0);
  const floors = new Map<number, Unit[]>();
  for (const unit of building?.units ?? []) {
    if (
      (filter === 'vacant' && unit.tenant) ||
      (filter === 'occupied' && !unit.tenant)
    )
      continue;
    const floor = floors.get(unit.floor) ?? [];
    floor.push(unit);
    floors.set(unit.floor, floor);
  }
  const selected = building?.units.find((unit) => unit.id === Number(unitId));
  return (
    <>
      <div className="heading">
        <div>
          <p className="eyebrow">{owner ? 'Workspace' : 'Sample portfolio'}</p>
          <h1>Property overview</h1>
        </div>
        {!owner && (
          <Link className="button" to="/register">
            Create workspace <ArrowUpRight size={16} />
          </Link>
        )}
      </div>
      <div className="metrics">
        {(['Properties', 'Total units', 'Occupied', 'Vacant'] as const).map(
          (label, index) => {
            const status =
              index === 3 ? 'vacant' : index === 2 ? 'occupied' : 'all';
            const value = [
              properties.length,
              total,
              occupied,
              total - occupied,
            ][index];
            const target =
              status === 'all'
                ? selectedId
                : (properties.find(
                    (p) =>
                      p.id === selectedId &&
                      (status === 'vacant'
                        ? p.units > p.occupied
                        : p.occupied > 0),
                  )?.id ??
                  properties.find((p) =>
                    status === 'vacant' ? p.units > p.occupied : p.occupied > 0,
                  )?.id);
            return (
              <button
                key={label}
                aria-pressed={status === filter}
                onClick={() =>
                  navigate(
                    (target ? '/properties/' + target : '/') +
                      (status === 'all' ? '' : '?status=' + status),
                  )
                }
              >
                <span>{label}</span>
                <strong>{value}</strong>
              </button>
            );
          },
        )}
      </div>
      <div className="workspace">
        <aside className="panel">
          <h2>Properties</h2>
          {properties.map((p) => (
            <Link
              className={'property ' + (p.id === selectedId ? 'active' : '')}
              aria-current={p.id === selectedId ? 'page' : undefined}
              key={p.id}
              to={'/properties/' + p.id + search}
            >
              <Building2 size={20} />
              <span>
                <strong>{p.name}</strong>
                <small>
                  {p.units} units · {p.occupied} occupied
                </small>
              </span>
            </Link>
          ))}
          {owner > 0 && <PropertyForm owner={owner} />}
        </aside>
        <div className="panel building">
          {!selectedId && !propertyId ? (
            <>
              <h2>Your first property</h2>
              <p>Add a property to start its unit directory.</p>
            </>
          ) : !properties.some((p) => p.id === selectedId) ? (
            <>
              <h2>Property unavailable</h2>
              <Link to="/">Return to portfolio</Link>
            </>
          ) : detail.isError ? (
            <LoadError error={detail.error} retry={() => detail.refetch()} />
          ) : !building ? (
            <p role="status">Loading units…</p>
          ) : (
            <>
              <h2>{building.name}</h2>
              <p className="address">
                <MapPin size={16} />
                {building.address}
              </p>
              {owner > 0 && (
                <PropertyForm
                  key={building.id}
                  owner={owner}
                  propertyId={building.id}
                />
              )}
              {owner > 0 && (
                <PropertyForm
                  key={building.name + building.address}
                  owner={owner}
                  property={building}
                />
              )}
              <div className="directory-layout">
                <div>
                  <h3>Unit directory</h3>
                  {!floors.size && (
                    <p>
                      {building.units.length
                        ? 'No units match this filter.'
                        : 'No units yet.'}
                    </p>
                  )}
                  {[...floors].reverse().map(([floor, units]) => (
                    <details
                      className="floor"
                      key={building.id + ':' + floor}
                      open
                    >
                      <summary>
                        Floor {floor} · {units.length} units
                      </summary>
                      <div className="units">
                        {units.map((u) => (
                          <Link
                            key={u.id}
                            className={
                              'unit ' +
                              (u.id === selected?.id ? 'selected' : '')
                            }
                            aria-current={
                              u.id === selected?.id ? 'true' : undefined
                            }
                            to={
                              '/properties/' +
                              building.id +
                              '/units/' +
                              u.id +
                              search
                            }
                          >
                            <strong>Unit {u.label}</strong>
                            <Status tenant={u.tenant} />
                            {building.repairs.some(
                              (r) =>
                                r.unit_id === u.id && r.status !== 'Resolved',
                            ) && (
                              <small className="repair-flag">Repair open</small>
                            )}
                          </Link>
                        ))}
                      </div>
                    </details>
                  ))}
                </div>
                {unitId && (
                  <UnitPanel
                    onClose={() =>
                      navigate('/properties/' + building.id + search)
                    }
                    unitId={unitId}
                  >
                    {selected ? (
                      <>
                        <h3>Unit {selected.label} details</h3>
                        <dl>
                          <div>
                            <dt>Tenant</dt>
                            <dd>{selected.tenant || 'Vacant'}</dd>
                          </div>
                          <div>
                            <dt>Monthly rent</dt>
                            <dd>{usd.format(selected.rent / 100)}</dd>
                          </div>
                          <div>
                            <dt>Floor</dt>
                            <dd>{selected.floor}</dd>
                          </div>
                        </dl>
                        <Repairs
                          key={selected.id}
                          owner={owner}
                          unit={selected.id}
                          repairs={building.repairs.filter(
                            (r) => r.unit_id === selected.id,
                          )}
                        />
                        <h4>Lease history</h4>
                        {building.leases.filter(
                          (l) => l.unit_id === selected.id,
                        ).length === 0 && <p>No lease history yet.</p>}
                        <ul>
                          {building.leases
                            .filter((l) => l.unit_id === selected.id)
                            .map((l) => (
                              <li key={l.id}>
                                <strong>{l.tenant}</strong>
                                <small>
                                  {l.imported ? 'Tracking since ' : 'Moved in '}
                                  {l.start} ·{' '}
                                  {l.end
                                    ? 'Moved out ' + l.end
                                    : 'Current lease'}
                                </small>
                              </li>
                            ))}
                        </ul>
                        {owner > 0 && (
                          <PropertyForm
                            key={JSON.stringify(selected)}
                            owner={owner}
                            propertyId={building.id}
                            existing={selected}
                          />
                        )}
                      </>
                    ) : (
                      <p>Unit not found in this property.</p>
                    )}
                  </UnitPanel>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}
export default function HomePage() {
  const session = useSession();
  if (session.isPending) return <p role="status">Opening workspace…</p>;
  if (session.isError)
    return <LoadError error={session.error} retry={() => session.refetch()} />;
  return (
    <Portfolio key={session.data?.id ?? 0} owner={session.data?.id ?? 0} />
  );
}
