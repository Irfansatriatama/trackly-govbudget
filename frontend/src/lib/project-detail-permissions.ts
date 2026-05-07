/**
 * Keizinan di konteks /projects/[id] (bukan peran ProjectMember di DB, melainkan user.role / sesi app).
 * Admin & PM: perencanaan penuh (proyek, tugas, sprint, gantt edit). Developer: akses baca untuk tugas/sprint/gantt; diskusi tetap partisipatif.
 */

/** Hanya viewer / client portal — read-only ketat termasuk diskusi (edit/hapus post orang lain). */
export function isReadOnlyProjectRole(role: string): boolean {
  return role === "viewer" || role === "client";
}

/**
 * Tidak boleh mengubah task, sprint, metadata proyek, jadwal gantt — developer + viewer + client.
 */
export function isTaskAndPlanningReadOnlyRole(role: string): boolean {
  return role === "developer" || isReadOnlyProjectRole(role);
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
  return role === "admin" || role === "pm";
}

/** Manajemen anggota global (halaman /members) — hanya admin. */
export function canAccessGlobalMembersAdmin(role: string): boolean {
  return role === "admin";
}

/** Pilih anggota tim + portal client di form buat/edit proyek (bukan halaman /members global). */
export function canPickProjectMembersInProjectForm(role: string): boolean {
  return role === "admin" || role === "pm";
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
