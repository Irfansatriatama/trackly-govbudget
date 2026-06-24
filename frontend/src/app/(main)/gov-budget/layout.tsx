"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/gov-budget/dashboard", label: "Dashboard" },
  { href: "/gov-budget/appropriation", label: "Pagu Anggaran" },
  { href: "/gov-budget/reports/t1", label: "Laporan T1" },
  { href: "/gov-budget/reports/t2", label: "Laporan T2" },
  { href: "/gov-budget/reports/t3", label: "Laporan T3" },
  { href: "/gov-budget/reports/t4", label: "Laporan T4" },
  { href: "/gov-budget/reports/trial-balance", label: "Neraca Saldo" },
  { href: "/gov-budget/setup/fiscal-year", label: "Tahun Anggaran" },
  { href: "/gov-budget/setup/org-unit", label: "Unit Kerja" },
  { href: "/gov-budget/setup/program", label: "Program" },
];

export default function GovBudgetLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="flex min-h-screen flex-col">
      {/* Sub-navigation bar */}
      <nav className="border-b bg-background sticky top-0 z-10">
        <div className="flex overflow-x-auto px-4 sm:px-6">
          {NAV_ITEMS.map((item) => {
            const isActive =
              pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "shrink-0 border-b-2 px-3 py-3 text-sm font-medium transition-colors",
                  isActive
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground hover:border-border",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>
      <main className="flex-1">{children}</main>
    </div>
  );
}
