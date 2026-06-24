import { T3ReportClient } from "./t3-report-client";

export const metadata = { title: "T3 — Laporan Arus Kas" };

export default function T3ReportPage() {
  return (
    <div className="p-6">
      <T3ReportClient />
    </div>
  );
}
