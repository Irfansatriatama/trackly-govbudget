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

function fmtMoney(n: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(n);
}

interface T3LineItem {
  code: string;
  name: string;
  amount: number;
}

interface T3Section {
  sectionName: string;
  receipts: T3LineItem[];
  totalReceipts: number;
  payments: T3LineItem[];
  totalPayments: number;
  netCashFlow: number;
}

interface T3ReportData {
  fiscalYearName: string;
  orgUnitName?: string;
  operasi: T3Section;
  investasi: T3Section;
  pembiayaan: T3Section;
  grandTotal: number;
}

function T3SectionBlock({ section }: { section: T3Section }) {
  return (
    <>
      <TableRow className="bg-blue-50/60 font-semibold">
        <TableCell colSpan={2}>{section.sectionName}</TableCell>
        <TableCell />
      </TableRow>
      {/* Penerimaan */}
      <TableRow className="bg-muted/30 text-xs">
        <TableCell colSpan={3} className="pl-6 font-medium uppercase tracking-wide text-muted-foreground">
          Penerimaan
        </TableCell>
      </TableRow>
      {section.receipts.map((item) => (
        <TableRow key={item.code}>
          <TableCell className="pl-10 font-mono text-xs text-muted-foreground">{item.code}</TableCell>
          <TableCell className="pl-4">{item.name}</TableCell>
          <TableCell className="text-right tabular-nums">{fmtMoney(item.amount)}</TableCell>
        </TableRow>
      ))}
      <TableRow className="font-semibold">
        <TableCell className="pl-6" colSpan={2}>Total Penerimaan</TableCell>
        <TableCell className="text-right tabular-nums">{fmtMoney(section.totalReceipts)}</TableCell>
      </TableRow>
      {/* Pembayaran */}
      <TableRow className="bg-muted/30 text-xs">
        <TableCell colSpan={3} className="pl-6 font-medium uppercase tracking-wide text-muted-foreground">
          Pembayaran
        </TableCell>
      </TableRow>
      {section.payments.map((item) => (
        <TableRow key={item.code}>
          <TableCell className="pl-10 font-mono text-xs text-muted-foreground">{item.code}</TableCell>
          <TableCell className="pl-4">{item.name}</TableCell>
          <TableCell className="text-right tabular-nums">{fmtMoney(item.amount)}</TableCell>
        </TableRow>
      ))}
      <TableRow className="font-semibold">
        <TableCell className="pl-6" colSpan={2}>Total Pembayaran</TableCell>
        <TableCell className="text-right tabular-nums">{fmtMoney(section.totalPayments)}</TableCell>
      </TableRow>
      {/* Net */}
      <TableRow
        className={`font-bold ${section.netCashFlow >= 0 ? "text-emerald-700" : "text-red-700"}`}
      >
        <TableCell className="pl-6" colSpan={2}>
          Arus Kas Bersih — {section.sectionName}
        </TableCell>
        <TableCell className="text-right tabular-nums">{fmtMoney(section.netCashFlow)}</TableCell>
      </TableRow>
    </>
  );
}

export function T3ReportClient() {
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
    queryKey: ["gov-budget", "reports", "t3", params],
    queryFn: async () => {
      const res = await api.get<T3ReportData>(
        `/api/gov-budget/reports/t3?${params}`,
      );
      return res.data;
    },
    enabled: !!effectiveFyId,
  });

  async function handleExport() {
    setExporting(true);
    try {
      const res = await api.get(`/api/gov-budget/reports/t3/export/xlsx?${params}`, {
        responseType: "blob",
      });
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `T3-Report.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  }

  const EMPTY_SECTION: T3Section = {
    sectionName: "",
    receipts: [],
    totalReceipts: 0,
    payments: [],
    totalPayments: 0,
    netCashFlow: 0,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            T3 — Laporan Arus Kas
          </h1>
          <p className="text-muted-foreground text-sm">
            Laporan arus kas berdasarkan aktivitas operasi, investasi, dan pembiayaan.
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
                <>T3 — Laporan Arus Kas {data?.fiscalYearName}{data?.orgUnitName ? ` | ${data.orgUnitName}` : ""}</>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-32">Kode</TableHead>
                  <TableHead>Deskripsi</TableHead>
                  <TableHead className="text-right">Jumlah</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  Array.from({ length: 8 }).map((_, i) => (
                    <TableRow key={i}>
                      {Array.from({ length: 3 }).map((__, j) => (
                        <TableCell key={j}><Skeleton className="h-4 w-full" /></TableCell>
                      ))}
                    </TableRow>
                  ))
                ) : (
                  <>
                    <T3SectionBlock section={data?.operasi ?? { ...EMPTY_SECTION, sectionName: "Aktivitas Operasi" }} />
                    <T3SectionBlock section={data?.investasi ?? { ...EMPTY_SECTION, sectionName: "Aktivitas Investasi" }} />
                    <T3SectionBlock section={data?.pembiayaan ?? { ...EMPTY_SECTION, sectionName: "Aktivitas Pembiayaan" }} />
                    <TableRow className="border-t-2 font-bold text-base">
                      <TableCell colSpan={2}>TOTAL ARUS KAS BERSIH</TableCell>
                      <TableCell
                        className={`text-right tabular-nums ${
                          (data?.grandTotal ?? 0) >= 0 ? "text-emerald-700" : "text-red-700"
                        }`}
                      >
                        {fmtMoney(data?.grandTotal ?? 0)}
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
