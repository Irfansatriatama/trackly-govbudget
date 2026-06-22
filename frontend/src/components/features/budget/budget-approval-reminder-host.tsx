"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { BudgetApprovalReminderModal } from "@/components/features/budget/budget-approval-reminder-modal";
import { BudgetTransactionApprovalDialog } from "@/components/features/budget/budget-transaction-approval-dialog";
import { api } from "@/lib/api/client";
import { useSession } from "@/lib/auth-client";
import { canAccessBudget } from "@/lib/budget-access";
import type {
  BudgetPendingApprovalRow,
  BudgetTransactionRow,
} from "@/lib/budget-types";
import { useBudgetApprovalReminder } from "@/lib/hooks/use-budget-approval-reminder";

export function BudgetApprovalReminderHost() {
  const qc = useQueryClient();
  const { data: session } = useSession();
  const role = (session?.user as { role?: string } | undefined)?.role;
  const enabled = canAccessBudget(role);

  const reminder = useBudgetApprovalReminder({ enabled });
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [approvalTx, setApprovalTx] = useState<BudgetTransactionRow | null>(
    null,
  );
  const [loadingTxId, setLoadingTxId] = useState<string | null>(null);

  const invalidateBudget = () => {
    void qc.invalidateQueries({ queryKey: ["budget"] });
  };

  const approveMut = useMutation({
    mutationFn: async ({
      id,
      note,
      budgetId,
    }: {
      id: string;
      note?: string;
      budgetId?: string;
    }) => {
      await api.post(`/api/budget/transactions/${id}/approve`, { note, budgetId });
    },
    onSuccess: () => {
      toast.success("Transaksi disetujui.");
      setApprovalOpen(false);
      setApprovalTx(null);
      invalidateBudget();
      void reminder.refetch();
    },
    onError: () => toast.error("Gagal menyetujui transaksi."),
  });

  const rejectMut = useMutation({
    mutationFn: async ({ id, note }: { id: string; note: string }) => {
      await api.post(`/api/budget/transactions/${id}/reject`, { note });
    },
    onSuccess: () => {
      toast.success("Transaksi ditolak.");
      setApprovalOpen(false);
      setApprovalTx(null);
      invalidateBudget();
      void reminder.refetch();
    },
    onError: () => toast.error("Gagal menolak transaksi."),
  });

  async function openApproval(item: BudgetPendingApprovalRow) {
    setLoadingTxId(item.id);
    reminder.onClose();
    try {
      const res = await api.get<BudgetTransactionRow>(
        `/api/budget/transactions/${item.id}`,
      );
      setApprovalTx(res.data);
      setApprovalOpen(true);
    } catch {
      toast.error("Gagal memuat detail transaksi.");
    } finally {
      setLoadingTxId(null);
    }
  }

  if (!enabled) return null;

  return (
    <>
      <BudgetApprovalReminderModal
        isOpen={reminder.isOpen}
        onClose={reminder.onClose}
        onSnooze={reminder.onSnooze}
        items={reminder.items}
        isLoading={reminder.isLoading || loadingTxId !== null}
        onApproveNow={(item) => void openApproval(item)}
      />

      <BudgetTransactionApprovalDialog
        open={approvalOpen}
        onOpenChange={(open) => {
          setApprovalOpen(open);
          if (!open) setApprovalTx(null);
        }}
        transaction={approvalTx}
        acting={approveMut.isPending || rejectMut.isPending}
        onApprove={async ({ note, budgetId }) => {
          if (approvalTx) {
            await approveMut.mutateAsync({
              id: approvalTx.id,
              note,
              budgetId,
            });
          }
        }}
        onReject={async (note) => {
          if (approvalTx) await rejectMut.mutateAsync({ id: approvalTx.id, note });
        }}
      />
    </>
  );
}
