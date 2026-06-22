import type { PrismaService } from '../prisma/prisma.service';

export function filterAdditionalUnitIds(
  unitIds: string[],
  primaryUnitId: string | null | undefined,
): string[] {
  const primary = primaryUnitId?.trim();
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of unitIds) {
    const id = raw?.trim();
    if (!id || id === primary || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export async function getEffectiveUnitIds(
  prisma: PrismaService,
  userId: string,
): Promise<string[]> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      primaryUnitId: true,
      unitAccess: { select: { unitId: true } },
    },
  });
  if (!user) return [];
  const ids = new Set<string>();
  if (user.primaryUnitId) ids.add(user.primaryUnitId);
  for (const u of user.unitAccess) ids.add(u.unitId);
  return [...ids];
}

export async function findSameUnitUserIds(
  prisma: PrismaService,
  unitIds: string[],
): Promise<string[]> {
  if (!unitIds.length) return [];
  const rows = await prisma.user.findMany({
    where: {
      deletedAt: null,
      OR: [
        { primaryUnitId: { in: unitIds } },
        { unitAccess: { some: { unitId: { in: unitIds } } } },
      ],
    },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

export type EffectiveUnitAccessRow = {
  unitId: string;
  unit: { id: string; name: string; code: string | null };
  isPrimary: boolean;
};

export async function buildEffectiveUnitAccess(
  prisma: PrismaService,
  userId: string,
): Promise<EffectiveUnitAccessRow[]> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      primaryUnitId: true,
      primaryUnit: { select: { id: true, name: true, code: true } },
      unitAccess: {
        select: {
          unitId: true,
          unit: { select: { id: true, name: true, code: true } },
        },
      },
    },
  });
  if (!user) return [];
  const result: EffectiveUnitAccessRow[] = [];
  if (user.primaryUnit) {
    result.push({
      unitId: user.primaryUnit.id,
      unit: user.primaryUnit,
      isPrimary: true,
    });
  }
  for (const ua of user.unitAccess) {
    if (ua.unitId === user.primaryUnitId) continue;
    result.push({
      unitId: ua.unitId,
      unit: ua.unit,
      isPrimary: false,
    });
  }
  return result;
}
