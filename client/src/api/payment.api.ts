import { api } from './axios';
export type LedgerEntry = {
  leaseId: number;
  unitId: number;
  propertyId: number;
  property: string;
  unit: string;
  tenant: string;
  dueDate: string;
  due: number;
  paid: number;
  outstanding: number;
  credit: number;
  overdue: boolean;
  payments: { id: number; amount: number; received: string }[];
};
export const loadLedger = async (month: string) =>
  (await api.get<LedgerEntry[]>('/ledger', { params: { month } })).data;
export const pay = (
  leaseId: number,
  month: string,
  amount: number,
  received: string,
  key: string,
) =>
  api.post('/ledger/' + leaseId + '/payments', {
    month,
    amount,
    received,
    key,
  });
