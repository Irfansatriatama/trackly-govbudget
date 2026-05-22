import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  isParkingLotKanbanColumn,
  taskStatusToKanbanColumn,
} from '../tasks/kanban-column';

type ProgressDbClient = Prisma.TransactionClient | PrismaService;

/** Progress bar: hanya task Run-in Pipeline; Parking Lot tidak dihitung. */
export async function recalcProjectProgress(
  prisma: ProgressDbClient,
  projectId: string,
) {
  const tasks = await prisma.task.findMany({
    where: { projectId, deletedAt: null },
    select: { status: true },
  });
  const pipelineTasks = tasks.filter(
    (t) => !isParkingLotKanbanColumn(taskStatusToKanbanColumn(t.status)),
  );
  if (!pipelineTasks.length) {
    await prisma.project.update({
      where: { id: projectId },
      data: { progress: 0 },
    });
    return;
  }
  const done = pipelineTasks.filter(
    (t) => taskStatusToKanbanColumn(t.status) === 'completed',
  ).length;
  const progress = Math.round((done / pipelineTasks.length) * 10000) / 100;
  await prisma.project.update({
    where: { id: projectId },
    data: { progress },
  });
}
