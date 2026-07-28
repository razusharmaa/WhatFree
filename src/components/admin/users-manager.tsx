"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft,
  Loader2,
  Plus,
  Trash2,
  KeyRound,
  UserPlus,
  ShieldCheck,
  ChevronDown,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { CARD, FIELD, PRIMARY_BTN } from "@/components/admin/admin-ui";

type Role = "agent" | "editor" | "admin";
type U = {
  id: string;
  username: string;
  email: string;
  name: string;
  role: Role;
  disabled: boolean;
  method: "password" | "google";
};

const ROLE_INFO: Record<Role, { label: string; hint: string; color: string; dot: string }> = {
  agent: {
    label: "Agent",
    hint: "Chat only — reply to customers, labels & notes",
    color: "text-[#008069] dark:text-[#25d366]",
    dot: "bg-[#25d366]",
  },
  editor: {
    label: "Editor",
    hint: "Agent + templates, branding, business tools, AI & broadcasts",
    color: "text-[#1e88c7] dark:text-[#53bdeb]",
    dot: "bg-[#53bdeb]",
  },
  admin: {
    label: "Admin",
    hint: "Full access + WhatsApp/Cloudinary credentials & manage users",
    color: "text-[#c77e17] dark:text-[#f5a623]",
    dot: "bg-[#f5a623]",
  },
};

const ROLES = Object.keys(ROLE_INFO) as Role[];

