"use client";

import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Printer } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/api/client";
import { useFiscalYears, useOrgUnits } from "@/lib/gov-budget-dashboard-hooks";

function fmtMoney(n: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(n);
}

interface T1ReceiptRow {
  code: string;
  name: string;
  amount: number;
}

interface T1PaymentRow {
  code: string;
  name: string;
  amount: number;
}

interface T1ReportData {
  fiscalYearName: string;
  orgUnitName?: string;
  asOf?: string;
  receipts: T1ReceiptRow[];
  totalPenerimaan: number;
  payments: T1PaymentRow[];
  totalPembayaran: number;
  surplus: number;
}

export function T1ReportClient() {
  const [fiscalYearId, setFiscalYearId] = useState("");
  const [orgUnitId, setOrgUnitId] = useState("");
  const [asOf, setAsOf] = useState("");
  const [exporting, setExporting] = useState(false);

  const { data: fiscalYears = [], isLoading: fyLoading } = useFiscalYears();
  const { data: orgUnits = [] } = useOrgUnits(fiscalYearId || undefined);

  const activeFy = useMemo(() => fiscalYears.find((fy) => fy.isActive), [fiscalYears]);
  const effectiveFyId = fiscalYearId || activeFy?.id || "";

  const params = useMemo(() => {
    const p = new URLSearchParams();
    if (effectiveFyId) p.set("fiscalYearId", effectiveFyId);
    if (orgUnitId) p.set("orgUnitId", orgUnitId);
    if (asOf) p.set("asOf", asOf);
    return p.toString();
  }, [effectiveFyId, orgUnitId, asOf]);

  const { data, isLoading, error } = useQuery({
    queryKey: ["gov-budget", "reports", "t1", params],
    queryFn: async () => {
      const res = await api.get<T1ReportData>(
        `/api/gov-budget/reports/t1?${params}`,
      );
      return res.data;
    },
    enabled: !!effectiveFyId,
  });

  async function handleExport() {
    setExporting(true);
    try {
      const res = await api.get(`/api/gov-budget/reports/t1/export/xlsx?${params}`, {
        responseType: "blob",
      });
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `T1-Report.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            T1 — Laporan Penerimaan dan Pembayaran
          </h1>
          <p className="text-muted-foreground text-sm">
            Ringkasan arus kas penerimaan dan pembayaran pemerintah.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={handleExport} disabled={exporting || !effectiveFyId}>
            <Download className="mr-1 size-4" />
            {exporting ? "Mengekspor…" : "Export XLSX"}
          </Button>
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="mr-1 size-4" />
            Cetak / Print
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <div className="w-56">
          <Select
            value={fiscalYearId || activeFy?.id || "__none__"}
            onValueChange={(v) => setFiscalYearId(v === "__none__" ? "" : v)}
          >
            <SelectTrigger>
              <SelectValue placeholder={fyLoading ? "Memuat…" : "Tahun Anggaran"} />
            </SelectTrigger>
            <SelectContent>
              {fiscalYears.map((fy) => (
                <SelectItem key={fy.id} value={fy.id}>
                  {fy.name}{fy.isActive ? " (Aktif)" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-64">
          <Select
            value={orgUnitId || "__all__"}
            onValueChange={(v) => setOrgUnitId(v === "__all__" ? "" : v)}
          >
            <SelectTrigger>
              <SelectValue placeholder="Semua Unit Kerja" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">Semua Unit Kerja</SelectItem>
              {orgUnits.map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.code} — {u.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <input
            type="date"
            className="border-input bg-background text-sm rounded-md border px-3 py-2 shadow-sm"
            value={asOf}
            onChange={(e) => setAsOf(e.target.value)}
            placeholder="Per tanggal"
            title="Per tanggal"
          />
        </div>
      </div>

      {/* Report */}
      {!effectiveFyId ? (
        <p className="text-muted-foreground text-sm">Pilih tahun anggaran untuk melihat laporan.</p>
      ) : error ? (
        <p className="text-destructive text-sm">Gagal memuat laporan. Silakan coba lagi.</p>
      ) : (
        <Card className="print:shadow-none print:border-0">
          <CardHeader>
            <CardTitle className="text-base">
              {isLoading ? <Skeleton className="h-5 w-64" /> : (
                <>
                  Laporan Penerimaan dan Pembayaran
                  {data?.fiscalYearName ? ` — ${data.fiscalYearName}` : ""}
                  {data?.orgUnitName ? ` | ${data.orgUnitName}` : ""}
                </>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-24">Kode</TableHead>
                  <TableHead>Deskripsi</TableHead>
                  <TableHead className="text-right">Jumlah</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  Array.from({ length: 6 }).map((_, i) => (
                    <TableRow key={i}>
                      {Array.from({ length: 3 }).map((__, j) => (
                        <TableCell key={j}><Skeleton className="h-4 w-full" /></TableCell>
                      ))}
                    </TableRow>
                  ))
                ) : (
                  <>
                    {/* PENERIMAAN section */}
                    <TableRow className="bg-muted/50 font-semibold">
                      <TableCell colSpan={3}>PENERIMAAN</TableCell>
                    </TableRow>
                    {(data?.receipts ?? []).map((row) => (
                      <TableRow key={row.code}>
                        <TableCell className="font-mono text-sm">{row.code}</TableCell>
                        <TableCell className="pl-6">{row.name}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {fmtMoney(row.amount)}
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="font-semibold">
                      <TableCell colSpan={2}>TOTAL PENERIMAAN</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {fmtMoney(data?.totalPenerimaan ?? 0)}
                      </TableCell>
                    </TableRow>

                    {/* PEMBAYARAN section */}
                    <TableRow className="bg-muted/50 font-semibold">
                      <TableCell colSpan={3}>PEMBAYARAN</TableCell>
                    </TableRow>
                    {(data?.payments ?? []).map((row) => (
                      <TableRow key={row.code}>
                        <TableCell className="font-mono text-sm">{row.code}</TableCell>
                        <TableCell className="pl-6">{row.name}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {fmtMoney(row.amount)}
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="font-semibold">
                      <TableCell colSpan={2}>TOTAL PEMBAYARAN</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {fmtMoney(data?.totalPembayaran ?? 0)}
                      </TableCell>
                    </TableRow>

                    {/* Surplus/Defisit */}
                    <TableRow
                      className={`font-bold text-base ${
                        (data?.surplus ?? 0) >= 0
                          ? "text-emerald-700"
                          : "text-red-700"
                      }`}
                    >
                      <TableCell colSpan={2}>
                        {(data?.surplus ?? 0) >= 0 ? "SURPLUS" : "(DEFISIT)"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {fmtMoney(data?.surplus ?? 0)}
                      </TableCell>
                    </TableRow>
                  </>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
