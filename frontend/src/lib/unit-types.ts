export function formatUnitLabel(unit: {
  name: string;
  code?: string | null;
}) {
  return unit.code ? `${unit.name} (${unit.code})` : unit.name;
}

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
  isPrimary?: boolean;
};

export type UserUnitSummary = {
  primaryUnitId?: string | null;
  primaryUnit?: { id: string; name: string; code?: string | null } | null;
  unitAccess?: UnitAccessRow[];
};
