"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.taskCountsByProjectId = taskCountsByProjectId;
async function taskCountsByProjectId(prisma, projectIds) {
    const map = new Map();
    for (const id of projectIds) {
        map.set(id, { taskDone: 0, taskTotal: 0 });
    }
    if (projectIds.length === 0)
        return map;
    const [doneGroups, totalGroups] = await Promise.all([
        prisma.task.groupBy({
            by: ['projectId'],
            where: {
                projectId: { in: projectIds },
                deletedAt: null,
                OR: [{ status: 'done' }, { status: 'completed' }],
            },
            _count: { _all: true },
        }),
        prisma.task.groupBy({
            by: ['projectId'],
            where: { projectId: { in: projectIds }, deletedAt: null },
            _count: { _all: true },
        }),
    ]);
    for (const g of totalGroups) {
        const cur = map.get(g.projectId);
        if (cur)
            cur.taskTotal = g._count._all;
    }
    for (const g of doneGroups) {
        const cur = map.get(g.projectId);
        if (cur)
            cur.taskDone = g._count._all;
    }
    return map;
}
//# sourceMappingURL=project-task-counts.js.map