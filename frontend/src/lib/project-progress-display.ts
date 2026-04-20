/**
 * Persentase progress untuk UI: selaras dengan backend `recalcProjectProgress`
 * (done|completed / total task). Jika belum ada task, pakai nilai `progress` di proyek.
 */
export function projectDisplayProgressPercent(project: {
  progress?: number | null;
  taskDone?: number;
  taskTotal?: number;
}): number {
  const total = project.taskTotal ?? 0;
  const done = project.taskDone ?? 0;
  if (total > 0) {
    return Math.min(100, Math.max(0, Math.round((done / total) * 100)));
  }
  const p = project.progress;
  if (p != null && Number.isFinite(Number(p))) {
    return Math.min(100, Math.max(0, Math.round(Number(p))));
  }
  return 0;
}
