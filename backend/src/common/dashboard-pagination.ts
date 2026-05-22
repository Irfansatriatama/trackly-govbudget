export const DASHBOARD_INITIAL_LIMIT = 7;
export const DASHBOARD_LOAD_MORE_LIMIT = 5;

export type DashboardPaginationMeta = {
  total: number;
  hasMore: boolean;
  nextPage: number | null;
};

export function parseDashboardPage(raw?: string): number {
  return Math.max(1, parseInt(raw || '1', 10) || 1);
}

/** Clamp dashboard page size (initial 7, load-more 5, max 50). */
export function parseDashboardLimit(
  raw?: string,
  fallback = DASHBOARD_INITIAL_LIMIT,
): number {
  const n = parseInt(raw ?? '', 10);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(n, 50);
}

/** Skip offset for page 1 = 7 items, page 2+ = 5 items each. */
export function dashboardSkipForPage(page: number): number {
  if (page <= 1) return 0;
  return DASHBOARD_INITIAL_LIMIT + (page - 2) * DASHBOARD_LOAD_MORE_LIMIT;
}

/** Take size for a given dashboard page. */
export function dashboardTakeForPage(page: number): number {
  return page === 1 ? DASHBOARD_INITIAL_LIMIT : DASHBOARD_LOAD_MORE_LIMIT;
}

export function buildDashboardMeta(
  total: number,
  page: number,
  itemCount: number,
): DashboardPaginationMeta {
  const skip = dashboardSkipForPage(page);
  const hasMore = skip + itemCount < total;
  return {
    total,
    hasMore,
    nextPage: hasMore ? page + 1 : null,
  };
}
