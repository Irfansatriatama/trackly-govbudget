"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Bell } from "lucide-react";
import Link from "next/link";
import { formatRelativeTimeId } from "@/lib/format-relative-time";
import { notificationHref } from "@/lib/notification-href";

type NotifRow = {
  id: string;
  message: string;
  read: boolean;
  createdAt: string;
  entityType: string;
  entityId: string;
  projectId: string | null;
};

export function NotificationBell() {
  const qc = useQueryClient();

  const unreadQ = useQuery({
    queryKey: ["notifications-unread"],
    queryFn: async () => {
      const res = await api.get<{ count: number }>(
        "/api/notifications/unread-count",
      );
      return res.data.count;
    },
    refetchInterval: 30_000,
  });

  const recentQ = useQuery({
    queryKey: ["notifications-recent"],
    queryFn: async () => {
      const res = await api.get<{ data: NotifRow[] }>("/api/notifications", {
        params: { page: 1, take: 5 },
      });
      return res.data.data;
    },
    refetchInterval: 60_000,
  });

  const markOne = useMutation({
    mutationFn: (id: string) => api.patch(`/api/notifications/${id}/read`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notifications-recent"] });
      qc.invalidateQueries({ queryKey: ["notifications-unread"] });
      qc.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const count = typeof unreadQ.data === "number" ? unreadQ.data : 0;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Notifications"
        className={cn(
          buttonVariants({ variant: "ghost", size: "icon" }),
          "relative",
        )}
      >
        <Bell className="h-5 w-5" />
        {count > 0 ? (
          <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-medium text-white">
            {count > 9 ? "9+" : count}
          </span>
        ) : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-0">
        <div className="max-h-80 overflow-y-auto border-b border-zinc-100 p-2">
          {recentQ.data?.length ? (
            recentQ.data.map((n) => {
              const href = notificationHref(n);
              const inner = (
                <div
                  className={cn(
                    "rounded-md px-2 py-2 text-left text-sm",
                    n.read ? "text-zinc-500" : "bg-zinc-50 font-medium text-zinc-900",
                  )}
                >
                  <p className="line-clamp-2">{n.message}</p>
                  <p className="mt-1 text-xs text-zinc-400">
                    {formatRelativeTimeId(n.createdAt)}
                  </p>
                </div>
              );
              const mark = () => {
                if (!n.read) markOne.mutate(n.id);
              };
              if (href) {
                return (
                  <Link
                    key={n.id}
                    href={href}
                    className="block"
                    onClick={mark}
                  >
                    {inner}
                  </Link>
                );
              }
              return (
                <button
                  key={n.id}
                  type="button"
                  className="block w-full"
                  onClick={mark}
                >
                  {inner}
                </button>
              );
            })
          ) : (
            <p className="px-2 py-4 text-center text-sm text-zinc-500">
              Belum ada notifikasi
            </p>
          )}
        </div>
        <Link
          href="/notifications"
          className="block px-3 py-2.5 text-center text-sm font-medium text-zinc-700 hover:bg-zinc-50"
        >
          Lihat semua notifikasi
        </Link>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
