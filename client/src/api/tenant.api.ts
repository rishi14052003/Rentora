export type Lease = {
  id: number;
  unit_id: number;
  tenant: string;
  start: string;
  end: string | null;
  imported: number;
};
