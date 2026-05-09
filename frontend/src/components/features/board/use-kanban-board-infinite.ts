"use client";

import {
  useInfiniteQuery,
  type InfiniteData,
  type UseInfiniteQueryResult,
} from "@tanstack/react-query";
import { useMemo } from "react";
import { api } from "@/lib/api/client";
import type { KanbanTask } from "./KanbanBoard";
import {
  BOARD_MAIN_PIPELINE,
  BOARD_PARKING_LOT,
  type BoardColumnStatus,
} from "./board-constants";

export type KanbanColumnPageResponse = {
  data: KanbanTask[];
  meta: {
    total: number;
    page: number;
    take: number;
    pages: number;
  };
};

export const KANBAN_COLUMN_PAGE_SIZE = 5;

const ALL_BOARD_COLUMNS: BoardColumnStatus[] = [
  ...BOARD_MAIN_PIPELINE.map((c) => c.value),
  ...BOARD_PARKING_LOT.map((c) => c.value),
];

export type KanbanColumnInfiniteConfig = {
  hasMore: boolean;
  loadMore: () => void;
  loadingMore: boolean;
};

function useKanbanColumnInfinite(opts: {
  column: BoardColumnStatus;
  queryKeyBase: readonly unknown[];
  url: "/api/tasks" | "/api/tasks/my";
  baseParams: Record<string, string>;
  enabled: boolean;
}): UseInfiniteQueryResult<
  InfiniteData<KanbanColumnPageResponse, number>,
  Error
> {
  const { column, queryKeyBase, url, baseParams, enabled } = opts;
  return useInfiniteQuery<
    KanbanColumnPageResponse,
    Error,
    InfiniteData<KanbanColumnPageResponse, number>
  >({
    queryKey: [...queryKeyBase, column],
    queryFn: async ({ pageParam }) => {
      const res = await api.get<KanbanColumnPageResponse>(url, {
        params: {
          ...baseParams,
          kanban: "1",
          kanbanColumn: column,
          page: String(pageParam),
          take: String(KANBAN_COLUMN_PAGE_SIZE),
        },
      });
      return res.data;
    },
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last.meta.page < last.meta.pages ? last.meta.page + 1 : undefined,
    enabled,
  });
}

function mergeColumnQueriesData(
  queries: UseInfiniteQueryResult<
    InfiniteData<KanbanColumnPageResponse, number>,
    Error
  >[],
): KanbanTask[] {
  const m = new Map<string, KanbanTask>();
  for (const q of queries) {
    for (const page of q.data?.pages ?? []) {
      for (const t of page.data) {
        m.set(t.id, {
          ...t,
          updatedAt: t.updatedAt ?? t.createdAt,
        });
      }
    }
  }
  return [...m.values()];
}

