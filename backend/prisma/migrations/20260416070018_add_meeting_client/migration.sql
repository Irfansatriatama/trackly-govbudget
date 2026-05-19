-- AlterTable
ALTER TABLE "Meeting" ADD COLUMN     "clientId" TEXT;

-- CreateIndex
CREATE INDEX "Meeting_clientId_idx" ON "Meeting"("clientId");
