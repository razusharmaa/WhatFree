"use client";

// Hand-rolled SVG charts — no chart dependency, and full control of the mark
// specs the data-viz method requires: 2px lines, ≥8px markers with a 2px
// surface ring, ≤24px bars with a 4px rounded data-end, hairline recessive
// grid, a legend whenever there are two series, and a table view so identity is
// never carried by colour alone.
//
// Palette: categorical slots 1 & 2 from the validated reference palette,
// re-validated against THIS app's surfaces (#ffffff light / #111b21 dark) —
// all six checks pass in both modes.
import * as React from "react";
import { Table2, LineChart as LineIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export const SERIES = {
  received: { light: "#2a78d6", dark: "#3987e5", label: "Received" },
  sent: { light: "#eb6834", dark: "#d95926", label: "Sent" },
};

/** Reads the resolved CSS custom property so marks follow the active theme. */
function useIsDark() {
  const [dark, setDark] = React.useState(false);
  React.useEffect(() => {
    const check = () => setDark(document.documentElement.classList.contains("dark"));
    check();
    const mo = new MutationObserver(check);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return dark;
}

type DayPoint = { day: string; received: number; sent: number };

const shortDay = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

/**
 * Messages over time — two series, so: legend present, crosshair + tooltip,
 * and a table view toggle.
 */
export function MessagesChart({ data }: { data: DayPoint[] }) {
  const dark = useIsDark();
  const [asTable, setAsTable] = React.useState(false);
  const [hover, setHover] = React.useState<number | null>(null);
  const wrapRef = React.useRef<HTMLDivElement>(null);

  const W = 720,
    H = 240,
    PAD = { t: 12, r: 14, b: 26, l: 38 };
  const plotW = W - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;

  const max = Math.max(1, ...data.flatMap((d) => [d.received, d.sent]));
  // Round the axis up to a friendly step so gridlines land on whole numbers.
  const step = Math.max(1, Math.ceil(max / 4 / 5) * 5);
  const top = step * 4;

  const x = (i: number) => PAD.l + (data.length <= 1 ? plotW / 2 : (i / (data.length - 1)) * plotW);
  const y = (v: number) => PAD.t + plotH - (v / top) * plotH;

  const path = (key: "received" | "sent") =>
    data
      .map((d, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(d[key]).toFixed(1)}`)
      .join(" ");

  const colour = (k: "received" | "sent") => (dark ? SERIES[k].dark : SERIES[k].light);
  const surface = dark ? "#111b21" : "#ffffff";

  const onMove = (e: React.PointerEvent) => {
    const box = wrapRef.current?.getBoundingClientRect();
    if (!box || data.length === 0) return;
    const rel = ((e.clientX - box.left) / box.width) * W;
    const i = Math.round(((rel - PAD.l) / plotW) * (data.length - 1));
    setHover(Math.min(Math.max(i, 0), data.length - 1));
  };

  if (asTable) {
    return (
      <ChartFrame
        title="Messages over time"
        onToggle={() => setAsTable(false)}
        isTable
        legend={
          <Legend
            items={[
              ["received", colour("received")],
              ["sent", colour("sent")],
            ]}
          />
        }
      >
        <div className="max-h-64 overflow-auto">
          <table className="w-full text-[12.5px]">
            <thead className="sticky top-0 bg-background">
              <tr className="text-left text-muted-foreground">
                <th className="py-1 pr-3 font-medium">Day</th>
                <th className="py-1 pr-3 text-right font-medium">Received</th>
                <th className="py-1 text-right font-medium">Sent</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.day} className="border-t dark:border-[#222d34]">
                  <td className="py-1 pr-3">{shortDay(d.day)}</td>
                  <td className="py-1 pr-3 text-right tabular-nums">{d.received}</td>
                  <td className="py-1 text-right tabular-nums">{d.sent}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ChartFrame>
    );
  }

  const point = hover !== null ? data[hover] : null;

  return (
    <ChartFrame
      title="Messages over time"
      onToggle={() => setAsTable(true)}
      legend={
        <Legend
          items={[
            ["received", colour("received")],
            ["sent", colour("sent")],
          ]}
        />
      }
    >
      <div
        ref={wrapRef}
        className="relative"
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full"
          role="img"
          aria-label="Messages received and sent per day"
        >
          {/* recessive hairline grid */}
          {[0, 1, 2, 3, 4].map((i) => (
            <g key={i}>
              <line
                x1={PAD.l}
                x2={W - PAD.r}
                y1={y(step * i)}
                y2={y(step * i)}
                stroke="currentColor"
                strokeWidth={1}
                className="text-black/10 dark:text-white/10"
              />
              <text
                x={PAD.l - 6}
                y={y(step * i) + 3}
                textAnchor="end"
                className="fill-current text-[9px] text-muted-foreground"
              >
                {step * i}
              </text>
            </g>
          ))}

          {data.length > 1 && (
            <>
              <path
                d={path("received")}
                fill="none"
                stroke={colour("received")}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <path
                d={path("sent")}
                fill="none"
                stroke={colour("sent")}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </>
          )}

          {/* x labels: first, middle, last only — never every tick */}
          {[0, Math.floor(data.length / 2), data.length - 1]
            .filter((i, idx, a) => data[i] && a.indexOf(i) === idx)
            .map((i) => (
              <text
                key={i}
                x={x(i)}
                y={H - 8}
                textAnchor="middle"
                className="fill-current text-[9px] text-muted-foreground"
              >
                {shortDay(data[i].day)}
              </text>
            ))}

          {hover !== null && point && (
            <g>
              <line
                x1={x(hover)}
                x2={x(hover)}
                y1={PAD.t}
                y2={PAD.t + plotH}
                stroke="currentColor"
                strokeWidth={1}
                className="text-black/20 dark:text-white/25"
              />
              {(["received", "sent"] as const).map((k) => (
                // ≥8px marker with a 2px surface ring so it stays legible on the line
                <circle
                  key={k}
                  cx={x(hover)}
                  cy={y(point[k])}
                  r={4.5}
                  fill={colour(k)}
                  stroke={surface}
                  strokeWidth={2}
                />
              ))}
            </g>
          )}
        </svg>

        {hover !== null && point && (
          <div
            className="pointer-events-none absolute top-1 z-10 min-w-36 -translate-x-1/2 rounded-lg border bg-popover px-2.5 py-1.5 text-[11.5px] shadow-lg dark:border-[#222d34]"
            style={{ left: `${(x(hover) / W) * 100}%` }}
          >
            <p className="mb-0.5 font-medium">{shortDay(point.day)}</p>
            {(["received", "sent"] as const).map((k) => (
              <p key={k} className="flex items-center gap-1.5">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: colour(k) }} />
                <span className="text-muted-foreground">{SERIES[k].label}</span>
                <span className="ml-auto font-semibold tabular-nums">{point[k]}</span>
              </p>
            ))}
          </div>
        )}
      </div>
    </ChartFrame>
  );
}

/**
 * Busiest hours — ONE series (magnitude), so no legend box: the title says what
 * is plotted. Sequential single hue, darker = busier.
 */
export function HoursChart({ data }: { data: { hour: number; messages: number }[] }) {
  const dark = useIsDark();
  const [asTable, setAsTable] = React.useState(false);
  const [hover, setHover] = React.useState<number | null>(null);

  const max = Math.max(1, ...data.map((d) => d.messages));
  const label = (h: number) => `${((h + 11) % 12) + 1}${h < 12 ? "am" : "pm"}`;

  if (asTable) {
    const busy = [...data]
      .sort((a, b) => b.messages - a.messages)
      .filter((d) => d.messages > 0)
      .slice(0, 12);
    return (
      <ChartFrame title="When customers message" onToggle={() => setAsTable(false)} isTable>
        {busy.length === 0 ? (
          <p className="py-6 text-center text-[12.5px] text-muted-foreground">
            No inbound messages yet.
          </p>
        ) : (
          <table className="w-full text-[12.5px]">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="py-1 font-medium">Hour</th>
                <th className="py-1 text-right font-medium">Messages</th>
              </tr>
            </thead>
            <tbody>
              {busy.map((d) => (
                <tr key={d.hour} className="border-t dark:border-[#222d34]">
                  <td className="py-1">{label(d.hour)}</td>
                  <td className="py-1 text-right tabular-nums">{d.messages}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </ChartFrame>
    );
  }

  return (
    <ChartFrame title="When customers message" onToggle={() => setAsTable(true)}>
      <div className="flex h-40 items-end gap-[2px]" onPointerLeave={() => setHover(null)}>
        {data.map((d) => {
          const pct = (d.messages / max) * 100;
          // Sequential blue: lighter at low magnitude, darker at high.
          const t = d.messages / max;
          const fill = dark
            ? t > 0.66
              ? "#3987e5"
              : t > 0.33
                ? "#256abf"
                : "#184f95"
            : t > 0.66
              ? "#2a78d6"
              : t > 0.33
                ? "#5598e7"
                : "#9ec5f4";
          return (
            <button
              key={d.hour}
              onPointerEnter={() => setHover(d.hour)}
              onFocus={() => setHover(d.hour)}
              aria-label={`${label(d.hour)}: ${d.messages} messages`}
              className="group relative flex h-full flex-1 items-end"
            >
              <span
                className="w-full rounded-t transition-opacity"
                style={{
                  height: `${Math.max(pct, d.messages > 0 ? 3 : 0)}%`,
                  background: d.messages ? fill : "transparent",
                  opacity: hover === null || hover === d.hour ? 1 : 0.55,
                }}
              />
              {hover === d.hour && (
                <span className="pointer-events-none absolute -top-1 left-1/2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg border bg-popover px-2 py-1 text-[11px] shadow-lg dark:border-[#222d34]">
                  <b>{label(d.hour)}</b> · {d.messages}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
        <span>12am</span>
        <span>6am</span>
        <span>12pm</span>
        <span>6pm</span>
        <span>11pm</span>
      </div>
    </ChartFrame>
  );
}

function Legend({ items }: { items: [keyof typeof SERIES, string][] }) {
  return (
    <span className="flex items-center gap-3">
      {items.map(([k, c]) => (
        <span key={k} className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
          <span className="h-2 w-2 rounded-full" style={{ background: c }} />
          {SERIES[k].label}
        </span>
      ))}
    </span>
  );
}

function ChartFrame({
  title,
  legend,
  onToggle,
  isTable,
  children,
}: {
  title: string;
  legend?: React.ReactNode;
  onToggle: () => void;
  isTable?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 flex-1 text-[13.5px] font-medium">{title}</h3>
        {legend}
        <button
          onClick={onToggle}
          title={isTable ? "Show chart" : "Show as table"}
          aria-label={isTable ? "Show chart" : "Show as table"}
          className={cn(
            "rounded-md p-1.5 text-muted-foreground transition hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10",
          )}
        >
          {isTable ? <LineIcon className="h-3.5 w-3.5" /> : <Table2 className="h-3.5 w-3.5" />}
        </button>
      </div>
      {children}
    </div>
  );
}
