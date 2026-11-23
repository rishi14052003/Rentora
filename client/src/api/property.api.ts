import type { Repair } from './maintenance.api';
import type { Lease } from './tenant.api';
import { api } from './axios';
export type Property = {
  id: number;
  name: string;
  address: string;
  units: number;
  occupied: number;
};
export type Unit = {
  id: number;
  label: string;
  floor: number;
  tenant: string;
  rent: number;
};
export type Building = Omit<Property, 'units' | 'occupied'> & {
  units: Unit[];
  leases: Lease[];
  repairs: Repair[];
};
export const properties = async () =>
  (await api.get<Property[]>('/properties')).data;
export const building = async (id: number) =>
  (await api.get<Building>('/properties/' + id)).data;
export const saveProperty = async (
  name: string,
  address: string,
  id?: number,
) =>
  (
    await api.post<{ id: number }>(id ? '/properties/' + id : '/properties', {
      name,
      address,
    })
  ).data;
export const saveUnit = async (
  id: number,
  unit: Omit<Unit, 'id'> & { effectiveDate: string },
  unitId?: number,
) =>
  (
    await api.post<{ id: number }>(
      '/properties/' + id + '/units' + (unitId ? '/' + unitId : ''),
      unit,
    )
  ).data;
