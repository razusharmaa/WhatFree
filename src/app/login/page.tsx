"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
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
  const params = useSearchParams();
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [error, setError] = React.useState(() => {
    const err = params.get("error");
    if (err === "CredentialsSignin") return "Wrong username or password.";
    if (err) return "This Google account isn't authorized. Ask an admin to add your email.";
    return "";
  });
  const [loading, setLoading] = React.useState(false);
  const [appName, setAppName] = React.useState("WhatFree");
  const [googleOn, setGoogleOn] = React.useState(false);
  // undefined = checking; false = first-run (no account yet); true = normal login
  const [configured, setConfigured] = React.useState<boolean | undefined>(undefined);
  // Refs read the real DOM value on submit — browsers often autofill inputs
  // without firing React's onChange until a user gesture.
  const usernameRef = React.useRef<HTMLInputElement>(null);
  const passwordRef = React.useRef<HTMLInputElement>(null);
  const confirmRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    fetch("/api/app-info", { signal: AbortSignal.timeout(8000) })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("app-info failed"))))
      .then((d) => {
        setConfigured(!!d.configured);
        setGoogleOn(!!d.googleOn);
        if (d.appName) setAppName(d.appName);
      })
      .catch(() => setConfigured(true));
  }, []);

  const isSetup = configured === false;

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (loading) return;
    setError("");

    const rawUser = (usernameRef.current?.value ?? username).trim();
    const rawPass = passwordRef.current?.value ?? password;
    const rawConfirm = confirmRef.current?.value ?? confirm;
    if (rawUser !== username) setUsername(rawUser);
    if (rawPass !== password) setPassword(rawPass);
    if (rawConfirm !== confirm) setConfirm(rawConfirm);

    if (!rawUser) return setError("Username required");
    if (!rawPass) return setError("Password required");
    if (isSetup) {
      if (rawPass.length < 8) return setError("Password must be at least 8 characters");
      if (rawPass !== rawConfirm) return setError("Passwords don't match");
    }

    setLoading(true);
    let navigated = false;
    try {
      // Bound signIn with a timeout so a hung or non-JSON auth response can
      // never leave the login button spinning indefinitely.
      const res = await Promise.race([
        signIn("credentials", {
          username: rawUser,
          password: rawPass,
          callbackUrl: "/",
          redirect: false,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("Sign-in timed out. Please try again.")), 15_000),
        ),
      ]);

      if (res?.ok && !res.error) {
        // Confirm the session cookie actually landed before navigating; avoids
        // soft-redirecting to "/" only to bounce back to "/login" with loading=true.
        const check = await fetch("/api/me", {
          cache: "no-store",
          signal: AbortSignal.timeout(5000),
        }).catch(() => null);
        if (check?.ok) {
          navigated = true;
          window.location.assign("/");
          // Fallback: if navigation is cancelled, don't stay stuck spinning.
          setTimeout(() => setLoading(false), 4000);
          return;
        }
      }

      if (res?.error === "MissingCSRF") {
        setError("Security token refreshed — please tap Sign in again.");
        return;
      }

      if (isSetup) {
        setError("Could not create account");
        return;
      }

      // Failed sign-in: check whether we're rate-limited to give a specific reason.
      try {
        const s = await (
          await fetch("/api/auth-status", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username: rawUser }),
            signal: AbortSignal.timeout(5000),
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
    } catch (err) {
      setError(
        err instanceof Error && err.message ? err.message : "Sign-in failed. Please try again.",
      );
    } finally {
      if (!navigated) setLoading(false);
    }
  };

  const google = async () => {
    if (loading) return;
    setError("");
    setLoading(true);
    try {
      await signIn("google", { callbackUrl: "/" });
    } catch {
      setError("Could not start Google sign-in. Please try again.");
      setLoading(false);
    }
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
                ref={usernameRef}
                id="login-username"
                name="username"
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
                ref={passwordRef}
                id="login-password"
                name="password"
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
                  ref={confirmRef}
                  id="login-confirm"
                  name="confirm"
                  type="password"
                  placeholder="Confirm password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  autoComplete="new-password"
                  className="h-12 rounded-xl pl-9"
                />
              </div>
            )}

            {error && <p className="text-center text-sm text-red-500">{error}</p>}

            <Button
              type="submit"
              disabled={loading}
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
