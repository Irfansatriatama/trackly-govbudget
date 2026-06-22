-- CreateTable Unit
CREATE TABLE "Unit" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Unit_pkey" PRIMARY KEY ("id")
);

-- CreateTable UserUnit
CREATE TABLE "UserUnit" (
    "userId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,

    CONSTRAINT "UserUnit_pkey" PRIMARY KEY ("userId","unitId")
);

-- CreateTable BudgetTransactionApprover
CREATE TABLE "BudgetTransactionApprover" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "decision" TEXT,
    "note" TEXT,
    "budgetId" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BudgetTransactionApprover_pkey" PRIMARY KEY ("id")
);

-- AlterTable BudgetTransaction
ALTER TABLE "BudgetTransaction" ADD COLUMN "transactionNumber" TEXT;
ALTER TABLE "BudgetTransaction" ADD COLUMN "requesterName" TEXT;
ALTER TABLE "BudgetTransaction" ADD COLUMN "unitId" TEXT;
ALTER TABLE "BudgetTransaction" ADD COLUMN "invoiceTitle" TEXT;
ALTER TABLE "BudgetTransaction" ADD COLUMN "invoiceNumber" TEXT;
ALTER TABLE "BudgetTransaction" ADD COLUMN "invoiceDate" TIMESTAMP(3);
ALTER TABLE "BudgetTransaction" ADD COLUMN "invoiceDocumentUrl" TEXT;
ALTER TABLE "BudgetTransaction" ADD COLUMN "taxInvoiceNumber" TEXT;
ALTER TABLE "BudgetTransaction" ADD COLUMN "receiptNumber" TEXT;
ALTER TABLE "BudgetTransaction" ADD COLUMN "invoiceNotes" TEXT;

-- Backfill requesterName from user
UPDATE "BudgetTransaction" bt
SET "requesterName" = u."name"
FROM "user" u
WHERE bt."requesterId" = u."id" AND bt."requesterName" IS NULL;

UPDATE "BudgetTransaction"
SET "requesterName" = 'Unknown'
WHERE "requesterName" IS NULL;

-- Backfill transactionNumber for existing rows
WITH numbered AS (
  SELECT
    "id",
    'TRX-' || to_char("createdAt", 'YYYYMM') || '-' || lpad(
      row_number() OVER (
        PARTITION BY to_char("createdAt", 'YYYYMM')
        ORDER BY "createdAt", "id"
      )::text,
      3,
      '0'
    ) AS trx_num
  FROM "BudgetTransaction"
  WHERE "transactionNumber" IS NULL
)
UPDATE "BudgetTransaction" bt
SET "transactionNumber" = numbered.trx_num
FROM numbered
WHERE bt."id" = numbered."id";

ALTER TABLE "BudgetTransaction" ALTER COLUMN "transactionNumber" SET NOT NULL;
ALTER TABLE "BudgetTransaction" ALTER COLUMN "requesterName" SET NOT NULL;

-- Migrate pending_approval status to awaiting_approval
UPDATE "BudgetTransaction" SET "status" = 'awaiting_approval' WHERE "status" = 'pending_approval';

-- CreateIndex
CREATE UNIQUE INDEX "Unit_name_key" ON "Unit"("name");

-- CreateIndex
CREATE INDEX "Unit_name_idx" ON "Unit"("name");

-- CreateIndex
CREATE INDEX "UserUnit_userId_idx" ON "UserUnit"("userId");

-- CreateIndex
CREATE INDEX "UserUnit_unitId_idx" ON "UserUnit"("unitId");

-- CreateIndex
CREATE UNIQUE INDEX "BudgetTransaction_transactionNumber_key" ON "BudgetTransaction"("transactionNumber");

-- CreateIndex
CREATE INDEX "BudgetTransaction_unitId_idx" ON "BudgetTransaction"("unitId");

-- CreateIndex
CREATE INDEX "BudgetTransaction_transactionNumber_idx" ON "BudgetTransaction"("transactionNumber");

-- CreateIndex
CREATE INDEX "BudgetTransactionApprover_transactionId_idx" ON "BudgetTransactionApprover"("transactionId");

-- CreateIndex
CREATE INDEX "BudgetTransactionApprover_userId_idx" ON "BudgetTransactionApprover"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "BudgetTransactionApprover_transactionId_userId_key" ON "BudgetTransactionApprover"("transactionId", "userId");
