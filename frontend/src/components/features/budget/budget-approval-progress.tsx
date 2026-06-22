"use client";

import type { BudgetTransactionApproverRow } from "@/lib/budget-types";

export function BudgetApprovalProgress({
  approvers,
}: {
  approvers?: BudgetTransactionApproverRow[];
}) {
  if (!approvers?.length) return null;

  const approvedCount = approvers.filter((a) => a.decision === "approved").length;

  return (
    <div className="space-y-1 text-xs">
      <p className="text-muted-foreground font-medium">
        Menunggu persetujuan ({approvedCount}/{approvers.length}):
      </p>
      <ul className="space-y-0.5">
        {approvers.map((a) => (
          <li key={a.id} className="flex items-center gap-1.5">
            {a.decision === "approved" ? (
              <span className="text-emerald-600">✓</span>
            ) : a.decision === "rejected" ? (
              <span className="text-destructive">✕</span>
            ) : (
              <span className="text-amber-600">⏳</span>
            )}
            <span>{a.user.name}</span>
            <span className="text-muted-foreground">
              {a.decision === "approved"
                ? "— Disetujui"
                : a.decision === "rejected"
                  ? "— Ditolak"
                  : "— Menunggu"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
