-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "clientUserId" TEXT,
ADD COLUMN     "pmReporterId" TEXT,
ADD COLUMN     "taskNumber" INTEGER NOT NULL DEFAULT 0;
