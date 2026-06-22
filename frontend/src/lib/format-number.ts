/** Parse angka dengan pemisah ribuan Indonesia (contoh: "100.000.000" → 100000000). */
export function parseRibuan(value: string): number {
  const digits = value.replace(/\D/g, "");
  if (!digits) return 0;
  const n = parseInt(digits, 10);
  return Number.isFinite(n) ? n : 0;
}

/** Format bilangan bulat dengan pemisah ribuan Indonesia (contoh: 100000000 → "100.000.000"). */
export function formatRibuan(value: number): string {
  if (!Number.isFinite(value)) return "";
  return new Intl.NumberFormat("id-ID").format(value);
}
