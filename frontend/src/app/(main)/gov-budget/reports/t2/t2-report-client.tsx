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
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/api/client";
import { useFiscalYears, useOrgUnits } from "@/lib/gov-budget-dashboard-hooks";
import { cn } from "@/lib/utils";

function fmtMoney(n: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(n);
}

interface T2Row {
  code: string;
  deskripsi: string;
  paguAwal: number;
  perubahan: number;
  paguFinal: number;
  realisasi: number;
  selisih: number;
  pctEksekusi: number;
  isSection?: boolean;
}

interface T2ReportData {
  fiscalYearName: string;
  orgUnitName?: string;
  rows: T2Row[];
}

function ExecBadge({ pct }: { pct: number }) {
  const cls =
    pct >= 60
      ? "bg-emerald-100 text-emerald-800 ring-emerald-200"
      : pct >= 30
        ? "bg-amber-100 text-amber-800 ring-amber-200"
        : "bg-red-100 text-red-800 ring-red-200";
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
        cls,
      )}
    >
      {pct.toFixed(1)}%
    </span>
  );
}

export function T2ReportClient() {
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
    queryKey: ["gov-budget", "reports", "t2", params],
    queryFn: async () => {
      const res = await api.get<T2ReportData>(
        `/api/gov-budget/reports/t2?${params}`,
      );
      return res.data;
    },
    enabled: !!effectiveFyId,
  });

  async function handleExport() {
    setExporting(true);
    try {
      const res = await api.get(`/api/gov-budget/reports/t2/export/xlsx?${params}`, {
        responseType: "blob",
      });
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `T2-Report.xlsx`;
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
            T2 — Perbandingan Anggaran vs Realisasi
          </h1>
          <p className="text-muted-foreground text-sm">
            Laporan IPSAS perbandingan pagu anggaran dengan realisasi.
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
          <CardHeader>
            <CardTitle className="text-base">
              {isLoading ? <Skeleton className="h-5 w-64" /> : (
                <>T2 — {data?.fiscalYearName}{data?.orgUnitName ? ` | ${data.orgUnitName}` : ""}</>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Deskripsi</TableHead>
                  <TableHead className="text-right">Pagu Awal (A)</TableHead>
                  <TableHead className="text-right">Perubahan (B)</TableHead>
                  <TableHead className="text-right">Pagu Final (C=A+B)</TableHead>
                  <TableHead className="text-right">Realisasi (D)</TableHead>
                  <TableHead className="text-right">Selisih (E=C-D)</TableHead>
                  <TableHead className="text-right">% Eksekusi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={i}>
                      {Array.from({ length: 7 }).map((__, j) => (
                        <TableCell key={j}><Skeleton className="h-4 w-full" /></TableCell>
                      ))}
                    </TableRow>
                  ))
                ) : (data?.rows ?? []).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-muted-foreground">
                      Tidak ada data.
                    </TableCell>
                  </TableRow>
                ) : (
                  (data?.rows ?? []).map((row, i) =>
                    row.isSection ? (
                      <TableRow key={i} className="bg-muted/50 font-semibold">
                        <TableCell colSpan={7}>{row.deskripsi}</TableCell>
                      </TableRow>
                    ) : (
                      <TableRow key={i}>
                        <TableCell>
                          {row.code ? (
                            <span className="text-muted-foreground font-mono text-xs mr-2">
                              {row.code}
                            </span>
                          ) : null}
                          {row.deskripsi}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{fmtMoney(row.paguAwal)}</TableCell>
                        <TableCell className="text-right tabular-nums">{fmtMoney(row.perubahan)}</TableCell>
                        <TableCell className="text-right tabular-nums font-medium">{fmtMoney(row.paguFinal)}</TableCell>
                        <TableCell className="text-right tabular-nums">{fmtMoney(row.realisasi)}</TableCell>
                        <TableCell className="text-right tabular-nums">{fmtMoney(row.selisih)}</TableCell>
                        <TableCell className="text-right">
                          <ExecBadge pct={row.pctEksekusi} />
                        </TableCell>
                      </TableRow>
                    )
                  )
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
