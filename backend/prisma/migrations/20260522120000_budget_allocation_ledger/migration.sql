-- AlterTable Budget: pos alokasi dengan ledger
ALTER TABLE "Budget" DROP CONSTRAINT IF EXISTS "Budget_period_key";
DROP INDEX IF EXISTS "Budget_period_key";

ALTER TABLE "Budget" ADD COLUMN IF NOT EXISTS "name" TEXT;
ALTER TABLE "Budget" ADD COLUMN IF NOT EXISTS "description" TEXT;
ALTER TABLE "Budget" ADD COLUMN IF NOT EXISTS "currentAmount" DECIMAL(15,2);
ALTER TABLE "Budget" ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Budget" ADD COLUMN IF NOT EXISTS "createdById" TEXT;

UPDATE "Budget"
SET
  "name" = COALESCE("name", "period"),
  "currentAmount" = COALESCE("currentAmount", "allocatedAmount"),
  "description" = COALESCE("description", "notes")
WHERE "deletedAt" IS NULL;

ALTER TABLE "Budget" ALTER COLUMN "name" SET NOT NULL;
ALTER TABLE "Budget" ALTER COLUMN "currentAmount" SET NOT NULL;
ALTER TABLE "Budget" ALTER COLUMN "currentAmount" SET DEFAULT 0;
ALTER TABLE "Budget" ALTER COLUMN "period" DROP NOT NULL;

ALTER TABLE "Budget" DROP COLUMN IF EXISTS "allocatedAmount";
ALTER TABLE "Budget" DROP COLUMN IF EXISTS "notes";

CREATE INDEX IF NOT EXISTS "Budget_isActive_idx" ON "Budget"("isActive");

-- CreateTable BudgetAllocationLog
CREATE TABLE IF NOT EXISTS "BudgetAllocationLog" (
    "id" TEXT NOT NULL,
    "budgetId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amount" DECIMAL(15,2) NOT NULL,
    "balanceBefore" DECIMAL(15,2) NOT NULL,
    "balanceAfter" DECIMAL(15,2) NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BudgetAllocationLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "BudgetAllocationLog_budgetId_idx" ON "BudgetAllocationLog"("budgetId");
CREATE INDEX IF NOT EXISTS "BudgetAllocationLog_actorId_idx" ON "BudgetAllocationLog"("actorId");
CREATE INDEX IF NOT EXISTS "BudgetAllocationLog_createdAt_idx" ON "BudgetAllocationLog"("createdAt");

ALTER TABLE "BudgetAllocationLog" ADD CONSTRAINT "BudgetAllocationLog_budgetId_fkey" FOREIGN KEY ("budgetId") REFERENCES "Budget"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BudgetAllocationLog" ADD CONSTRAINT "BudgetAllocationLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Budget" ADD CONSTRAINT "Budget_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Seed initial logs for existing budgets
INSERT INTO "BudgetAllocationLog" ("id", "budgetId", "actorId", "type", "amount", "balanceBefore", "balanceAfter", "description", "createdAt")
SELECT
  'bal_' || "id",
  "id",
  COALESCE("createdById", (SELECT "id" FROM "user" WHERE "role" = 'admin' LIMIT 1)),
  'increase',
  "currentAmount",
  0,
  "currentAmount",
  'Saldo awal migrasi',
  "createdAt"
FROM "Budget"
WHERE "deletedAt" IS NULL
  AND "currentAmount" > 0
  AND NOT EXISTS (
    SELECT 1 FROM "BudgetAllocationLog" l WHERE l."budgetId" = "Budget"."id"
  );

-- AlterTable BudgetTransaction
ALTER TABLE "BudgetTransaction" ADD COLUMN IF NOT EXISTS "budgetId" TEXT;
CREATE INDEX IF NOT EXISTS "BudgetTransaction_budgetId_idx" ON "BudgetTransaction"("budgetId");
ALTER TABLE "BudgetTransaction" ADD CONSTRAINT "BudgetTransaction_budgetId_fkey" FOREIGN KEY ("budgetId") REFERENCES "Budget"("id") ON DELETE SET NULL ON UPDATE CASCADE;
