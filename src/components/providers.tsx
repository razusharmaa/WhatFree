"use client";

import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiError } from "@/lib/api-client";

// ---------------------------------------------------------------------------
// Client data layer.
//
// The defaults are tuned for an app where several screens read the same few
// endpoints (app-info, labels, users, config) and where a stale read is
// cheap but a wasted round trip on a metered connection is not.
//
// The retry rule is the important one: retrying a 401/403/404 is pointless —
// the answer will not change — and retrying a 400 hides a real validation bug
// behind three identical failures.
// ---------------------------------------------------------------------------

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Data stays fresh for 30s: navigating between admin screens and back
        // no longer refires every request.
        staleTime: 30_000,
        // Keep unused data around briefly so a return visit paints instantly
        // from cache while it revalidates behind the scenes.
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
        retry: (failureCount, error) => {
          const status = error instanceof ApiError ? error.status : 0;
          // Client errors are the caller's fault — never retry them.
          if (status >= 400 && status < 500) return false;
          return failureCount < 2;
        },
        retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
      },
      mutations: {
        // A mutation that failed validation must surface immediately, not
        // silently repeat a write that might not be idempotent.
        retry: false,
      },
    },
  });
}

let browserClient: QueryClient | undefined;

function getQueryClient() {
  // On the server every request needs its own client, or one user's data could
  // be handed to the next. In the browser reuse one, so the cache survives
  // navigation — that reuse is the entire point.
  if (typeof window === "undefined") return makeQueryClient();
  browserClient ??= makeQueryClient();
  return browserClient;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = React.useState(getQueryClient);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
