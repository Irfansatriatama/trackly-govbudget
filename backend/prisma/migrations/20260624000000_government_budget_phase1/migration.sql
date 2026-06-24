-- Phase 1: Government Budget Module
-- FiscalYear, GovProgram, GovSubProgram, GovernmentBudget, BudgetAmendment
-- Extend Unit with hierarchy, extend BudgetTransaction with gov fields

-- ─── Extend Unit with hierarchy fields ──────────────────────────────────────
ALTER TABLE "unit" ADD COLUMN IF NOT EXISTS "level"     TEXT;
ALTER TABLE "unit" ADD COLUMN IF NOT EXISTS "parentId"  TEXT;
ALTER TABLE "unit" ADD COLUMN IF NOT EXISTS "sortOrder" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "unit" ADD COLUMN IF NOT EXISTS "isActive"  BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS "unit_parentId_idx"  ON "unit"("parentId");
CREATE INDEX IF NOT EXISTS "unit_level_idx"     ON "unit"("level");
CREATE INDEX IF NOT EXISTS "unit_isActive_idx"  ON "unit"("isActive");

-- ─── FiscalYear ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "fiscal_year" (
  "id"        TEXT NOT NULL PRIMARY KEY,
  "year"      INTEGER NOT NULL,
  "status"    TEXT NOT NULL DEFAULT 'active',
  "startDate" TIMESTAMP(3),
  "endDate"   TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fiscal_year_year_key" UNIQUE ("year")
);

CREATE INDEX IF NOT EXISTS "fiscal_year_year_idx"   ON "fiscal_year"("year");
CREATE INDEX IF NOT EXISTS "fiscal_year_status_idx" ON "fiscal_year"("status");

-- ─── GovProgram ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "gov_program" (
  "id"          TEXT NOT NULL PRIMARY KEY,
  "code"        TEXT NOT NULL,
  "name"        TEXT NOT NULL,
  "description" TEXT,
  "isActive"    BOOLEAN NOT NULL DEFAULT true,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "gov_program_code_key" UNIQUE ("code")
);

CREATE INDEX IF NOT EXISTS "gov_program_code_idx"     ON "gov_program"("code");
CREATE INDEX IF NOT EXISTS "gov_program_isActive_idx" ON "gov_program"("isActive");

-- ─── GovSubProgram ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "gov_sub_program" (
  "id"        TEXT NOT NULL PRIMARY KEY,
  "programId" TEXT NOT NULL,
  "code"      TEXT NOT NULL,
  "name"      TEXT NOT NULL,
  "isActive"  BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "gov_sub_program_code_key" UNIQUE ("code")
);

CREATE INDEX IF NOT EXISTS "gov_sub_program_programId_idx" ON "gov_sub_program"("programId");
CREATE INDEX IF NOT EXISTS "gov_sub_program_code_idx"      ON "gov_sub_program"("code");

-- ─── GovernmentBudget ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "government_budget" (
  "id"                   TEXT NOT NULL PRIMARY KEY,
  "fiscalYearId"         TEXT NOT NULL,
  "orgUnitId"            TEXT NOT NULL,
  "programId"            TEXT,
  "subProgramId"         TEXT,
  "functionalCode"       TEXT,
  "economicCategory"     TEXT NOT NULL,
  "description"          TEXT,
  "initialAppropriation" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "finalAppropriation"   DECIMAL(15,2) NOT NULL DEFAULT 0,
  "isActive"             BOOLEAN NOT NULL DEFAULT true,
  "createdById"          TEXT,
  "createdAt"            TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"            TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS "government_budget_unique_idx"
  ON "government_budget"("fiscalYearId", "orgUnitId", "economicCategory",
    COALESCE("programId",''), COALESCE("subProgramId",''), COALESCE("functionalCode",''));

CREATE INDEX IF NOT EXISTS "government_budget_fiscalYearId_idx"     ON "government_budget"("fiscalYearId");
CREATE INDEX IF NOT EXISTS "government_budget_orgUnitId_idx"        ON "government_budget"("orgUnitId");
CREATE INDEX IF NOT EXISTS "government_budget_programId_idx"        ON "government_budget"("programId");
CREATE INDEX IF NOT EXISTS "government_budget_economicCategory_idx" ON "government_budget"("economicCategory");
CREATE INDEX IF NOT EXISTS "government_budget_functionalCode_idx"   ON "government_budget"("functionalCode");
CREATE INDEX IF NOT EXISTS "government_budget_isActive_idx"         ON "government_budget"("isActive");

-- ─── BudgetAmendment ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "budget_amendment" (
  "id"              TEXT NOT NULL PRIMARY KEY,
  "govBudgetId"     TEXT NOT NULL,
  "amendmentNumber" TEXT NOT NULL,
  "amount"          DECIMAL(15,2) NOT NULL,
  "justification"   TEXT NOT NULL,
  "referenceDoc"    TEXT,
  "status"          TEXT NOT NULL DEFAULT 'draft',
  "approvedById"    TEXT,
  "approvedAt"      TIMESTAMP(3),
  "createdById"     TEXT,
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "budget_amendment_amendmentNumber_key" UNIQUE ("amendmentNumber")
);

CREATE INDEX IF NOT EXISTS "budget_amendment_govBudgetId_idx"    ON "budget_amendment"("govBudgetId");
CREATE INDEX IF NOT EXISTS "budget_amendment_status_idx"          ON "budget_amendment"("status");
CREATE INDEX IF NOT EXISTS "budget_amendment_amendmentNumber_idx" ON "budget_amendment"("amendmentNumber");

-- ─── Extend BudgetTransaction with gov fields ────────────────────────────────
ALTER TABLE "budget_transaction" ADD COLUMN IF NOT EXISTS "govProgramId"     TEXT;
ALTER TABLE "budget_transaction" ADD COLUMN IF NOT EXISTS "govSubProgramId"  TEXT;
ALTER TABLE "budget_transaction" ADD COLUMN IF NOT EXISTS "functionalCode"   TEXT;
ALTER TABLE "budget_transaction" ADD COLUMN IF NOT EXISTS "economicCategory" TEXT;
ALTER TABLE "budget_transaction" ADD COLUMN IF NOT EXISTS "fiscalYearId"     TEXT;

CREATE INDEX IF NOT EXISTS "budget_transaction_govProgramId_idx"     ON "budget_transaction"("govProgramId");
CREATE INDEX IF NOT EXISTS "budget_transaction_functionalCode_idx"   ON "budget_transaction"("functionalCode");
CREATE INDEX IF NOT EXISTS "budget_transaction_economicCategory_idx" ON "budget_transaction"("economicCategory");
CREATE INDEX IF NOT EXISTS "budget_transaction_fiscalYearId_idx"     ON "budget_transaction"("fiscalYearId");
