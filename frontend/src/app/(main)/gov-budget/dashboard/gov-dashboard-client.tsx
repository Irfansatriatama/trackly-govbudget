"use client";

import { useState, useMemo } from "react";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { Wallet, TrendingUp, PiggyBank, Clock, AlertCircle } from "lucide-react";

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
import { cn } from "@/lib/utils";
import {
  useFiscalYears,
  useGovDashboardSummary,
  useAbsorptionByCategory,
  useAbsorptionByProgram,
  useMonthlyTrend,
  useOrgUnits,
  useUnitBreakdown,
} from "@/lib/gov-budget-dashboard-hooks";

function fmtMoney(n: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(n);
}

function SerapanBadge({ pct }: { pct: number }) {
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

export function GovDashboardClient() {
  const [fiscalYearId, setFiscalYearId] = useState<string>("");
  const [orgUnitId, setOrgUnitId] = useState<string>("");
  const [selectedUnit, setSelectedUnit] = useState<string>("");

  const { data: fiscalYears = [], isLoading: fyLoading } = useFiscalYears();
  const { data: orgUnits = [] } = useOrgUnits(fiscalYearId || undefined);

  // Auto-select active fiscal year
  const activeFy = useMemo(
    () => fiscalYears.find((fy) => fy.isActive),
    [fiscalYears],
  );
  const effectiveFyId = fiscalYearId || activeFy?.id || "";
  const effectiveUnitId = orgUnitId || selectedUnit || undefined;

  const { data: summary, isLoading: summaryLoading } = useGovDashboardSummary(
    effectiveFyId,
    effectiveUnitId,
  );
  const { data: byCategory = [], isLoading: catLoading } = useAbsorptionByCategory(
    effectiveFyId,
    effectiveUnitId,
  );
  const { data: byProgram = [], isLoading: progLoading } = useAbsorptionByProgram(
    effectiveFyId,
    effectiveUnitId,
  );
  const { data: monthlyTrend = [], isLoading: trendLoading } = useMonthlyTrend(
    effectiveFyId,
    effectiveUnitId,
  );
  const { data: unitBreakdown = [], isLoading: unitLoading } = useUnitBreakdown(
    effectiveFyId,
    effectiveUnitId,
  );

  const serapanPct = summary?.pctSerapan ?? 0;
  const serapanColor =
    serapanPct >= 60
      ? "text-emerald-600"
      : serapanPct >= 30
        ? "text-amber-600"
        : "text-red-600";

  const kpiCards = [
    {
      label: "Total Pagu Final",
      value: summary?.totalPaguFinal ?? 0,
      icon: Wallet,
      colorClass: "bg-blue-50 text-blue-600",
      isCount: false,
      isPct: false,
    },
    {
      label: "Total Realisasi",
      value: summary?.totalRealisasi ?? 0,
      icon: TrendingUp,
      colorClass: "bg-emerald-50 text-emerald-600",
      isCount: false,
      isPct: false,
    },
    {
      label: "Sisa Anggaran",
      value: summary?.sisaAnggaran ?? 0,
      icon: PiggyBank,
      colorClass: "bg-amber-50 text-amber-600",
      isCount: false,
      isPct: false,
    },
    {
      label: "Menunggu Persetujuan",
      value: summary?.menungguPersetujuan ?? 0,
      icon: Clock,
      colorClass: "bg-zinc-100 text-zinc-600",
      isCount: true,
      isPct: false,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Dashboard Anggaran Pemerintah
        </h1>
        <p className="text-muted-foreground text-sm">
          Monitoring serapan dan realisasi anggaran pemerintah.
        </p>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap gap-3">
        <div className="w-56">
          <Select
            value={fiscalYearId || activeFy?.id || "__none__"}
            onValueChange={(v) => {
              setFiscalYearId(v === "__none__" ? "" : v);
              setOrgUnitId("");
              setSelectedUnit("");
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder={fyLoading ? "Memuat…" : "Tahun Anggaran"} />
            </SelectTrigger>
            <SelectContent>
              {fiscalYears.map((fy) => (
                <SelectItem key={fy.id} value={fy.id}>
                  {fy.name}
                  {fy.isActive ? " (Aktif)" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="w-64">
          <Select
            value={orgUnitId || "__all__"}
            onValueChange={(v) => {
              setOrgUnitId(v === "__all__" ? "" : v);
              setSelectedUnit("");
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="Semua Unit Kerja" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">Semua Unit Kerja</SelectItem>
              {orgUnits.map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {"  ".repeat(u.level)}{u.code} — {u.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {(orgUnitId || selectedUnit) && (
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground text-sm underline"
            onClick={() => {
              setOrgUnitId("");
              setSelectedUnit("");
            }}
          >
            Reset filter unit
          </button>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {kpiCards.map((c) => (
          <Card key={c.label} className="border-zinc-200/90 shadow-sm">
            <CardContent className="flex items-start gap-3 p-4">
              <div className={cn("rounded-lg p-2", c.colorClass)}>
                <c.icon className="size-5" />
              </div>
              <div className="min-w-0">
                <p className="text-muted-foreground text-xs">{c.label}</p>
                {summaryLoading ? (
                  <Skeleton className="mt-1 h-6 w-24" />
                ) : (
                  <p className="text-lg font-semibold tabular-nums">
                    {c.isCount
                      ? String(c.value)
                      : fmtMoney(c.value as number)}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        ))}

        {/* % Serapan card */}
        <Card className="border-zinc-200/90 shadow-sm">
          <CardContent className="flex items-start gap-3 p-4">
            <div
              className={cn(
                "rounded-lg p-2",
                serapanPct >= 60
                  ? "bg-emerald-50 text-emerald-600"
                  : serapanPct >= 30
                    ? "bg-amber-50 text-amber-600"
                    : "bg-red-50 text-red-600",
              )}
            >
              <AlertCircle className="size-5" />
            </div>
            <div className="min-w-0">
              <p className="text-muted-foreground text-xs">% Serapan</p>
              {summaryLoading ? (
                <Skeleton className="mt-1 h-6 w-16" />
              ) : (
                <p className={cn("text-2xl font-bold tabular-nums", serapanColor)}>
                  {serapanPct.toFixed(1)}%
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Unit Breakdown Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Rincian per Unit Kerja</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Unit</TableHead>
                <TableHead className="text-right">Pagu Final</TableHead>
                <TableHead className="text-right">Realisasi</TableHead>
                <TableHead className="text-right">Sisa</TableHead>
                <TableHead className="text-right">Serapan</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {unitLoading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <TableRow key={i}>
                    {Array.from({ length: 5 }).map((__, j) => (
                      <TableCell key={j}>
                        <Skeleton className="h-4 w-full" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : unitBreakdown.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-muted-foreground">
                    Tidak ada data.
                  </TableCell>
                </TableRow>
              ) : (
                unitBreakdown.map((row) => (
                  <TableRow
                    key={row.orgUnitId}
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => setSelectedUnit(row.orgUnitId)}
                  >
                    <TableCell className="font-medium">
                      {row.orgUnitCode} — {row.orgUnitName}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {fmtMoney(row.paguFinal)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {fmtMoney(row.realisasi)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {fmtMoney(row.sisaAnggaran)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <div className="h-2 w-20 overflow-hidden rounded-full bg-zinc-200">
                          <div
                            className={cn(
                              "h-full rounded-full",
                              row.pctSerapan >= 60
                                ? "bg-emerald-500"
                                : row.pctSerapan >= 30
                                  ? "bg-amber-500"
                                  : "bg-red-500",
                            )}
                            style={{ width: `${Math.min(row.pctSerapan, 100)}%` }}
                          />
                        </div>
                        <SerapanBadge pct={row.pctSerapan} />
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Charts Row */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Bar chart: Absorption by Economic Category */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Serapan per Kategori Ekonomi</CardTitle>
          </CardHeader>
          <CardContent>
            {catLoading ? (
              <Skeleton className="h-64 w-full" />
            ) : byCategory.length === 0 ? (
              <p className="text-muted-foreground py-8 text-center text-sm">
                Tidak ada data.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart
                  data={byCategory}
                  margin={{ top: 4, right: 8, left: 8, bottom: 40 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis
                    dataKey="categoryName"
                    tick={{ fontSize: 11 }}
                    angle={-30}
                    textAnchor="end"
                    height={60}
                  />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v) =>
                      new Intl.NumberFormat("en-US", {
                        notation: "compact",
                        style: "currency",
                        currency: "USD",
                        maximumFractionDigits: 1,
                      }).format(v)
                    }
                  />
                  <Tooltip
                    formatter={(value: number) => fmtMoney(value)}
                  />
                  <Legend />
                  <Bar dataKey="paguFinal" name="Pagu Final" fill="#3b82f6" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="realisasi" name="Realisasi" fill="#10b981" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Line chart: Monthly Trend */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tren Bulanan</CardTitle>
          </CardHeader>
          <CardContent>
            {trendLoading ? (
              <Skeleton className="h-64 w-full" />
            ) : monthlyTrend.length === 0 ? (
              <p className="text-muted-foreground py-8 text-center text-sm">
                Tidak ada data.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <LineChart
                  data={monthlyTrend}
                  margin={{ top: 4, right: 8, left: 8, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v) =>
                      new Intl.NumberFormat("en-US", {
                        notation: "compact",
                        style: "currency",
                        currency: "USD",
                        maximumFractionDigits: 1,
                      }).format(v)
                    }
                  />
                  <Tooltip formatter={(value: number) => fmtMoney(value)} />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="expense"
                    name="Belanja"
                    stroke="#ef4444"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="income"
                    name="Penerimaan"
                    stroke="#10b981"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Program Absorption Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Serapan per Program</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Kode Program</TableHead>
                <TableHead>Nama Program</TableHead>
                <TableHead className="text-right">Pagu Final</TableHead>
                <TableHead className="text-right">Realisasi</TableHead>
                <TableHead className="text-right">% Serapan</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {progLoading ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <TableRow key={i}>
                    {Array.from({ length: 5 }).map((__, j) => (
                      <TableCell key={j}>
                        <Skeleton className="h-4 w-full" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : byProgram.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-muted-foreground">
                    Tidak ada data.
                  </TableCell>
                </TableRow>
              ) : (
                byProgram.map((row) => (
                  <TableRow key={row.programCode}>
                    <TableCell className="font-mono text-sm">
                      {row.programCode}
                    </TableCell>
                    <TableCell>{row.programName}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {fmtMoney(row.paguFinal)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {fmtMoney(row.realisasi)}
                    </TableCell>
                    <TableCell className="text-right">
                      <SerapanBadge pct={row.pctSerapan} />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
