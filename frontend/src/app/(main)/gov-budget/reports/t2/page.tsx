import { T2ReportClient } from "./t2-report-client";

export const metadata = { title: "T2 — Perbandingan Anggaran vs Realisasi" };

export default function T2ReportPage() {
  return (
    <div className="p-6">
      <T2ReportClient />
    </div>
  );
}
