"use client";

// Shared compact time controls (used by chat snooze and scheduled broadcasts):
// hour/minute dropdowns styled like the rest of the app.
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { ChevronDown } from "lucide-react";

export const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
export const MINUTES = ["00", "15", "30", "45"];

/** One compact shadcn dropdown for a time part (hours or minutes). */
export function TimePartSelect({
  value,
  options,
  onChange,
}: {
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex h-9 w-[64px] items-center justify-between gap-1 rounded-lg border bg-background px-2.5 text-sm font-medium tabular-nums transition hover:bg-muted focus-visible:ring-2 focus-visible:ring-[#00a884]/30 dark:border-[#222d34] dark:bg-[#202c33]">
        {value}
        <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-50" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-56 min-w-[64px] overflow-y-auto">
        {options.map((o) => (
          <DropdownMenuItem
            key={o}
            onClick={() => onChange(o)}
            className={`justify-center tabular-nums ${o === value ? "font-semibold text-[#008069] dark:text-[#25d366]" : ""}`}
          >
            {o}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Combine a picked calendar day + "HH:mm" time string into one Date. */
export function combineDayTime(day: Date, time: string): Date {
  const [h, m] = time.split(":").map((n) => parseInt(n, 10));
  const d = new Date(day);
  d.setHours(Number.isFinite(h) ? h : 9, Number.isFinite(m) ? m : 0, 0, 0);
  return d;
}
