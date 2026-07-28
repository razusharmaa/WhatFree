"use client";

// Renders one settings form from a FormSpec: intro, a "get your credentials"
// link, optional on/off toggle (Google), fields, Test/Generate helpers, and its
// OWN Save button that persists only this form's keys.
import * as React from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ExternalLink, Loader2, Zap, KeyRound, Check } from "lucide-react";
import { CARD, FIELD, PRIMARY_BTN } from "@/components/admin/admin-ui";
import { useConfig } from "@/components/admin/config-provider";
import type { FormSpec } from "@/components/admin/sections";

export function ConfigForm({ spec }: { spec: FormSpec }) {
  const cfg = useConfig();
  const keys = [...spec.fields.map((f) => f.key), ...(spec.toggleKey ? [spec.toggleKey] : [])];
  const dirty = cfg.hasEdits(keys);
  const saving = cfg.savingKey === keys[0];
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  // Which already-configured fields the user has chosen to edit.
  const [editing, setEditing] = React.useState<Set<string>>(new Set());
  const startEdit = (k: string) => setEditing((s) => new Set(s).add(k));
  const cancelEdit = (k: string) => {
    cfg.clearEdit(k);
    setEditing((s) => {
      const n = new Set(s);
      n.delete(k);
      return n;
    });
  };
  const save = async () => {
    await cfg.saveKeys(keys);
    setEditing(new Set());
  };

  return (
    <section className={cn(CARD, "@container p-5 sm:p-6")}>
      <div className="mb-1 flex items-center gap-2">
        <h2 className="flex-1 text-base font-semibold tracking-tight">{spec.title}</h2>
        {spec.required && (
          <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-[10px] font-medium text-red-500">
            Required
          </span>
        )}
      </div>
      <p className="mb-4 text-[13px] leading-relaxed text-muted-foreground">{spec.intro}</p>

      {spec.tokenUrl && (
        <a
          href={spec.tokenUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mb-4 inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-[12px] font-medium transition hover:bg-muted"
        >
          <ExternalLink className="h-3.5 w-3.5 shrink-0" />{" "}
          {spec.tokenLabel || "Get your credentials"} →
        </a>
      )}

      {spec.toggleKey &&
        (() => {
          const tk = spec.toggleKey!;
          const canEnable = (spec.toggleRequires || []).every(
            (k) => cfg.isSet(k) || cfg.displayVal(k).trim() !== "",
          );
          const isOn = cfg.displayVal(tk) === "true";
          const disabled = !canEnable && !isOn;
          return (
            <div className="mb-4">
              <label
                className={cn(
                  "flex items-center justify-between rounded-md border px-4 py-3",
                  disabled ? "cursor-not-allowed opacity-70" : "cursor-pointer",
                )}
              >
                <span className="text-[14px] font-medium">{spec.toggleLabel}</span>
                <span
                  className={cn(
                    "relative inline-flex h-[24px] w-[42px] shrink-0 items-center rounded-full transition-colors",
                    isOn ? "bg-[#00a884]" : "bg-muted-foreground/30",
                  )}
                >
                  <input
                    type="checkbox"
                    checked={isOn}
                    disabled={disabled}
                    onChange={(e) => cfg.setEdit(tk, e.target.checked ? "true" : "")}
                    className="peer sr-only"
                  />
                  <span
                    className={cn(
                      "absolute left-0.5 h-[20px] w-[20px] rounded-full bg-background shadow-sm transition-transform",
                      isOn && "translate-x-[18px]",
                    )}
                  />
                </span>
              </label>
              {disabled && (
                <p className="mt-2 text-[12px] text-amber-600 dark:text-amber-500">
                  Fill in the Client ID and secret below first, then you can turn this on.
                </p>
              )}
            </div>
          );
        })()}

      {spec.redirectHint && (
        <p className="mb-4 rounded-md border bg-muted/40 p-3 text-[12px] leading-relaxed text-muted-foreground">
          In Google, set the <b>Authorized redirect URI</b> to:{" "}
          <code className="break-all rounded bg-foreground/10 px-1 py-0.5">
            {origin}/api/auth/callback/google
          </code>
        </p>
      )}

      <div className="grid gap-x-5 gap-y-4 @2xl:grid-cols-2">
        {spec.fields.map((f) => {
          const configured = cfg.isSet(f.key);
          const isEditing = editing.has(f.key);
          const showValue = configured && !isEditing;
          return (
            <div key={f.key} className="flex flex-col gap-1.5">
              <label className="px-0.5 text-[13px] font-medium text-foreground/80">{f.label}</label>
              {showValue ? (
                <div className="flex h-10 items-center justify-between gap-2 rounded-md border bg-muted/30 px-3">
                  <span className="flex min-w-0 items-center gap-2 text-[14px]">
                    <Check className="h-4 w-4 shrink-0 text-[#00a884]" />
                    {f.secret ? (
                      <span className="text-muted-foreground">Configured</span>
                    ) : (
                      <span className="truncate">{cfg.displayVal(f.key)}</span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => startEdit(f.key)}
                    className="shrink-0 rounded px-1.5 text-[13px] font-medium text-foreground/70 transition hover:text-foreground hover:underline"
                  >
                    Edit
                  </button>
                </div>
              ) : (
                <>
                  <Input
                    type={f.secret ? "password" : "text"}
                    className={FIELD}
                    autoFocus={isEditing}
                    placeholder={
                      f.secret ? (configured ? "Enter a new value" : "") : f.placeholder || ""
                    }
                    value={cfg.displayVal(f.key, f.secret)}
                    onChange={(e) => cfg.setEdit(f.key, e.target.value)}
                  />
                  {configured && (
                    <button
                      type="button"
                      onClick={() => cancelEdit(f.key)}
                      className="self-start px-0.5 text-[12px] text-muted-foreground transition hover:text-foreground hover:underline"
                    >
                      Cancel — keep the current value
                    </button>
                  )}
                </>
              )}
              {f.help && (
                <p className="px-0.5 text-[12px] leading-relaxed text-muted-foreground">{f.help}</p>
              )}
            </div>
          );
        })}
      </div>

      {(spec.test || spec.vapid) && (
        <div className="mt-4 flex gap-2">
          {spec.test && (
            <Button
              variant="outline"
              onClick={() => cfg.runTest(spec.test!)}
              disabled={cfg.testing === spec.test}
              className="h-9 gap-1.5 rounded-md px-4"
            >
              {cfg.testing === spec.test ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Zap className="h-4 w-4" />
              )}{" "}
              Test connection
            </Button>
          )}
          {spec.vapid && (
            <Button
              variant="outline"
              onClick={cfg.genVapid}
              disabled={cfg.testing === "vapid"}
              className="h-9 gap-1.5 rounded-md px-4"
            >
              {cfg.testing === "vapid" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <KeyRound className="h-4 w-4" />
              )}{" "}
              Generate keys
            </Button>
          )}
        </div>
      )}

      <div className="mt-5 border-t pt-4">
        <Button
          onClick={save}
          disabled={saving || !dirty}
          className={cn(PRIMARY_BTN, "gap-1.5 disabled:opacity-50")}
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{" "}
          {dirty ? "Save changes" : "Saved"}
        </Button>
      </div>
    </section>
  );
}
