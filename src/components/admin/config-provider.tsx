"use client";

// Shared config state for the whole admin area. Fetches the masked config once
// and exposes per-form partial saves — `saveKeys([...])` POSTs only that form's
// keys, so each <ConfigForm>'s Save button is independent and never clobbers
// another form's unsaved edits.
import * as React from "react";
import { toast } from "sonner";

type Masked = Record<string, string | boolean>;

type Ctx = {
  ready: boolean;
  isSet: (k: string) => boolean;
  displayVal: (k: string, secret?: boolean) => string;
  hasEdits: (keys: string[]) => boolean;
  setEdit: (k: string, v: string) => void;
  clearEdit: (k: string) => void;
  saveKeys: (keys: string[]) => Promise<void>;
  savePatch: (patch: Record<string, string>) => Promise<boolean>;
  runTest: (kind: "whatsapp" | "cloudinary") => Promise<void>;
  genVapid: () => Promise<void>;
  savingKey: string; // first key of the form currently saving, or ""
  testing: string;
};

const ConfigCtx = React.createContext<Ctx | null>(null);

export function useConfig(): Ctx {
  const c = React.useContext(ConfigCtx);
  if (!c) throw new Error("useConfig must be used inside <ConfigProvider>");
  return c;
}

export function ConfigProvider({
  enabled = true,
  children,
}: {
  enabled?: boolean;
  children: React.ReactNode;
}) {
  const [masked, setMasked] = React.useState<Masked | null>(enabled ? null : {});
  const [edits, setEdits] = React.useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = React.useState("");
  const [testing, setTesting] = React.useState("");

  React.useEffect(() => {
    if (!enabled) return;
    fetch("/api/admin-settings")
      .then((r) => r.json())
      .then((d) => setMasked(d.config || {}))
      .catch(() => toast.error("Could not load settings"));
  }, [enabled]);

  const isSet = (k: string) =>
    masked?.[k] === true || (typeof masked?.[k] === "string" && masked?.[k] !== "");
  const displayVal = (k: string, secret?: boolean) =>
    k in edits ? edits[k] : secret ? "" : (masked?.[k] as string) || "";
  const hasEdits = (keys: string[]) =>
    keys.some((k) => k in edits && edits[k] !== (masked?.[k] ?? ""));
  const setEdit = (k: string, v: string) => setEdits((e) => ({ ...e, [k]: v }));
  const clearEdit = (k: string) =>
    setEdits((e) => {
      const n = { ...e };
      delete n[k];
      return n;
    });

  const refresh = async () => {
    const d = await (await fetch("/api/admin-settings")).json().catch(() => ({}));
    if (d.config) setMasked(d.config);
  };

  const saveKeys = async (keys: string[]) => {
    const body: Record<string, string> = {};
    for (const k of keys) if (k in edits) body[k] = edits[k];
    if (Object.keys(body).length === 0) return;
    setSavingKey(keys[0]);
    const res = await fetch("/api/admin-settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setSavingKey("");
    if (res.ok) {
      toast.success("Saved");
      await refresh();
      setEdits((e) => {
        const n = { ...e };
        for (const k of keys) delete n[k];
        return n;
      });
    } else {
      const d = await res.json().catch(() => ({}));
      toast.error(d.error || "Save failed");
    }
  };

  // Immediate single-action save (used by instant kill-switch toggles).
  const savePatch = async (patch: Record<string, string>): Promise<boolean> => {
    const firstKey = Object.keys(patch)[0];
    if (!firstKey) return false;
    setSavingKey(firstKey);
    const res = await fetch("/api/admin-settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    setSavingKey("");
    if (res.ok) {
      await refresh();
      setEdits((e) => {
        const n = { ...e };
        for (const k of Object.keys(patch)) delete n[k];
        return n;
      });
      return true;
    }
    const d = await res.json().catch(() => ({}));
    toast.error(d.error || "Save failed");
    return false;
  };

  const runTest = async (kind: "whatsapp" | "cloudinary") => {
    setTesting(kind);
    const res = await fetch("/api/admin-settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: `test-${kind}`, ...edits }),
    });
    setTesting("");
    const d = await res.json().catch(() => ({}));
    if (d.ok) toast.success(`✓ ${d.info || "Connected"}`);
    else toast.error(d.error || "Test failed");
  };

  const genVapid = async () => {
    setTesting("vapid");
    const res = await fetch("/api/admin-settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "gen-vapid" }),
    });
    setTesting("");
    const d = await res.json().catch(() => ({}));
    if (d.vapidPublicKey) {
      setEdit("vapidPublicKey", d.vapidPublicKey);
      setEdit("vapidPrivateKey", d.vapidPrivateKey);
      toast.success("VAPID keys generated — click Save to store them");
    } else toast.error("Could not generate keys");
  };

  const value: Ctx = {
    ready: masked !== null,
    isSet,
    displayVal,
    hasEdits,
    setEdit,
    clearEdit,
    saveKeys,
    savePatch,
    runTest,
    genVapid,
    savingKey,
    testing,
  };
  return <ConfigCtx.Provider value={value}>{children}</ConfigCtx.Provider>;
}
