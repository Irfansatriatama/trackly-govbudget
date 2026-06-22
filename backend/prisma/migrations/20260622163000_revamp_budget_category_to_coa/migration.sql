-- Revamp BudgetCategoryMaster -> BudgetAccount (COA)

-- Drop old category master
DROP TABLE IF EXISTS "BudgetCategoryMaster";

-- Create COA table
CREATE TABLE "BudgetAccount" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "parentId" TEXT,
    "level" INTEGER NOT NULL,
    "accountType" TEXT NOT NULL,
    "normalBalance" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BudgetAccount_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BudgetAccount_code_key" ON "BudgetAccount"("code");
CREATE INDEX "BudgetAccount_parentId_idx" ON "BudgetAccount"("parentId");
CREATE INDEX "BudgetAccount_level_idx" ON "BudgetAccount"("level");
CREATE INDEX "BudgetAccount_accountType_idx" ON "BudgetAccount"("accountType");
CREATE INDEX "BudgetAccount_isActive_idx" ON "BudgetAccount"("isActive");
CREATE INDEX "BudgetAccount_sortOrder_idx" ON "BudgetAccount"("sortOrder");

ALTER TABLE "BudgetAccount" ADD CONSTRAINT "BudgetAccount_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "BudgetAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Link transactions to COA
ALTER TABLE "BudgetTransaction" ADD COLUMN "accountId" TEXT;
CREATE INDEX "BudgetTransaction_accountId_idx" ON "BudgetTransaction"("accountId");
ALTER TABLE "BudgetTransaction" ADD CONSTRAINT "BudgetTransaction_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "BudgetAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
