"use client";

import { useState } from "react";
import { BookOpen, Lightbulb, ListOrdered } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { COA_LEVEL_GUIDES } from "@/lib/budget-coa-constants";
import { cn } from "@/lib/utils";

const LEVEL_TABS = [
  { value: "1", label: "L1 · Kelompok" },
  { value: "2", label: "L2 · Golongan" },
  { value: "3", label: "L3 · Akun" },
] as const;

function GuidePanel({ level }: { level: 1 | 2 | 3 }) {
  const guide = COA_LEVEL_GUIDES[level];

  return (
    <div className="space-y-5">
      <div className="rounded-lg border bg-muted/30 px-4 py-3">
        <p className="font-medium">{guide.subtitle}</p>
        <p className="text-muted-foreground mt-1 text-sm leading-relaxed">
          {guide.purpose}
        </p>
      </div>

      <section className="space-y-2">
        <h3 className="flex items-center gap-2 text-sm font-medium">
          <ListOrdered className="size-4 text-primary" aria-hidden />
          Langkah pengisian
        </h3>
        <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed">
          {guide.steps.map((step) => (
            <li key={step}>
              {step.split(/\*\*(.*?)\*\*/g).map((part, i) =>
                i % 2 === 1 ? (
                  <strong key={i} className="font-medium text-foreground">
                    {part}
                  </strong>
                ) : (
                  part
                ),
              )}
            </li>
          ))}
        </ol>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-medium">Aturan kode</h3>
        <ul className="text-muted-foreground list-disc space-y-1.5 pl-5 text-sm leading-relaxed">
          {guide.codeRules.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-medium">Contoh</h3>
        <div className="overflow-hidden rounded-lg border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-left">
                <th className="px-3 py-2 font-medium">Kode</th>
                <th className="px-3 py-2 font-medium">Nama</th>
                <th className="hidden px-3 py-2 font-medium sm:table-cell">
                  Keterangan
                </th>
              </tr>
            </thead>
            <tbody>
              {guide.examples.map((ex) => (
                <tr key={ex.code} className="border-b last:border-0">
                  <td className="px-3 py-2 font-mono">{ex.code}</td>
                  <td className="px-3 py-2">{ex.name}</td>
                  <td className="text-muted-foreground hidden px-3 py-2 sm:table-cell">
                    {ex.note ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-lg border border-amber-200/80 bg-amber-50/70 px-4 py-3 dark:border-amber-900/50 dark:bg-amber-950/30">
        <h3 className="flex items-center gap-2 text-sm font-medium text-amber-950 dark:text-amber-100">
          <Lightbulb className="size-4 shrink-0" aria-hidden />
          Tips
        </h3>
        <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-amber-950/90 dark:text-amber-100/90">
          {guide.tips.map((tip) => (
            <li key={tip} className="flex gap-2">
              <span className="text-amber-700 dark:text-amber-400" aria-hidden>
                •
              </span>
              <span>{tip}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function CoaLevelGuideDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] max-w-2xl flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle className="flex items-center gap-2">
            <BookOpen className="size-5 text-primary" aria-hidden />
            Panduan pengisian COA
          </DialogTitle>
          <DialogDescription>
            Chart of Accounts memakai hierarki 3 level. Pilih tab di bawah untuk
            panduan masing-masing level.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="1" className="min-h-0 flex-1 gap-0">
          <div className="border-b px-6 pt-3 pb-0">
            <TabsList className="w-full">
              {LEVEL_TABS.map((tab) => (
                <TabsTrigger key={tab.value} value={tab.value} className="flex-1">
                  {tab.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
            {LEVEL_TABS.map((tab) => (
              <TabsContent key={tab.value} value={tab.value} className="mt-0">
                <p className="mb-4 text-sm font-medium">
                  {COA_LEVEL_GUIDES[Number(tab.value) as 1 | 2 | 3].title}
                </p>
                <GuidePanel level={Number(tab.value) as 1 | 2 | 3} />
              </TabsContent>
            ))}
          </div>
        </Tabs>

        <DialogFooter className="border-t bg-transparent px-6 py-4">
          <Button type="button" onClick={() => onOpenChange(false)}>
            Mengerti
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CoaLevelGuideButton({
  className,
  variant = "outline",
  size = "sm",
}: {
  className?: string;
  variant?: "outline" | "ghost" | "default";
  size?: "sm" | "default";
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        className={cn(className)}
        onClick={() => setOpen(true)}
      >
        <BookOpen className="mr-1.5 size-4" aria-hidden />
        Panduan COA
      </Button>
      <CoaLevelGuideDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