export function useProjectBoardKanbanInfinite(opts: {
  baseParams: Record<string, string>;
  enabled: boolean;
}) {
  const { baseParams, enabled } = opts;
  const projectId = baseParams.projectId;
  const queryKeyBase = useMemo(
    () => ["tasks", projectId, "board", "kanban-col", baseParams] as const,
    [projectId, baseParams],
  );

  const qBacklog = useKanbanColumnInfinite({
    column: "backlog",
    queryKeyBase,
    url: "/api/tasks",
    baseParams,
    enabled,
  });
  const qTodo = useKanbanColumnInfinite({
    column: "todo",
    queryKeyBase,
    url: "/api/tasks",
    baseParams,
    enabled,
  });
  const qInProgress = useKanbanColumnInfinite({
    column: "in_progress",
    queryKeyBase,
    url: "/api/tasks",
    baseParams,
    enabled,
  });
  const qAwaiting = useKanbanColumnInfinite({
    column: "awaiting_approval",
    queryKeyBase,
    url: "/api/tasks",
    baseParams,
    enabled,
  });
  const qOnCheck = useKanbanColumnInfinite({
    column: "on_check",
    queryKeyBase,
    url: "/api/tasks",
    baseParams,
    enabled,
  });
  const qNeedRev = useKanbanColumnInfinite({
    column: "need_revision",
    queryKeyBase,
    url: "/api/tasks",
    baseParams,
    enabled,
  });
  const qCompleted = useKanbanColumnInfinite({
    column: "completed",
    queryKeyBase,
    url: "/api/tasks",
    baseParams,
    enabled,
  });
  const qOnHold = useKanbanColumnInfinite({
    column: "on_hold",
    queryKeyBase,
    url: "/api/tasks",
    baseParams,
    enabled,
  });
  const qCancelled = useKanbanColumnInfinite({
    column: "cancelled",
    queryKeyBase,
    url: "/api/tasks",
    baseParams,
    enabled,
  });

  const columnQueries = [
    qBacklog,
    qTodo,
    qInProgress,
    qAwaiting,
    qOnCheck,
    qNeedRev,
    qCompleted,
    qOnHold,
    qCancelled,
  ];

  const tasks = useMemo(
    () => mergeColumnQueriesData(columnQueries),
    [
      qBacklog.data,
      qTodo.data,
      qInProgress.data,
      qAwaiting.data,
      qOnCheck.data,
      qNeedRev.data,
      qCompleted.data,
      qOnHold.data,
      qCancelled.data,
    ],
  );

  const columnTotals = useMemo(() => {
    const out: Partial<Record<BoardColumnStatus, number>> = {};
    ALL_BOARD_COLUMNS.forEach((col, i) => {
      const total = columnQueries[i].data?.pages[0]?.meta.total;
      if (total !== undefined) out[col] = total;
    });
    return out;
  }, [
    qBacklog.data,
    qTodo.data,
    qInProgress.data,
    qAwaiting.data,
    qOnCheck.data,
    qNeedRev.data,
    qCompleted.data,
    qOnHold.data,
    qCancelled.data,
  ]);

  const columnInfinite = useMemo(() => {
    const out: Partial<Record<BoardColumnStatus, KanbanColumnInfiniteConfig>> =
      {};
    ALL_BOARD_COLUMNS.forEach((col, i) => {
      const q = columnQueries[i];
      out[col] = {
        hasMore: Boolean(q.hasNextPage),
        loadMore: () => void q.fetchNextPage(),
        loadingMore: q.isFetchingNextPage,
      };
    });
    return out;
  }, [
    qBacklog.hasNextPage,
    qBacklog.isFetchingNextPage,
    qBacklog.fetchNextPage,
    qTodo.hasNextPage,
    qTodo.isFetchingNextPage,
    qTodo.fetchNextPage,
    qInProgress.hasNextPage,
    qInProgress.isFetchingNextPage,
    qInProgress.fetchNextPage,
    qAwaiting.hasNextPage,
    qAwaiting.isFetchingNextPage,
    qAwaiting.fetchNextPage,
    qOnCheck.hasNextPage,
    qOnCheck.isFetchingNextPage,
    qOnCheck.fetchNextPage,
    qNeedRev.hasNextPage,
    qNeedRev.isFetchingNextPage,
    qNeedRev.fetchNextPage,
    qCompleted.hasNextPage,
    qCompleted.isFetchingNextPage,
    qCompleted.fetchNextPage,
    qOnHold.hasNextPage,
    qOnHold.isFetchingNextPage,
    qOnHold.fetchNextPage,
    qCancelled.hasNextPage,
    qCancelled.isFetchingNextPage,
    qCancelled.fetchNextPage,
  ]);

  const isInitialLoading = columnQueries.some((q) => q.isPending && !q.data);

  return {
    tasks,
    columnTotals,
    columnInfinite,
    isInitialLoading,
    columnQueries,
  };
}

