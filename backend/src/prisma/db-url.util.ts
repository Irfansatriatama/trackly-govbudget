/**
 * Menambahkan connection_limit ke URL Prisma jika belum ada.
 * Penting untuk PostgreSQL terkelola (Aiven) dengan max_connections kecil.
 */
export function withConnectionLimit(
  url: string | undefined,
  limit: number,
): string | undefined {
  if (!url?.trim()) return url;
  if (/[?&]connection_limit=\d+/.test(url)) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}connection_limit=${limit}`;
}
