-- CreateTable
CREATE TABLE "Budget" (
    "id" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "allocatedAmount" DECIMAL(15,2) NOT NULL,
    "year" INTEGER,
    "quarter" INTEGER,
    "month" INTEGER,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Budget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BudgetTransaction" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "totalAmount" DECIMAL(15,2) NOT NULL,
    "transactionDate" TIMESTAMP(3) NOT NULL,
    "requesterId" TEXT NOT NULL,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "rejectionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "BudgetTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BudgetItem" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "quantity" DECIMAL(15,4) NOT NULL,
    "unit" TEXT NOT NULL,
    "unitPrice" DECIMAL(15,2) NOT NULL,
    "subtotal" DECIMAL(15,2) NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "BudgetItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BudgetTransactionAttachment" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mimeType" TEXT,
    "size" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BudgetTransactionAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BudgetApprover" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,

    CONSTRAINT "BudgetApprover_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BudgetApprovalLog" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "approverId" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BudgetApprovalLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Budget_period_key" ON "Budget"("period");

-- CreateIndex
CREATE INDEX "Budget_period_idx" ON "Budget"("period");

-- CreateIndex
CREATE INDEX "Budget_year_idx" ON "Budget"("year");

-- CreateIndex
CREATE INDEX "Budget_deletedAt_idx" ON "Budget"("deletedAt");

-- CreateIndex
CREATE INDEX "BudgetTransaction_status_idx" ON "BudgetTransaction"("status");

-- CreateIndex
CREATE INDEX "BudgetTransaction_type_idx" ON "BudgetTransaction"("type");

-- CreateIndex
CREATE INDEX "BudgetTransaction_category_idx" ON "BudgetTransaction"("category");

-- CreateIndex
CREATE INDEX "BudgetTransaction_requesterId_idx" ON "BudgetTransaction"("requesterId");

-- CreateIndex
CREATE INDEX "BudgetTransaction_transactionDate_idx" ON "BudgetTransaction"("transactionDate");

-- CreateIndex
CREATE INDEX "BudgetTransaction_deletedAt_idx" ON "BudgetTransaction"("deletedAt");

-- CreateIndex
CREATE INDEX "BudgetItem_transactionId_idx" ON "BudgetItem"("transactionId");

-- CreateIndex
CREATE INDEX "BudgetTransactionAttachment_transactionId_idx" ON "BudgetTransactionAttachment"("transactionId");

-- CreateIndex
CREATE UNIQUE INDEX "BudgetApprover_userId_key" ON "BudgetApprover"("userId");

-- CreateIndex
CREATE INDEX "BudgetApprover_userId_idx" ON "BudgetApprover"("userId");

-- CreateIndex
CREATE INDEX "BudgetApprovalLog_transactionId_idx" ON "BudgetApprovalLog"("transactionId");

-- CreateIndex
CREATE INDEX "BudgetApprovalLog_approverId_idx" ON "BudgetApprovalLog"("approverId");

-- CreateIndex
CREATE INDEX "BudgetApprovalLog_createdAt_idx" ON "BudgetApprovalLog"("createdAt");

-- AddForeignKey
ALTER TABLE "BudgetTransaction" ADD CONSTRAINT "BudgetTransaction_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetItem" ADD CONSTRAINT "BudgetItem_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "BudgetTransaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetTransactionAttachment" ADD CONSTRAINT "BudgetTransactionAttachment_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "BudgetTransaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetApprover" ADD CONSTRAINT "BudgetApprover_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetApprover" ADD CONSTRAINT "BudgetApprover_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetApprovalLog" ADD CONSTRAINT "BudgetApprovalLog_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "BudgetTransaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetApprovalLog" ADD CONSTRAINT "BudgetApprovalLog_approverId_fkey" FOREIGN KEY ("approverId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
