import { PrismaService } from '../prisma/prisma.service';
import {
  isParkingLotKanbanColumn,
  taskStatusToKanbanColumn,
} from '../tasks/kanban-column';

export type ProjectTaskCountStats = {
  /** Task di Run-in Pipeline (excludes On Hold / Cancelled). */
  pipelineTotal: number;
  /** Task pipeline dengan status Completed. */
  pipelineCompleted: number;
  /** Semua task termasuk Parking Lot — untuk laporan. */
  allTotal: number;
  /** Alias pipelineCompleted — kompatibilitas API lama. */
  taskDone: number;
  /** Alias pipelineTotal — kompatibilitas API lama. */
  taskTotal: number;
  /** Jumlah per status DB mentah. */
  statusBreakdown: Record<string, number>;
};

const EMPTY: ProjectTaskCountStats = {
  pipelineTotal: 0,
  pipelineCompleted: 0,
  allTotal: 0,
  taskDone: 0,
  taskTotal: 0,
  statusBreakdown: {},
};

/**
 * Agregat task per projectId:
 * - pipeline* untuk progress bar (Parking Lot dikecualikan)
 * - allTotal + statusBreakdown untuk laporan
 */
export async function taskCountsByProjectId(
  prisma: PrismaService,
  projectIds: string[],
): Promise<Map<string, ProjectTaskCountStats>> {
  const map = new Map<string, ProjectTaskCountStats>();
  for (const id of projectIds) {
    map.set(id, { ...EMPTY, statusBreakdown: {} });
  }
  if (projectIds.length === 0) return map;

  const groups = await prisma.task.groupBy({
    by: ['projectId', 'status'],
    where: { projectId: { in: projectIds }, deletedAt: null },
    _count: { _all: true },
  });

  for (const g of groups) {
    const cur = map.get(g.projectId);
    if (!cur) continue;
    const count = g._count._all;
    const rawStatus = g.status ?? '';
    cur.statusBreakdown[rawStatus] =
      (cur.statusBreakdown[rawStatus] ?? 0) + count;
    cur.allTotal += count;

    const column = taskStatusToKanbanColumn(rawStatus);
    if (isParkingLotKanbanColumn(column)) continue;

    cur.pipelineTotal += count;
    if (column === 'completed') {
      cur.pipelineCompleted += count;
    }
  }

  for (const stats of map.values()) {
    stats.taskDone = stats.pipelineCompleted;
    stats.taskTotal = stats.pipelineTotal;
  }

  return map;
}
