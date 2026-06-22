"use client";

import type { BudgetTransactionApproverRow } from "@/lib/budget-types";

/** Ringkas: hanya progress (n/n), tanpa daftar nama approver. */
export function BudgetApprovalProgress({
  approvers,
}: {
  approvers?: BudgetTransactionApproverRow[];
}) {
  if (!approvers?.length) return null;

  const approvedCount = approvers.filter(
    (a) => a.decision === "approved",
  ).length;

  return (
    <span className="text-muted-foreground text-xs tabular-nums">
      ({approvedCount}/{approvers.length})
    </span>
  );
}
