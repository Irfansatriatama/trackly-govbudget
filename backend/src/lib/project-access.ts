import { ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** Role dari session kadang kosong (cookie cache) atau beda casing — pakai ini sebelum logika RBAC. */
export function normalizeAppRole(role: string | undefined | null): string {
  return String(role ?? '')
    .trim()
    .toLowerCase();
}

export function isAdminRole(role: string | undefined | null): boolean {
  const n = normalizeAppRole(role);
  return n === 'admin' || n === 'administrator';
}

export function isPmRole(role: string | undefined | null): boolean {
  return normalizeAppRole(role) === 'pm';
}

/**
 * Kalau `sessionRole` kosong, ambil dari DB (better-auth session cache tidak selalu kirim additionalFields).
 */
export async function resolveEffectiveRole(
  prisma: PrismaService,
  userId: string,
  sessionRole: string | undefined | null,
): Promise<string> {
  const n = normalizeAppRole(sessionRole);
  if (n) return n;
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  return normalizeAppRole(u?.role) || 'developer';
}

/** Mengembalikan role efektif (normalized) untuk dipakai pemanggil setelah akses proyek lolos. */
export async function assertProjectAccess(
  prisma: PrismaService,
  userId: string,
  role: string | undefined | null,
  projectId: string,
): Promise<string> {
  const effectiveRole = await resolveEffectiveRole(prisma, userId, role);
  if (isAdminRole(effectiveRole)) return effectiveRole;
  const m = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
    select: { projectId: true },
  });
  if (!m) {
    throw new ForbiddenException('Not a member of this project');
  }
  return effectiveRole;
}

export function projectIdsForUser(role: string, userId: string) {
  if (isAdminRole(role)) {
    return null as null;
  }
  return userId;
}
