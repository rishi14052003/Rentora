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
export type Building = Omit<Property, 'units' | 'occupied'> & { units: Unit[] };
export const properties = async () =>
  (await api.get<Property[]>('/properties')).data;
export const building = async (id: number) =>
  (await api.get<Building>('/properties/' + id)).data;
export const addProperty = async (name: string, address: string) =>
  (await api.post<{ id: number }>('/properties', { name, address })).data;
export const addUnit = async (id: number, unit: Omit<Unit, 'id'>) =>
  (await api.post<{ id: number }>('/properties/' + id + '/units', unit)).data;
