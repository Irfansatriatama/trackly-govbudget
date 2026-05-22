"use client";

import {
  Bell,
  Building2,
  CalendarDays,
  FolderKanban,
  LayoutList,
  MessageSquare,
  Timer,
  UserPlus,
  Wallet,
  Wrench,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const ENTITY_ICONS: Record<string, LucideIcon> = {
  task: LayoutList,
  sprint: Timer,
  meeting: CalendarDays,
  maintenance: Wrench,
  discussion: MessageSquare,
  member: UserPlus,
  client: Building2,
  project: FolderKanban,
  asset: FolderKanban,
  budget: Wallet,
};

export function notificationEntityIcon(entityType: string): LucideIcon {
  return ENTITY_ICONS[entityType] ?? Bell;
}

type Variant = "dropdown" | "page";

type Props = {
  message: string;
  timeLabel: string;
  read: boolean;
  entityType: string;
  variant: Variant;
  className?: string;
};

export function NotificationEntry({
  message,
  timeLabel,
  read,
  entityType,
  variant,
  className,
}: Props) {
  const Icon = notificationEntityIcon(entityType);
  const compact = variant === "dropdown";

  return (
    <div
      className={cn(
        "relative flex gap-3 rounded-xl border transition-all duration-200 ease-out",
        "motion-safe:transition-[box-shadow,transform,background-color,border-color]",
        read
          ? "border-border/70 bg-muted/25 text-muted-foreground hover:bg-muted/40"
          : cn(
              "border-primary/30 bg-primary/[0.07] text-foreground shadow-sm",
              "ring-1 ring-primary/15 hover:border-primary/40 hover:bg-primary/[0.09]",
              "hover:shadow-md dark:bg-primary/[0.12] dark:ring-primary/25",
            ),
        compact ? "p-2.5 pl-3" : "p-4 pl-4",
        !read && "pl-3.5 sm:pl-4",
        className,
      )}
    >
      {!read ? (
        <>
          <span
            className={cn(
              "absolute top-1/2 w-1 -translate-y-1/2 rounded-full bg-primary shadow-[0_0_10px_hsl(var(--primary)/0.45)]",
              "motion-safe:animate-pulse",
              compact ? "left-1.5 h-8" : "left-2 h-10 sm:h-12",
            )}
            aria-hidden
          />
          <span className="sr-only">Belum dibaca</span>
        </>
      ) : null}

      <div
        className={cn(
          "flex shrink-0 items-center justify-center rounded-full",
          compact ? "h-8 w-8" : "h-10 w-10",
          read
            ? "bg-muted text-muted-foreground"
            : "bg-primary/15 text-primary dark:bg-primary/20",
        )}
      >
        <Icon className={cn(compact ? "h-4 w-4" : "h-[18px] w-[18px]")} />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <p
            className={cn(
              "min-w-0 flex-1 leading-snug",
              compact ? "line-clamp-2 text-[13px]" : "line-clamp-3 text-sm",
              !read && "font-semibold tracking-tight text-foreground",
            )}
          >
            {message}
          </p>
          {!read && !compact ? (
            <span className="inline-flex shrink-0 items-center rounded-md bg-primary px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary-foreground shadow-sm">
              Baru
            </span>
          ) : null}
        </div>
        <p
          className={cn(
            "mt-1 flex items-center gap-1.5 text-muted-foreground",
            compact ? "text-[11px]" : "text-xs",
          )}
        >
          {!read && compact ? (
            <span
              className="inline-flex h-2 w-2 shrink-0 rounded-full bg-primary shadow-[0_0_6px_hsl(var(--primary)/0.55)]"
              aria-hidden
            />
          ) : null}
          {timeLabel}
        </p>
      </div>
    </div>
  );
}
