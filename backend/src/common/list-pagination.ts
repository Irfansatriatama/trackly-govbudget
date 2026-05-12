export const LIST_PAGE_SIZES = [10, 25, 50, 100] as const;
export type ListPageSize = (typeof LIST_PAGE_SIZES)[number];

export function parseListPage(raw?: string): number {
  return Math.max(1, parseInt(raw || '1', 10) || 1);
}

/**
 * Clamp page size for standard admin tables (10 / 25 / 50 / 100).
 */
export function parseListPageSize(
  raw?: string,
  fallback: ListPageSize = 10,
): ListPageSize {
  const n = parseInt(raw ?? '', 10);
  return (LIST_PAGE_SIZES as readonly number[]).includes(n)
    ? (n as ListPageSize)
    : fallback;
}

export type ListPaginationMeta = {
  total: number;
  page: number;
  take: number;
  pages: number;
};

export function buildListMeta(
  total: number,
  page: number,
  take: number,
): ListPaginationMeta {
  return {
    total,
    page,
    take,
    pages: Math.ceil(total / take) || 1,
  };
}
