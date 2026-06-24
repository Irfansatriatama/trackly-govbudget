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

interface TrialBalanceRow {
  kodeAkun: string;
  namaAkun: string;
  tipe: string;
  debit: number;
  kredit: number;
}

interface TrialBalanceData {
  fiscalYearName: string;
  orgUnitName?: string;
  asOf?: string;
  rows: TrialBalanceRow[];
  totalDebit: number;
  totalKredit: number;
}

export function TrialBalanceClient() {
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
    queryKey: ["gov-budget", "reports", "trial-balance", params],
    queryFn: async () => {
      const res = await api.get<TrialBalanceData>(
        `/api/gov-budget/reports/trial-balance?${params}`,
      );
      return res.data;
    },
    enabled: !!effectiveFyId,
  });

  async function handleExport() {
    setExporting(true);
    try {
      const res = await api.get(
        `/api/gov-budget/reports/trial-balance/export/xlsx?${params}`,
        { responseType: "blob" },
      );
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `TrialBalance-Report.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  }

  const isBalanced =
    data &&
    Math.abs(data.totalDebit - data.totalKredit) < 0.01;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Neraca Saldo (Trial Balance)
          </h1>
          <p className="text-muted-foreground text-sm">
            Saldo debit dan kredit semua akun per tanggal tertentu.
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
            title="Per tanggal"
          />
        </div>
      </div>

      {!effectiveFyId ? (
        <p className="text-muted-foreground text-sm">Pilih tahun anggaran untuk melihat laporan.</p>
      ) : error ? (
        <p className="text-destructive text-sm">Gagal memuat laporan. Silakan coba lagi.</p>
      ) : (
        <Card className="print:shadow-none print:border-0">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">
              {isLoading ? <Skeleton className="h-5 w-64" /> : (
                <>
                  Neraca Saldo — {data?.fiscalYearName}
                  {data?.orgUnitName ? ` | ${data.orgUnitName}` : ""}
                  {data?.asOf ? ` per ${data.asOf}` : ""}
                </>
              )}
            </CardTitle>
            {!isLoading && data && (
              <span
                className={`text-xs font-medium px-2 py-1 rounded-full ring-1 ring-inset ${
                  isBalanced
                    ? "bg-emerald-100 text-emerald-800 ring-emerald-200"
                    : "bg-red-100 text-red-800 ring-red-200"
                }`}
              >
                {isBalanced ? "Neraca seimbang" : "Neraca tidak seimbang"}
              </span>
            )}
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-32">Kode Akun</TableHead>
                  <TableHead>Nama Akun</TableHead>
                  <TableHead className="w-28">Tipe</TableHead>
                  <TableHead className="text-right">Debit</TableHead>
                  <TableHead className="text-right">Kredit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  Array.from({ length: 6 }).map((_, i) => (
                    <TableRow key={i}>
                      {Array.from({ length: 5 }).map((__, j) => (
                        <TableCell key={j}><Skeleton className="h-4 w-full" /></TableCell>
                      ))}
                    </TableRow>
                  ))
                ) : (data?.rows ?? []).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-muted-foreground">
                      Tidak ada data.
                    </TableCell>
                  </TableRow>
                ) : (
                  (data?.rows ?? []).map((row) => (
                    <TableRow key={row.kodeAkun}>
                      <TableCell className="font-mono text-sm">{row.kodeAkun}</TableCell>
                      <TableCell>{row.namaAkun}</TableCell>
                      <TableCell>
                        <span className="text-muted-foreground text-xs">{row.tipe}</span>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {row.debit > 0 ? fmtMoney(row.debit) : "—"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {row.kredit > 0 ? fmtMoney(row.kredit) : "—"}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
              {data && !isLoading && (
                <TableFooter>
                  <TableRow className="font-bold">
                    <TableCell colSpan={3}>TOTAL</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {fmtMoney(data.totalDebit)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {fmtMoney(data.totalKredit)}
                    </TableCell>
                  </TableRow>
                </TableFooter>
              )}
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