export function useMyTasksBoardKanbanInfinite(opts: {
  baseParams: Record<string, string>;
  enabled: boolean;
}) {
  const { baseParams, enabled } = opts;
  const queryKeyBase = useMemo(
    () => ["tasks", "my", "kanban-col", baseParams] as const,
    [baseParams],
  );

  const qBacklog = useKanbanColumnInfinite({
    column: "backlog",
    queryKeyBase,
    url: "/api/tasks/my",
    baseParams,
    enabled,
  });
  const qTodo = useKanbanColumnInfinite({
    column: "todo",
    queryKeyBase,
    url: "/api/tasks/my",
    baseParams,
    enabled,
  });
  const qInProgress = useKanbanColumnInfinite({
    column: "in_progress",
    queryKeyBase,
    url: "/api/tasks/my",
    baseParams,
    enabled,
  });
  const qAwaiting = useKanbanColumnInfinite({
    column: "awaiting_approval",
    queryKeyBase,
    url: "/api/tasks/my",
    baseParams,
    enabled,
  });
  const qOnCheck = useKanbanColumnInfinite({
    column: "on_check",
    queryKeyBase,
    url: "/api/tasks/my",
    baseParams,
    enabled,
  });
  const qNeedRev = useKanbanColumnInfinite({
    column: "need_revision",
    queryKeyBase,
    url: "/api/tasks/my",
    baseParams,
    enabled,
  });
  const qCompleted = useKanbanColumnInfinite({
    column: "completed",
    queryKeyBase,
    url: "/api/tasks/my",
    baseParams,
    enabled,
  });
  const qOnHold = useKanbanColumnInfinite({
    column: "on_hold",
    queryKeyBase,
    url: "/api/tasks/my",
    baseParams,
    enabled,
  });
  const qCancelled = useKanbanColumnInfinite({
    column: "cancelled",
    queryKeyBase,
    url: "/api/tasks/my",
    baseParams,
    enabled,
  });

  const columnQueries = [
    qBacklog,
    qTodo,
    qInProgress,
    qAwaiting,
    qOnCheck,
    qNeedRev,
    qCompleted,
    qOnHold,
    qCancelled,
  ];

  const tasks = useMemo(
    () => mergeColumnQueriesData(columnQueries),
    [
      qBacklog.data,
      qTodo.data,
      qInProgress.data,
      qAwaiting.data,
      qOnCheck.data,
      qNeedRev.data,
      qCompleted.data,
      qOnHold.data,
      qCancelled.data,
    ],
  );

  const columnTotals = useMemo(() => {
    const out: Partial<Record<BoardColumnStatus, number>> = {};
    ALL_BOARD_COLUMNS.forEach((col, i) => {
      const total = columnQueries[i].data?.pages[0]?.meta.total;
      if (total !== undefined) out[col] = total;
    });
    return out;
  }, [
    qBacklog.data,
    qTodo.data,
    qInProgress.data,
    qAwaiting.data,
    qOnCheck.data,
    qNeedRev.data,
    qCompleted.data,
    qOnHold.data,
    qCancelled.data,
  ]);

  const columnInfinite = useMemo(() => {
    const out: Partial<Record<BoardColumnStatus, KanbanColumnInfiniteConfig>> =
      {};
    ALL_BOARD_COLUMNS.forEach((col, i) => {
      const q = columnQueries[i];
      out[col] = {
        hasMore: Boolean(q.hasNextPage),
        loadMore: () => void q.fetchNextPage(),
        loadingMore: q.isFetchingNextPage,
      };
    });
    return out;
  }, [
    qBacklog.hasNextPage,
    qBacklog.isFetchingNextPage,
    qBacklog.fetchNextPage,
    qTodo.hasNextPage,
    qTodo.isFetchingNextPage,
    qTodo.fetchNextPage,
    qInProgress.hasNextPage,
    qInProgress.isFetchingNextPage,
    qInProgress.fetchNextPage,
    qAwaiting.hasNextPage,
    qAwaiting.isFetchingNextPage,
    qAwaiting.fetchNextPage,
    qOnCheck.hasNextPage,
    qOnCheck.isFetchingNextPage,
    qOnCheck.fetchNextPage,
    qNeedRev.hasNextPage,
    qNeedRev.isFetchingNextPage,
    qNeedRev.fetchNextPage,
    qCompleted.hasNextPage,
    qCompleted.isFetchingNextPage,
    qCompleted.fetchNextPage,
    qOnHold.hasNextPage,
    qOnHold.isFetchingNextPage,
    qOnHold.fetchNextPage,
    qCancelled.hasNextPage,
    qCancelled.isFetchingNextPage,
    qCancelled.fetchNextPage,
  ]);

  const isInitialLoading = columnQueries.some((q) => q.isPending && !q.data);

  return {
    tasks,
    columnTotals,
    columnInfinite,
    isInitialLoading,
    columnQueries,
  };
}
