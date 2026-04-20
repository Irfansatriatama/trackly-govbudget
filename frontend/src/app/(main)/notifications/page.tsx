"use client";

import {
  useMutation,
  useInfiniteQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatRelativeTimeId } from "@/lib/format-relative-time";
import { notificationHref } from "@/lib/notification-href";

type N = {
  id: string;
  message: string;
  read: boolean;
  createdAt: string;
  entityType: string;
  entityId: string;
  projectId: string | null;
};

type PagePayload = {
  data: N[];
  meta: { total: number; page: number; take: number };
};

const TAKE = 20;

export default function NotificationsPage() {
  const qc = useQueryClient();
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<"all" | "unread">("all");

  const inf = useInfiniteQuery({
    queryKey: ["notifications", tab],
    queryFn: async ({ pageParam }) => {
      const res = await api.get<PagePayload>("/api/notifications", {
        params: {
          page: pageParam,
          take: TAKE,
          ...(tab === "unread" ? { unreadOnly: "1" } : {}),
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
  }, [inf, tab]);

  const markAll = useMutation({
    mutationFn: () => api.patch("/api/notifications/read-all"),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notifications"] });
      qc.invalidateQueries({ queryKey: ["notifications-unread"] });
      qc.invalidateQueries({ queryKey: ["notifications-recent"] });
      inf.refetch();
    },
  });

  const markOne = useMutation({
    mutationFn: (id: string) => api.patch(`/api/notifications/${id}/read`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notifications"] });
      qc.invalidateQueries({ queryKey: ["notifications-unread"] });
      qc.invalidateQueries({ queryKey: ["notifications-recent"] });
      inf.refetch();
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">Notifications</h2>
        <Button
          size="sm"
          variant="outline"
          onClick={() => markAll.mutate()}
          disabled={markAll.isPending}
        >
          Mark all read
        </Button>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as "all" | "unread")}>
        <TabsList>
          <TabsTrigger value="all">Semua</TabsTrigger>
          <TabsTrigger value="unread">Belum dibaca</TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="mt-3 space-y-2">
        {items.length === 0 ? (
          <p className="text-sm text-zinc-500">
            {tab === "unread"
              ? "Tidak ada notifikasi belum dibaca."
              : "Belum ada notifikasi."}
          </p>
        ) : (
          items.map((n) => {
            const href = notificationHref(n);
            const body = (
              <Card className={tab === "all" && n.read ? "opacity-60" : ""}>
                <CardContent className="py-3 text-sm">{n.message}</CardContent>
                <p className="px-6 pb-3 text-xs text-zinc-400">
                  {formatRelativeTimeId(n.createdAt)}
                </p>
              </Card>
            );
            const markIfNeeded = () => {
              if (!n.read) markOne.mutate(n.id);
            };
            if (href) {
              return (
                <Link
                  key={n.id}
                  href={href}
                  className="block text-left"
                  onClick={markIfNeeded}
                >
                  {body}
                </Link>
              );
            }
            return (
              <button
                key={n.id}
                type="button"
                className="block w-full text-left"
                onClick={markIfNeeded}
              >
                {body}
              </button>
            );
          })
        )}
        <div ref={sentinelRef} className="h-4" />
        {inf.isFetchingNextPage ? (
          <p className="text-center text-xs text-zinc-500">Loading more…</p>
        ) : null}
      </div>

      {inf.isError ? (
        <p className="text-center text-sm text-red-600">Failed to load.</p>
      ) : null}
    </div>
  );
}
