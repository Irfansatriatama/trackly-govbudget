/**
 * Menyesuaikan connection_limit / pool_timeout di URL Prisma.
 * Penting untuk PostgreSQL terkelola (Aiven) dengan max_connections kecil.
 *
 * Jika URL sudah punya connection_limit lebih kecil dari batas app (mis. 1 dari
 * copy-paste DIRECT_DATABASE_URL), nilai dinaikkan ke minimum yang dikonfigurasi.
 */
function getUrlIntParam(url: string, param: string): number | undefined {
  const m = url.match(new RegExp(`[?&]${param}=(\\d+)`));
  if (!m) return undefined;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : undefined;
}

function setUrlIntParam(url: string, param: string, value: number): string {
  const re = new RegExp(`([?&])${param}=\\d+`);
  if (re.test(url)) {
    return url.replace(re, `$1${param}=${value}`);
  }
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}${param}=${value}`;
}

export function withConnectionLimit(
  url: string | undefined,
  limit: number,
  poolTimeoutSec = 30,
): string | undefined {
  if (!url?.trim()) return url;
  let out = url.trim();
  const existing = getUrlIntParam(out, 'connection_limit');
  const effectiveLimit =
    existing !== undefined ? Math.max(existing, limit) : limit;
  out = setUrlIntParam(out, 'connection_limit', effectiveLimit);
  if (getUrlIntParam(out, 'pool_timeout') === undefined) {
    out = setUrlIntParam(out, 'pool_timeout', poolTimeoutSec);
  }
  return out;
}
