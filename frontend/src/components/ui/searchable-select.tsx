"use client";

import { CheckIcon, ChevronDownIcon, SearchIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type SearchableSelectItem = {
  value: string;
  label: string;
};

export type SearchableSelectProps = {
  value?: string;
  onValueChange: (value: string) => void;
  items: SearchableSelectItem[];
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  loading?: boolean;
  loadingMessage?: string;
  emptyMessage?: string;
  noResultsMessage?: string;
  className?: string;
};

export function SearchableSelect({
  value,
  onValueChange,
  items,
  placeholder = "Pilih…",
  searchPlaceholder = "Cari…",
  disabled,
  loading,
  loadingMessage = "Memuat…",
  emptyMessage = "Belum ada data.",
  noResultsMessage = "Tidak ditemukan.",
  className,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const selected = items.find((item) => item.value === value);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.value.toLowerCase().includes(q),
    );
  }, [items, query]);

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const triggerLabel = loading
    ? loadingMessage
    : selected?.label ?? placeholder;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        disabled={disabled || loading}
        render={
          <button
            type="button"
            data-slot="searchable-select-trigger"
            className={cn(
              "flex h-9 w-full min-w-0 items-center justify-between gap-1.5 rounded-lg border border-input bg-transparent py-2 pr-2 pl-2.5 text-sm transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30 dark:hover:bg-input/50",
              !selected && !loading && "text-muted-foreground",
              className,
            )}
          />
        }
      >
        <span className="min-w-0 flex-1 truncate text-left">{triggerLabel}</span>
        <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent
        className="z-[200] w-[var(--anchor-width)] gap-0 p-0"
        align="start"
      >
        <div className="border-b p-2">
          <div className="relative">
            <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              className="h-8 pl-8 text-sm"
              autoFocus
            />
          </div>
        </div>
        <div className="max-h-56 overflow-y-auto p-1">
          {loading ? (
            <p className="text-muted-foreground px-2 py-3 text-center text-sm">
              {loadingMessage}
            </p>
          ) : items.length === 0 ? (
            <p className="text-muted-foreground px-2 py-3 text-center text-sm">
              {emptyMessage}
            </p>
          ) : filtered.length === 0 ? (
            <p className="text-muted-foreground px-2 py-3 text-center text-sm">
              {noResultsMessage}
            </p>
          ) : (
            filtered.map((item) => {
              const isSelected = item.value === value;
              return (
                <button
                  key={item.value}
                  type="button"
                  className={cn(
                    "relative flex w-full cursor-default items-center rounded-md py-1.5 pr-8 pl-2 text-left text-sm outline-hidden select-none hover:bg-accent hover:text-accent-foreground",
                    isSelected && "bg-accent/60",
                  )}
                  onClick={() => {
                    onValueChange(item.value);
                    setOpen(false);
                  }}
                >
                  <span className="truncate">{item.label}</span>
                  {isSelected ? (
                    <CheckIcon className="absolute right-2 size-4 shrink-0" />
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
