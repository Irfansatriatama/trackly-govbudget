-- CreateTable
CREATE TABLE "TaskReference" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "referenceId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskReference_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TaskReference_taskId_idx" ON "TaskReference"("taskId");

-- CreateIndex
CREATE INDEX "TaskReference_referenceId_idx" ON "TaskReference"("referenceId");

-- CreateIndex
CREATE INDEX "TaskReference_createdById_idx" ON "TaskReference"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "TaskReference_taskId_referenceId_key" ON "TaskReference"("taskId", "referenceId");

-- AddForeignKey
ALTER TABLE "TaskReference" ADD CONSTRAINT "TaskReference_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskReference" ADD CONSTRAINT "TaskReference_referenceId_fkey" FOREIGN KEY ("referenceId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskReference" ADD CONSTRAINT "TaskReference_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