/** A shadcn dropdown role picker showing each role's description — replaces the plain <select>. */
function RolePicker({
  value,
  onChange,
  full,
  allowAdmin = true,
}: {
  value: Role;
  onChange: (r: Role) => void;
  full?: boolean;
  allowAdmin?: boolean;
}) {
  const info = ROLE_INFO[value];
  // Editors can't assign the admin role (unless the row is already an admin, which they can't reach anyway).
  const options = allowAdmin ? ROLES : ROLES.filter((r) => r !== "admin" || r === value);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "inline-flex items-center gap-2 rounded-xl border bg-[#f0f2f5] text-[14px] outline-none transition hover:brightness-[0.98] focus-visible:ring-2 focus-visible:ring-[#00a884]/30 dark:border-[#222d34] dark:bg-[#202c33]",
          full ? "h-11 w-full justify-between px-3.5" : "h-9 px-3 text-sm",
        )}
      >
        <span className="flex items-center gap-2">
          <span className={cn("h-2 w-2 rounded-full", info.dot)} />
          <span className={cn("font-medium", info.color)}>{info.label}</span>
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-50" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align={full ? "start" : "end"} className="w-72">
        <DropdownMenuRadioGroup value={value} onValueChange={(v) => onChange(v as Role)}>
          {options.map((r) => (
            <DropdownMenuRadioItem key={r} value={r} className="items-start gap-2 py-2 pl-2.5">
              <span className="flex flex-col gap-0.5">
                <span className="flex items-center gap-2">
                  <span className={cn("h-2 w-2 rounded-full", ROLE_INFO[r].dot)} />
                  <span className={cn("font-medium", ROLE_INFO[r].color)}>
                    {ROLE_INFO[r].label}
                  </span>
                </span>
                <span className="text-[11px] leading-snug text-muted-foreground">
                  {ROLE_INFO[r].hint}
                </span>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function UsersManager({
  embedded = false,
  canAssignAdmin = true,
  method = "password",
  showRoles,
}: {
  embedded?: boolean;
  canAssignAdmin?: boolean;
  method?: "password" | "google"; // this instance manages username/password OR Google accounts
  showRoles?: boolean;
}) {
  const router = useRouter();
  const isGoogle = method === "google";
  const rolesVisible = showRoles ?? !isGoogle;
  const [users, setUsers] = React.useState<U[] | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [nu, setNu] = React.useState({
    username: "",
    name: "",
    password: "",
    email: "",
    role: "agent" as Role,
  });
  // only this instance's accounts (password vs google)
  const shown = users?.filter((u) => u.method === method) ?? null;
  // per-user password reset
  const [resetFor, setResetFor] = React.useState<string | null>(null);
  const [resetPw, setResetPw] = React.useState("");
  // delete confirmation dialog
  const [confirmDel, setConfirmDel] = React.useState<U | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      const d = await (await fetch("/api/users")).json();
      setUsers(d.users || []);
    } catch {
      toast.error("Could not load users");
    }
  }, []);
  React.useEffect(() => {
    load();
  }, [load]);

  const create = async () => {
    if (busy) return;
    const body = isGoogle
      ? { email: nu.email.trim(), name: nu.name, role: nu.role }
      : { username: nu.username.trim(), password: nu.password, name: nu.name, role: nu.role };
    if (isGoogle ? !nu.email.trim() : !nu.username.trim() || nu.password.length < 8)
      return toast.error(
        isGoogle ? "Enter a Gmail address" : "Username and an 8+ char password required",
      );
    setBusy(true);
    const res = await fetch("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setBusy(false);
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      toast.success(isGoogle ? `Approved ${nu.email}` : `User "${nu.username}" created`);
      setNu({ username: "", name: "", password: "", email: "", role: "agent" });
      load();
    } else toast.error(d.error || "Could not add account");
  };

  const changeRole = async (id: string, role: Role) => {
    const res = await fetch("/api/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, role }),
    });
    if (res.ok) {
      toast.success("Role updated");
      load();
    } else {
      const d = await res.json().catch(() => ({}));
      toast.error(d.error || "Failed");
    }
  };

  const toggleDisabled = async (u: U) => {
    const res = await fetch("/api/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: u.id, disabled: !u.disabled }),
    });
    if (res.ok) {
      toast.success(u.disabled ? "User enabled" : "User disabled");
      load();
    } else {
      const d = await res.json().catch(() => ({}));
      toast.error(d.error || "Couldn't update this user");
    }
  };

  const resetPassword = async (id: string) => {
    if (resetPw.length < 8) return toast.error("Password must be at least 8 characters");
    const res = await fetch("/api/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, password: resetPw }),
    });
    if (res.ok) {
      toast.success("Password reset");
      setResetFor(null);
      setResetPw("");
    } else {
      const d = await res.json().catch(() => ({}));
      toast.error(d.error || "Couldn't reset the password");
    }
  };

  const confirmRemove = async () => {
    const u = confirmDel;
    if (!u || deleting) return;
    setDeleting(true);
    const res = await fetch(`/api/users?id=${u.id}`, { method: "DELETE" });
    setDeleting(false);
    if (res.ok) {
      toast.success("User removed");
      setConfirmDel(null);
      load();
    } else {
      const d = await res.json().catch(() => ({}));
      toast.error(d.error || "Couldn't remove this user");
    }
  };

  const inner = (
    <div className="space-y-5">
      {/* Roles explainer */}
      {rolesVisible && (
        <div className={cn(CARD, "p-5 sm:p-6")}>
          <div className="mb-3 flex items-center gap-2 text-[15px] font-semibold tracking-tight">
            <ShieldCheck className="h-5 w-5 text-[#00a884]" /> Roles &amp; access
          </div>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {ROLES.map((r) => (
              <div
                key={r}
                className="rounded-xl border border-black/6 bg-[#f5f5f7] p-3 dark:border-white/6 dark:bg-white/3"
              >
                <div className="mb-1 flex items-center gap-2">
                  <span className={cn("h-2 w-2 rounded-full", ROLE_INFO[r].dot)} />
                  <span className={cn("text-sm font-semibold", ROLE_INFO[r].color)}>
                    {ROLE_INFO[r].label}
                  </span>
                </div>
                <p className="text-[12px] leading-snug text-muted-foreground">
                  {ROLE_INFO[r].hint}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add account */}
      <div className={cn(CARD, "p-5 sm:p-6")}>
        <div className="mb-4 flex items-center gap-2 text-[15px] font-semibold tracking-tight">
          <UserPlus className="h-5 w-5 text-[#00a884]" />{" "}
          {isGoogle ? "Approve a Google account" : "Add an account"}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {isGoogle ? (
            <div className="sm:col-span-2">
              <Field label="Gmail address">
                <Input
                  placeholder="name@gmail.com"
                  value={nu.email}
                  onChange={(e) => setNu({ ...nu, email: e.target.value })}
                  className={FIELD}
                />
              </Field>
            </div>
          ) : (
            <>
              <Field label="Username">
                <Input
                  placeholder="e.g. sita"
                  value={nu.username}
                  onChange={(e) => setNu({ ...nu, username: e.target.value })}
                  className={FIELD}
                />
              </Field>
              <Field label="Password">
                <Input
                  type="password"
                  placeholder="At least 8 characters"
                  value={nu.password}
                  onChange={(e) => setNu({ ...nu, password: e.target.value })}
                  className={FIELD}
                />
              </Field>
            </>
          )}
          <Field label="Display name" hint="optional">
            <Input
              placeholder="Full name"
              value={nu.name}
              onChange={(e) => setNu({ ...nu, name: e.target.value })}
              className={FIELD}
            />
          </Field>
          <Field label="Role">
            <RolePicker
              value={nu.role}
              onChange={(r) => setNu({ ...nu, role: r })}
              full
              allowAdmin={canAssignAdmin}
            />
          </Field>
        </div>
        {isGoogle && (
          <p className="mt-3 text-[12px] text-muted-foreground">
            Turn on &amp; configure “Continue with Google” above for these approvals to work.
          </p>
        )}
        <Button onClick={create} disabled={busy} className={cn(PRIMARY_BTN, "mt-5 gap-1.5")}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}{" "}
          {isGoogle ? "Approve email" : "Create user"}
        </Button>
      </div>

      {/* User list */}
      <div className="space-y-2.5">
        <p className="px-1 text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">
          {isGoogle ? "Approved Google accounts" : "Team members"}{" "}
          {shown && <span className="font-normal normal-case">· {shown.length}</span>}
        </p>
        {!shown ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>
        ) : shown.length === 0 ? (
          <div className={cn(CARD, "flex flex-col items-center gap-1 p-8 text-center")}>
            <ShieldCheck className="mb-1 h-8 w-8 text-muted-foreground/40" />
            <p className="text-sm font-medium">
              {isGoogle ? "No approved Google accounts yet" : "No teammates yet"}
            </p>
            <p className="text-xs text-muted-foreground">
              {isGoogle
                ? "Approve a Gmail address above to let someone sign in with Google."
                : "Add an account above to give someone access."}
            </p>
          </div>
        ) : (
          shown.map((u) => (
            <div key={u.id} className={cn(CARD, "p-4", u.disabled && "opacity-60")}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#00a884]/15 text-sm font-semibold text-[#008069] dark:text-[#25d366]">
                  {(u.name || u.username || u.email).slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1 basis-40">
                  <p className="truncate text-[15px] font-medium leading-tight">
                    {u.name || u.username || u.email}{" "}
                    {u.disabled && (
                      <span className="text-[11px] font-normal text-red-500">(disabled)</span>
                    )}
                  </p>
                  <p className="flex items-center gap-1 truncate text-[13px] text-muted-foreground">
                    {u.method === "google" ? <>🔓 {u.email}</> : <>@{u.username}</>}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <RolePicker
                    value={u.role}
                    onChange={(r) => changeRole(u.id, r)}
                    allowAdmin={canAssignAdmin}
                  />
                  {!isGoogle && (
                    <button
                      onClick={() => {
                        setResetFor(resetFor === u.id ? null : u.id);
                        setResetPw("");
                      }}
                      className="rounded-full p-2.5 text-muted-foreground transition hover:bg-black/5 dark:hover:bg-white/10"
                      title="Reset password"
                    >
                      <KeyRound className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    onClick={() => toggleDisabled(u)}
                    className="rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-muted-foreground transition hover:bg-black/5 dark:hover:bg-white/10"
                    title={u.disabled ? "Enable" : "Disable"}
                  >
                    {u.disabled ? "Enable" : "Disable"}
                  </button>
                  <button
                    onClick={() => setConfirmDel(u)}
                    className="rounded-full p-2.5 text-red-500 transition hover:bg-red-500/10"
                    title="Remove"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              {resetFor === u.id && (
                <div className="mt-3 flex gap-2 border-t border-black/6 pt-3 dark:border-white/6">
                  <Input
                    type="password"
                    placeholder="New password (min 8)"
                    value={resetPw}
                    onChange={(e) => setResetPw(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") resetPassword(u.id);
                    }}
                    className={FIELD}
                  />
                  <Button
                    onClick={() => resetPassword(u.id)}
                    className={cn(PRIMARY_BTN, "shrink-0")}
                  >
                    Set
                  </Button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Delete confirmation — shadcn dialog instead of a native alert */}
      <Dialog
        open={!!confirmDel}
        onOpenChange={(o) => {
          if (!o) setConfirmDel(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Remove this account?</DialogTitle>
            <DialogDescription>
              {confirmDel && (
                <>
                  <b className="text-foreground">
                    {confirmDel.name || confirmDel.username || confirmDel.email}
                  </b>{" "}
                  will lose access immediately and be logged out. This can&apos;t be undone.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" className="h-10 rounded-xl px-4" />}>
              Cancel
            </DialogClose>
            <Button
              onClick={confirmRemove}
              disabled={deleting}
              className="h-10 gap-1.5 rounded-xl bg-red-600 px-4 text-white hover:bg-red-700"
            >
              {deleting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}{" "}
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );

  if (embedded) return <div className="mx-auto max-w-3xl">{inner}</div>;

  return (
    <div className="min-h-dvh bg-[#f5f5f7] dark:bg-black">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-black/5 bg-[#008069] px-4 py-3.5 text-white dark:border-white/10 dark:bg-[#1c1c1e]">
        <button
          onClick={() => router.push("/")}
          className="rounded-full p-2 transition hover:bg-white/15"
          aria-label="Back"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="font-semibold leading-tight tracking-tight">Manage users</h1>
          <p className="text-[11px] text-white/75">Give your team access with the right role</p>
        </div>
      </header>
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">{inner}</div>
    </div>
  );
}

/** Labeled field wrapper — consistent Apple-style spacing across the admin forms. */
function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="px-0.5 text-[13px] font-medium text-foreground/80">
        {label}
        {hint && <span className="ml-1 font-normal text-muted-foreground">· {hint}</span>}
      </span>
      {children}
    </label>
  );
}
