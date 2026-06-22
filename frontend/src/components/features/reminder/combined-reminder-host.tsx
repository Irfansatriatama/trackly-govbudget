"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { CombinedReminderModal } from "@/components/features/reminder/combined-reminder-modal";
import { BudgetTransactionApprovalDialog } from "@/components/features/budget/budget-transaction-approval-dialog";
import { TaskDetailSheet } from "@/components/features/tasks/TaskDetailSheet";
import { api } from "@/lib/api/client";
import { useSession } from "@/lib/auth-client";
import { canAccessBudget } from "@/lib/budget-access";
import type {
  BudgetPendingApprovalRow,
  BudgetTransactionRow,
} from "@/lib/budget-types";
import { useBudgetApprovalReminder } from "@/lib/hooks/use-budget-approval-reminder";
import { useReminderModal } from "@/lib/hooks/use-reminder-modal";
import type { ReminderTaskItem } from "@/lib/hooks/use-reminder-modal";

export function CombinedReminderHost() {
  const qc = useQueryClient();
  const { data: session } = useSession();
  const role = (session?.user as { role?: string } | undefined)?.role ?? "";
  const budgetEnabled = canAccessBudget(role);

  const taskReminder = useReminderModal();
  const budgetReminder = useBudgetApprovalReminder({ enabled: budgetEnabled });

  const isOpen = taskReminder.isOpen || budgetReminder.isOpen;

  const onClose = () => {
    taskReminder.onClose();
    budgetReminder.onClose();
  };

  const onSnooze = (durationHours: number) => {
    taskReminder.onSnooze(durationHours);
    if (budgetEnabled) budgetReminder.onSnooze(durationHours);
  };

  // Task detail state
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null);
  const [detailProjectId, setDetailProjectId] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  // Budget approval state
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
      await api.post(`/api/budget/transactions/${id}/approve`, {
        note,
        budgetId,
      });
    },
    onSuccess: () => {
      toast.success("Transaksi disetujui.");
      setApprovalOpen(false);
      setApprovalTx(null);
      invalidateBudget();
      void budgetReminder.refetch();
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
      void budgetReminder.refetch();
    },
    onError: () => toast.error("Gagal menolak transaksi."),
  });

  async function openApproval(item: BudgetPendingApprovalRow) {
    setLoadingTxId(item.id);
    onClose();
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

  function openTaskDetail(task: ReminderTaskItem) {
    setDetailTaskId(task.id);
    setDetailProjectId(task.project.id);
    setDetailOpen(true);
    onClose();
  }

  return (
    <>
      <CombinedReminderModal
        isOpen={isOpen}
        onClose={onClose}
        onSnooze={onSnooze}
        deadlineTasks={taskReminder.deadlineTasks}
        awaitingTasks={taskReminder.awaitingTasks}
        budgetItems={budgetReminder.items}
        isLoading={
          taskReminder.isLoading ||
          budgetReminder.isLoading ||
          loadingTxId !== null
        }
        canShowBudget={budgetEnabled}
        onOpenTask={openTaskDetail}
        onApproveNow={(item) => void openApproval(item)}
      />

      {detailTaskId ? (
        <TaskDetailSheet
          taskId={detailTaskId}
          projectId={detailProjectId ?? ""}
          open={detailOpen}
          onOpenChange={(o) => {
            setDetailOpen(o);
            if (!o) {
              setDetailTaskId(null);
              setDetailProjectId(null);
              void taskReminder.refetch();
            }
          }}
          presentation="trackly"
        />
      ) : null}

      {budgetEnabled ? (
        <>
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
              if (approvalTx)
                await rejectMut.mutateAsync({ id: approvalTx.id, note });
            }}
          />
        </>
      ) : null}
    </>
  );
}
