export type UnitRow = {
  id: string;
  name: string;
  code: string | null;
  createdAt: string;
  memberCount?: number;
};

export type UnitAccessRow = {
  unitId: string;
  unit: { id: string; name: string; code?: string | null };
};
