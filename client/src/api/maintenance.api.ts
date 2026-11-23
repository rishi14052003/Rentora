import { api } from './axios';
export const stages = [
  'Reported',
  'Scheduled',
  'In progress',
  'Resolved',
] as const;
export type Repair = {
  id: number;
  unit_id: number;
  title: string;
  assignee: string;
  status: (typeof stages)[number];
};
export const reportRepair = (
  unit: number,
  title: string,
  assignee: string,
  key: string,
) => api.post('/units/' + unit + '/repairs', { title, assignee, key });
export const changeRepair = (
  repair: Repair,
  status: string,
  assignee: string,
) =>
  api.post('/units/' + repair.unit_id + '/repairs/' + repair.id, {
    previous: repair.status,
    status,
    assignee,
  });
