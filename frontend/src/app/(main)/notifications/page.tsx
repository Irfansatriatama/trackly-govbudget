"use client";

import {
  useMutation,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { formatRelativeTimeId } from "@/lib/format-relative-time";
import { notificationHref } from "@/lib/notification-href";
import { NotificationEntry } from "@/components/notifications/notification-entry";
import { BudgetTransactionApprovalDialog } from "@/components/features/budget/budget-transaction-approval-dialog";
import { Check, CheckCircle2, Loader2, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSession } from "@/lib/auth-client";
import { canAccessBudget } from "@/lib/budget-access";
import type {
  BudgetPendingApprovalRow,
  BudgetTransactionRow,
} from "@/lib/budget-types";
import { budgetTypeLabel } from "@/lib/budget-constants";
import { toast } from "sonner";

type N = {
  id: string;
  message: string;
  read: boolean;
  createdAt: string;
  entityType: string;
  entityId: string;
  action?: string;
  projectId: string | null;
  actorName?: string | null;
  actorAvatar?: string | null;
  projectName?: string | null;
};

type PagePayload = {
  data: N[];
  meta: { total: number; page: number; take: number };
};

const TAKE = 20;

function fmtMoney(n: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(n);
}

function BudgetApprovalTab({
  canAccessBudgetFeature,
}: {
  canAccessBudgetFeature: boolean;
}) {
  const qc = useQueryClient();
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [approvalTx, setApprovalTx] = useState<BudgetTransactionRow | null>(
    null,
  );
  const [loadingTxId, setLoadingTxId] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["budget", "pending-approvals"],
    queryFn: async () => {
      const res = await api.get<BudgetPendingApprovalRow[]>(
        "/api/budget/pending-approvals",
      );
      return res.data;
    },
    enabled: canAccessBudgetFeature,
  });

  const items = q.data ?? [];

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
      void q.refetch();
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
      void q.refetch();
    },
    onError: () => toast.error("Gagal menolak transaksi."),
  });

  async function openApproval(item: BudgetPendingApprovalRow) {
    setLoadingTxId(item.id);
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

  if (!canAccessBudgetFeature) {
    return (
      <div className="rounded-xl border border-dashed bg-muted/20 px-4 py-12 text-center">
        <p className="text-sm font-medium text-foreground">
          Tidak ada akses ke fitur approval budget
        </p>
      </div>
    );
  }

  if (q.isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Memuat…
      </div>
    );
  }

  if (q.isError) {
    return (
      <p className="text-center text-sm text-destructive py-8">
        Gagal memuat data approval.
      </p>
    );
  }

  return (
    <>
      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-muted/20 px-4 py-12 text-center">
          <p className="text-sm font-medium text-foreground">
            Tidak ada transaksi yang menunggu approval
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Semua transaksi sudah diproses
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const isLoading = loadingTxId === item.id;
            return (
              <div
                key={item.id}
                className="rounded-xl border border-border bg-card p-4 shadow-sm"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-foreground">{item.title}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {item.transactionNumber} · {item.requesterName}
                      {item.unit?.name ? ` · ${item.unit.name}` : ""}
                    </p>
                    <p className="mt-1 text-sm font-medium text-foreground">
                      {fmtMoney(item.totalAmount)}{" "}
                      <span className="text-xs font-normal text-muted-foreground">
                        ({budgetTypeLabel(item.type)})
                      </span>
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    className="shrink-0 gap-1.5"
                    disabled={isLoading || loadingTxId !== null}
                    onClick={() => void openApproval(item)}
                  >
                    {isLoading ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="size-4" />
                    )}
                    Approve / Tolak
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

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
  );
}

