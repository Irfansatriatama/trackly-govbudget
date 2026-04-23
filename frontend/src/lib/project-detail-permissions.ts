/**
 * Keizinan di konteks /projects/[id] (bukan peran ProjectMember di DB, melainkan user.role / sesi app).
 * Admin: penuh. PM: tanpa manajemen anggota global & tanpa buat sumber daya "baru" kecuali tugas/operasional. Developer: mutasi tugas & sprint (non-baru) tanpa "create" task/sprint/diskusi utama.
 */

export function isReadOnlyProjectRole(role: string): boolean {
  return role === "viewer" || role === "client";
}

/** Tombol/aksi yang membuat entitas baru: task, sprint, thread discussion, … */
export function canCreateInProjectContext(role: string): boolean {
  return role === "admin" || role === "pm";
}

/** Bulk backlog, export CSV, ops tugas penuh seperti definisi lama (hanya admin/PM). */
export function canRunFullTaskListOpsInProject(role: string): boolean {
  return role === "admin" || role === "pm";
}

export function canOpenTaskFormEditor(role: string): boolean {
  return !isReadOnlyProjectRole(role);
}

/** Manajemen anggota global (halaman /members) — hanya admin. */
export function canAccessGlobalMembersAdmin(role: string): boolean {
  return role === "admin";
}

export function canStartDiscussionThread(role: string): boolean {
  return canCreateInProjectContext(role);
}

export function canParticipateInDiscussion(role: string): boolean {
  return role === "admin" || role === "pm" || role === "developer";
}

export function canCreateSprintInProject(role: string): boolean {
  return canCreateInProjectContext(role);
}
