-- TaskChecklist → TaskChecklistGroup + TaskChecklistItem; add Task.shareToken, TaskComment.editedAt

-- AlterTable
ALTER TABLE "Task" ADD COLUMN "shareToken" TEXT;

-- AlterTable
ALTER TABLE "TaskComment" ADD COLUMN "editedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "TaskChecklistGroup" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT 'Checklist',
    "order" INTEGER NOT NULL DEFAULT 0,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "TaskChecklistGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskChecklistItem" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "order" INTEGER NOT NULL DEFAULT 0,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "TaskChecklistItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TaskChecklistGroup_taskId_idx" ON "TaskChecklistGroup"("taskId");

-- CreateIndex
CREATE INDEX "TaskChecklistItem_taskId_idx" ON "TaskChecklistItem"("taskId");

-- CreateIndex
CREATE INDEX "TaskChecklistItem_groupId_idx" ON "TaskChecklistItem"("groupId");




-- Migrate legacy TaskChecklist rows (one default group per task, preserve item ids)
INSERT INTO "TaskChecklistGroup" ("id", "taskId", "title", "order", "deletedAt")
SELECT
    'migrated_grp_' || c."taskId",
    c."taskId",
    'Checklist',
    0,
    NULL
FROM (
    SELECT DISTINCT "taskId" FROM "TaskChecklist"
) AS c;

INSERT INTO "TaskChecklistItem" ("id", "taskId", "groupId", "text", "done", "order", "deletedAt")
SELECT
    c."id",
    c."taskId",
    'migrated_grp_' || c."taskId",
    c."text",
    c."done",
    c."order",
    c."deletedAt"
FROM "TaskChecklist" c;


-- DropTable
DROP TABLE "TaskChecklist";

-- CreateIndex
CREATE UNIQUE INDEX "Task_shareToken_key" ON "Task"("shareToken");