export default function NotificationsPage() {
  const qc = useQueryClient();
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [mainTab, setMainTab] = useState<"notifications" | "approval">(
    "notifications",
  );
  const [notifTab, setNotifTab] = useState<"all" | "unread">("all");
  const [confirmDeleteReadOpen, setConfirmDeleteReadOpen] = useState(false);

  const { data: session } = useSession();
  const role = (session?.user as { role?: string } | undefined)?.role ?? "";
  const canShowApproval = canAccessBudget(role);

  const unreadCountQ = useQuery({
    queryKey: ["notifications-unread"],
    queryFn: async () => {
      const res = await api.get<{ count: number }>(
        "/api/notifications/unread-count",
      );
      return res.data.count;
    },
  });

  const inf = useInfiniteQuery({
    queryKey: ["notifications", notifTab],
    queryFn: async ({ pageParam }) => {
      const res = await api.get<PagePayload>("/api/notifications", {
        params: {
          page: pageParam,
          take: TAKE,
          ...(notifTab === "unread" ? { unreadOnly: "1" } : {}),
        },
      });
      return res.data;
    },
    initialPageParam: 1,
    getNextPageParam: (last) => {
      const { page, take, total } = last.meta;
      if (page * take >= total) return undefined;
      return page + 1;
    },
  });

  const items = inf.data?.pages.flatMap((p) => p.data) ?? [];
  const unreadTotal =
    typeof unreadCountQ.data === "number" ? unreadCountQ.data : 0;

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !inf.hasNextPage || inf.isFetchingNextPage) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) inf.fetchNextPage();
      },
      { rootMargin: "120px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [inf, notifTab]);

  const invalidateNotifications = () => {
    qc.invalidateQueries({ queryKey: ["notifications"] });
    qc.invalidateQueries({ queryKey: ["notifications-unread"] });
    qc.invalidateQueries({ queryKey: ["notifications-recent"] });
  };

  const markAll = useMutation({
    mutationFn: () => api.patch("/api/notifications/read-all"),
    onSuccess: () => {
      invalidateNotifications();
      inf.refetch();
    },
  });

  const markOne = useMutation({
    mutationFn: (id: string) => api.patch(`/api/notifications/${id}/read`),
    onSuccess: () => {
      invalidateNotifications();
      inf.refetch();
    },
  });

  const deleteOne = useMutation({
    mutationFn: (id: string) => api.delete(`/api/notifications/${id}`),
    onSuccess: () => {
      invalidateNotifications();
      inf.refetch();
    },
  });

  const deleteAllRead = useMutation({
    mutationFn: () => api.delete("/api/notifications/read"),
    onSuccess: () => {
      invalidateNotifications();
      inf.refetch();
    },
  });

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Notifikasi</h1>
          {unreadTotal > 0 ? (
            <p className="text-sm text-muted-foreground">
              Anda punya{" "}
              <span className="font-semibold text-primary">{unreadTotal}</span>{" "}
              belum dibaca
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              Semua pemberitahuan sudah dibaca
            </p>
          )}
        </div>
        {mainTab === "notifications" ? (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              className="gap-2"
              onClick={() => markAll.mutate()}
              disabled={markAll.isPending || unreadTotal === 0}
            >
              {markAll.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Check className="h-4 w-4" aria-hidden />
              )}
              Tandai semua dibaca
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="gap-2 text-destructive hover:bg-destructive/5 hover:text-destructive"
              onClick={() => setConfirmDeleteReadOpen(true)}
              disabled={deleteAllRead.isPending || notifTab === "unread"}
            >
              {deleteAllRead.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Trash2 className="h-4 w-4" aria-hidden />
              )}
              Hapus yang sudah dibaca
            </Button>
          </div>
        ) : null}
      </div>

      <Tabs
        value={mainTab}
        onValueChange={(v) => setMainTab(v as "notifications" | "approval")}
      >
        <TabsList className="h-auto flex-wrap gap-1 p-1">
          <TabsTrigger value="notifications" className="px-3 py-1.5">
            Notifikasi Project
          </TabsTrigger>
          {canShowApproval ? (
            <TabsTrigger value="approval" className="px-3 py-1.5">
              Approval Budget
            </TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent value="notifications" className="mt-4 space-y-4">
          <Tabs
            value={notifTab}
            onValueChange={(v) => setNotifTab(v as "all" | "unread")}
          >
            <TabsList className="h-auto flex-wrap gap-1 p-1">
              <TabsTrigger value="all" className="px-3 py-1.5">
                Semua
              </TabsTrigger>
              <TabsTrigger value="unread" className="gap-2 px-3 py-1.5">
                Belum dibaca
                {unreadTotal > 0 ? (
                  <span
                    className={cn(
                      "inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground",
                      notifTab === "unread" && "ring-2 ring-primary-foreground/30",
                    )}
                  >
                    {unreadTotal > 99 ? "99+" : unreadTotal}
                  </span>
                ) : null}
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="space-y-3">
            {items.length === 0 ? (
              <div className="rounded-xl border border-dashed bg-muted/20 px-4 py-12 text-center">
                <p className="text-sm font-medium text-foreground">
                  {notifTab === "unread"
                    ? "Tidak ada notifikasi belum dibaca"
                    : "Belum ada notifikasi"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Pemberitahuan baru akan muncul di sini
                </p>
              </div>
            ) : (
              items.map((n) => {
                const href = notificationHref(n);
                const markIfNeeded = () => {
                  if (!n.read) markOne.mutate(n.id);
                };

                const markingThis =
                  markOne.isPending && markOne.variables === n.id;
                const deletingThis =
                  deleteOne.isPending && deleteOne.variables === n.id;

                const markButton = !n.read ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-auto min-h-[2.75rem] w-11 shrink-0 self-stretch border-dashed text-muted-foreground hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
                    title="Tandai dibaca"
                    aria-label="Tandai dibaca"
                    disabled={markOne.isPending}
                    onClick={() => markOne.mutate(n.id)}
                  >
                    {markingThis ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Check className="h-4 w-4" />
                    )}
                  </Button>
                ) : null;

                return (
                  <div
                    key={n.id}
                    className="flex gap-2 motion-safe:transition-transform motion-safe:duration-150 active:scale-[0.995]"
                  >
                    <NotificationEntry
                      message={n.message}
                      timeLabel={formatRelativeTimeId(n.createdAt)}
                      read={n.read}
                      entityType={n.entityType}
                      action={n.action}
                      actorName={n.actorName}
                      actorAvatar={n.actorAvatar}
                      projectName={n.projectName}
                      variant="page"
                      href={href}
                      onActivate={markIfNeeded}
                      onDelete={() => deleteOne.mutate(n.id)}
                      isDeleting={deletingThis}
                      className={cn(
                        "min-h-[4.25rem] flex-1",
                        notifTab === "all" && n.read && "opacity-80",
                        "motion-safe:transition-[transform,box-shadow]",
                        "hover:shadow-md",
                      )}
                    />
                    {markButton}
                  </div>
                );
              })
            )}
            <div ref={sentinelRef} className="h-4" />
            {inf.isFetchingNextPage ? (
              <p className="flex items-center justify-center gap-2 text-center text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Memuat…
              </p>
            ) : null}
          </div>

          {inf.isError ? (
            <p className="text-center text-sm text-destructive">
              Gagal memuat notifikasi.
            </p>
          ) : null}
        </TabsContent>

        {canShowApproval ? (
          <TabsContent value="approval" className="mt-4">
            <BudgetApprovalTab canAccessBudgetFeature={canShowApproval} />
          </TabsContent>
        ) : null}
      </Tabs>

      <AlertDialog
        open={confirmDeleteReadOpen}
        onOpenChange={setConfirmDeleteReadOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Hapus notifikasi yang sudah dibaca?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Semua notifikasi yang sudah ditandai dibaca akan dihapus permanen.
              Tindakan ini tidak bisa dibatalkan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-600/90"
              onClick={() => {
                deleteAllRead.mutate(undefined, {
                  onSettled: () => setConfirmDeleteReadOpen(false),
                });
              }}
            >
              Hapus
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
