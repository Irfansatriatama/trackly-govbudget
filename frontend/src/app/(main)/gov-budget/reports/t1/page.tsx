import { T1ReportClient } from "./t1-report-client";

export const metadata = { title: "T1 — Laporan Penerimaan dan Pembayaran" };

export default function T1ReportPage() {
  return (
    <div className="p-6">
      <T1ReportClient />
    </div>
  );
}
