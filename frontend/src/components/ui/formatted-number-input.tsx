"use client";

import * as React from "react";

import { Input } from "@/components/ui/input";
import { formatRibuan, parseRibuan } from "@/lib/format-number";
import { cn } from "@/lib/utils";

type FormattedNumberInputProps = Omit<
  React.ComponentProps<typeof Input>,
  "type" | "value" | "onChange" | "inputMode"
> & {
  value: number;
  onValueChange: (value: number) => void;
  /** Tampilkan "0" alih-alih field kosong saat nilai nol. */
  showZero?: boolean;
};

function FormattedNumberInput({
  value,
  onValueChange,
  showZero = false,
  className,
  ...props
}: FormattedNumberInputProps) {
  return (
    <Input
      {...props}
      type="text"
      inputMode="numeric"
      className={cn("tabular-nums", className)}
      value={value === 0 && !showZero ? "" : formatRibuan(value)}
      onChange={(e) => onValueChange(parseRibuan(e.target.value))}
    />
  );
}

export { FormattedNumberInput };
