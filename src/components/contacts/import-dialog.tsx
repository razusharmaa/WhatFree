"use client";

// CSV import (#13): pick a file → map columns → preview → import.
// Parsing happens client-side (papaparse); the server bulk-upserts and can
// stamp every imported contact with a label so they're easy to find after.
import * as React from "react";
import Papa from "papaparse";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import { Upload, FileSpreadsheet, ChevronDown, Loader2, Check, Tag } from "lucide-react";
import type { Label } from "@/components/inbox/types";

// What each CSV column becomes: the phone, the name, an attribute, or ignored.
type Mapping = "phone" | "name" | "attribute" | "skip";

export function ImportDialog({
  open,
  onClose,
  labels,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  labels: Label[];
  onImported: () => void;
}) {
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = React.useState("");
  const [headers, setHeaders] = React.useState<string[]>([]);
  const [rows, setRows] = React.useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = React.useState<Record<string, Mapping>>({});
  const [labelId, setLabelId] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) {
      setFileName("");
      setHeaders([]);
      setRows([]);
      setMapping({});
      setLabelId("");
    }
  }, [open]);

  const pickFile = (f: File) => {
    Papa.parse<Record<string, string>>(f, {
      header: true,
      skipEmptyLines: true,
      complete: (res) => {
        const cols = (res.meta.fields || []).filter(Boolean);
        if (cols.length === 0 || res.data.length === 0) {
          toast.error("That CSV appears to be empty");
          return;
        }
        setFileName(f.name);
        setHeaders(cols);
        setRows(res.data);
        // Guess the mapping from the header names.
        const guess: Record<string, Mapping> = {};
        let phoneTaken = false,
          nameTaken = false;
        for (const c of cols) {
          const lc = c.toLowerCase();
          if (!phoneTaken && /phone|mobile|number|whatsapp/.test(lc)) {
            guess[c] = "phone";
            phoneTaken = true;
          } else if (!nameTaken && /name/.test(lc)) {
            guess[c] = "name";
            nameTaken = true;
          } else guess[c] = "attribute";
        }
        if (!phoneTaken) guess[cols[0]] = "phone"; // fall back: first column is the number
        setMapping(guess);
      },
      error: () => toast.error("Could not read that file"),
    });
  };

  const phoneCol = headers.find((h) => mapping[h] === "phone");
  const ready = !!phoneCol && rows.length > 0;

  const runImport = async () => {
    if (!phoneCol) return;
    setBusy(true);
    const nameCol = headers.find((h) => mapping[h] === "name");
    const attrCols = headers.filter((h) => mapping[h] === "attribute");
    const payload = rows.map((r) => ({
      phone: r[phoneCol] || "",
      name: nameCol ? r[nameCol] || "" : "",
      attributes: Object.fromEntries(attrCols.map((c) => [c, r[c] || ""]).filter(([, v]) => v)),
    }));
    const res = await fetch("/api/contacts/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rows: payload, labelId: labelId || undefined }),
    });
    setBusy(false);
    if (res.ok) {
      const d = await res.json();
      toast.success(
        `Imported ${d.imported} new · updated ${d.updated}${d.invalid ? ` · skipped ${d.invalid} invalid` : ""}`,
      );
      onImported();
    } else {
      toast.error((await res.json().catch(() => ({}))).error || "Import failed");
    }
  };

  const mapLabel = (m: Mapping) =>
    m === "phone"
      ? "📞 Phone"
      : m === "name"
        ? "👤 Name"
        : m === "attribute"
          ? "🏷 Attribute"
          : "Skip";

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-[#00a884]" /> Import contacts
          </DialogTitle>
          <DialogDescription>
            Upload a CSV, tell us what each column is, and we&apos;ll add everyone. Existing
            contacts are updated, never duplicated.
          </DialogDescription>
        </DialogHeader>

        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) pickFile(f);
            e.target.value = "";
          }}
        />

        {headers.length === 0 ? (
          <button
            onClick={() => fileRef.current?.click()}
            className="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-black/15 px-6 py-10 text-muted-foreground transition hover:border-[#00a884]/50 hover:text-foreground dark:border-white/15"
          >
            <Upload className="h-8 w-8" />
            <span className="text-sm font-medium">Choose a CSV file</span>
            <span className="text-xs">
              First row must be column headers (e.g. phone, name, city)
            </span>
          </button>
        ) : (
          <div className="space-y-4">
            <p className="flex items-center gap-2 text-sm">
              <FileSpreadsheet className="h-4 w-4 shrink-0 text-[#00a884]" />
              <span className="min-w-0 truncate font-medium">{fileName}</span>
              <span className="shrink-0 text-muted-foreground">
                · {rows.length.toLocaleString()} rows
              </span>
              <button
                onClick={() => fileRef.current?.click()}
                className="ml-auto shrink-0 text-xs text-[#00a884] hover:underline"
              >
                Change file
              </button>
            </p>

            {/* column mapping */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Columns
              </p>
              <div className="max-h-[200px] space-y-1 overflow-y-auto pr-1">
                {headers.map((h) => (
                  <div
                    key={h}
                    className="flex items-center gap-2 rounded-lg bg-black/3 px-3 py-1.5 dark:bg-white/5"
                  >
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{h}</span>
                    <span className="max-w-[120px] truncate text-xs text-muted-foreground">
                      e.g. “{rows[0]?.[h] || ""}”
                    </span>
                    <DropdownMenu>
                      <DropdownMenuTrigger className="flex h-8 w-[120px] shrink-0 items-center justify-between gap-1 rounded-lg border bg-background px-2.5 text-xs font-medium transition hover:bg-muted dark:border-[#222d34] dark:bg-[#202c33]">
                        {mapLabel(mapping[h] || "skip")}
                        <ChevronDown className="h-3.5 w-3.5 opacity-50" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="min-w-[130px]">
                        <DropdownMenuRadioGroup
                          value={mapping[h] || "skip"}
                          onValueChange={(v) => {
                            const next = (v as Mapping) ?? "skip";
                            setMapping((m) => {
                              const out = { ...m, [h]: next };
                              // phone/name are single-assignment — demote any other column holding it
                              if (next === "phone" || next === "name") {
                                for (const k of Object.keys(out))
                                  if (k !== h && out[k] === next) out[k] = "attribute";
                              }
                              return out;
                            });
                          }}
                        >
                          <DropdownMenuRadioItem value="phone">📞 Phone</DropdownMenuRadioItem>
                          <DropdownMenuRadioItem value="name">👤 Name</DropdownMenuRadioItem>
                          <DropdownMenuRadioItem value="attribute">
                            🏷 Attribute
                          </DropdownMenuRadioItem>
                          <DropdownMenuRadioItem value="skip">Skip</DropdownMenuRadioItem>
                        </DropdownMenuRadioGroup>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                ))}
              </div>
              {!phoneCol && (
                <p className="text-xs text-red-500">Map one column as 📞 Phone to continue.</p>
              )}
            </div>

            {/* optional label stamp */}
            {labels.length > 0 && (
              <div className="flex items-center gap-2">
                <Tag className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="text-sm text-muted-foreground">Tag everyone with</span>
                <DropdownMenu>
                  <DropdownMenuTrigger className="flex h-8 min-w-[130px] items-center justify-between gap-1.5 rounded-lg border bg-background px-2.5 text-xs font-medium transition hover:bg-muted dark:border-[#222d34] dark:bg-[#202c33]">
                    {labelId ? (labels.find((l) => l.id === labelId)?.name ?? "Label") : "No label"}
                    <ChevronDown className="h-3.5 w-3.5 opacity-50" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="min-w-[160px]">
                    <DropdownMenuRadioGroup
                      value={labelId}
                      onValueChange={(v) => setLabelId(v ?? "")}
                    >
                      <DropdownMenuRadioItem value="">No label</DropdownMenuRadioItem>
                      {labels.map((l) => (
                        <DropdownMenuRadioItem key={l.id} value={l.id}>
                          <span
                            className="mr-1 h-2 w-2 rounded-full"
                            style={{ background: l.color }}
                          />{" "}
                          {l.name}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            onClick={runImport}
            disabled={!ready || busy}
            className="gap-1.5 bg-[#00a884] hover:bg-[#008f72]"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            Import {rows.length > 0 ? rows.length.toLocaleString() : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
