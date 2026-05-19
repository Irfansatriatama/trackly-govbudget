-- AlterTable
ALTER TABLE "user" ADD COLUMN "clientId" TEXT;

-- CreateIndex
CREATE INDEX "user_clientId_idx" ON "user"("clientId");
