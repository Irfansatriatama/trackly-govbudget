import { T4ReportClient } from "./t4-report-client";

export const metadata = { title: "T4 — Laporan per Fungsi Pemerintahan (COFOG)" };

export default function T4ReportPage() {
  return (
    <div className="p-6">
      <T4ReportClient />
    </div>
  );
}
