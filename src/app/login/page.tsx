"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { Lock, Loader2, ShieldCheck, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function LoginPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-linear-to-br from-[#008069] to-[#00a884]">
          <Loader2 className="h-8 w-8 animate-spin text-white" />
        </div>
      }
    >
      <LoginForm />
    </React.Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [error, setError] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [appName, setAppName] = React.useState("WhatFree");
  const [googleOn, setGoogleOn] = React.useState(false);
  // undefined = checking; false = first-run (no account yet); true = normal login
  const [configured, setConfigured] = React.useState<boolean | undefined>(undefined);

  React.useEffect(() => {
    // NextAuth sends ?error=... on a failed OAuth (e.g. unapproved email)
    if (params.get("error"))
      setError("This Google account isn't authorized. Ask an admin to add your email.");
    fetch("/api/app-info")
      .then((r) => r.json())
      .then((d) => {
        setConfigured(!!d.configured);
        setGoogleOn(!!d.googleOn);
        if (d.appName) setAppName(d.appName);
      })
      .catch(() => setConfigured(true));
  }, [params]);

  const isSetup = configured === false;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!username.trim()) return setError("Username required");
    if (isSetup) {
      if (password.length < 8) return setError("Password must be at least 8 characters");
      if (password !== confirm) return setError("Passwords don't match");
    }
    setLoading(true);
    const res = await signIn("credentials", {
      username: username.trim(),
      password,
      redirect: false,
    });
    if (res?.ok && !res.error) {
      router.replace("/");
      return;
    }
    if (isSetup) {
      setLoading(false);
      setError("Could not create account");
      return;
    }
    // Failed sign-in: check whether we're rate-limited to give a specific reason.
    try {
      const s = await (
        await fetch("/api/auth-status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: username.trim() }),
        })
      ).json();
      setError(
        s?.locked
          ? `Too many attempts. Please wait about ${s.retryMinutes} minute${s.retryMinutes === 1 ? "" : "s"} and try again.`
          : "Wrong username or password. If this account is disabled, ask an admin.",
      );
    } catch {
      setError("Wrong username or password.");
    }
    setLoading(false);
  };

  const google = async () => {
    setError("");
    setLoading(true);
    await signIn("google", { callbackUrl: "/" });
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-linear-to-br from-[#008069] to-[#00a884] p-4">
      <form
        onSubmit={submit}
        className="w-full max-w-sm space-y-5 rounded-3xl border border-white/10 bg-white/95 p-8 shadow-2xl backdrop-blur dark:bg-[#111b21]/95"
      >
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#00a884] text-3xl text-white shadow-lg">
            {isSetup ? <ShieldCheck className="h-7 w-7" /> : "💬"}
          </div>
          <h1 className="text-xl font-bold">{appName}</h1>
          <p className="text-xs text-muted-foreground">
            {isSetup ? "First-time setup — create your admin account" : "Team inbox · sign in"}
          </p>
        </div>

        {configured === undefined ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <>
            {isSetup && (
              <p className="rounded-xl bg-[#00a884]/10 p-3 text-xs text-muted-foreground">
                👋 Welcome! No account exists yet —{" "}
                <b>the first account created becomes the admin</b>. Set it up now (right after
                deploying) before sharing the URL.
              </p>
            )}

            <div className="relative">
              <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="text"
                placeholder={isSetup ? "Choose a username" : "Username"}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                className="h-12 rounded-xl pl-9"
                autoFocus
              />
            </div>

            <div className="relative">
              <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="password"
                placeholder={isSetup ? "Create a password (min 8 chars)" : "Password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={isSetup ? "new-password" : "current-password"}
                className="h-12 rounded-xl pl-9"
              />
            </div>

            {isSetup && (
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="password"
                  placeholder="Confirm password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className="h-12 rounded-xl pl-9"
                />
              </div>
            )}

            {error && <p className="text-center text-sm text-red-500">{error}</p>}

            <Button
              type="submit"
              disabled={loading || !password}
              className="h-12 w-full rounded-xl bg-[#008069] text-white hover:bg-[#00695c]"
            >
              {loading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : isSetup ? (
                "Create account & continue"
              ) : (
                "Sign in"
              )}
            </Button>

            {googleOn && !isSetup && (
              <>
                <div className="flex items-center gap-3">
                  <div className="h-px flex-1 bg-border" />
                  <span className="text-xs text-muted-foreground">or</span>
                  <div className="h-px flex-1 bg-border" />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={google}
                  disabled={loading}
                  className="h-12 w-full gap-2 rounded-xl"
                >
                  <svg viewBox="0 0 24 24" className="h-5 w-5">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.99.66-2.26 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z"
                    />
                  </svg>
                  Continue with Google
                </Button>
              </>
            )}
          </>
        )}
      </form>
    </div>
  );
}
