# Project map

**Read this before exploring the codebase.** It exists so an AI agent (or a new
contributor) can find the right file immediately instead of grepping through 283 files
and 32,000 lines. Keep it updated when you move things.

Stack: **Next.js 16** (App Router) · React 19 · TypeScript strict · Tailwind v4 ·
**Base UI** (shadcn) · MongoDB · Zod · TanStack Query.

---

## The one rule that matters

```
src/app/        routes only — parse the request, check the role, call src/server/, return
src/server/     ALL business logic, one folder per domain. Never imported by client components.
src/components/ UI, grouped the same way as src/server/
src/lib/        helpers safe for BOTH client and server (no DB, no secrets)
```

If you are writing business logic inside a route handler, stop — it belongs in
`src/server/`. Route handlers here are 5–30 lines.

---

## "I need to change X" → go here

| Task | File |
|---|---|
| Add/modify an API endpoint | `src/app/api/<name>/route.ts` |
| Validate a request body | `src/server/validation/schemas.ts` + `parseBody` from `http.ts` |
| Change what the inbox shows | `src/components/inbox/inbox.tsx` (1.8k lines — the shell) |
| Change a message bubble | `src/components/inbox/message-bubble.tsx` |
| Change the chat list / sidebar | `src/components/inbox/chat-sidebar.tsx` |
| Change the composer / attach menu | `src/components/inbox/composer.tsx` |
| Add an admin settings screen | `src/app/admin/<name>/page.tsx` + `src/components/admin/<name>-manager.tsx` |
| Add it to the admin sidebar | `src/components/admin/admin-shell.tsx` (`ADMIN_NAV`, `EDITOR_NAV`, `TITLES`) |
| Add a config field | `src/server/config/app-config.ts` (type + default + `SECRET_FIELDS` if secret) |
| Add a settings form field | `src/components/admin/sections.ts` (declarative `FORMS`) |
| Handle an inbound WhatsApp message | `src/server/whatsapp/webhook.ts` (723 lines — the router) |
| Send a WhatsApp message | `src/server/whatsapp/client.ts` |
| Change documentation | `src/server/docs/docs-content.ts` (data, not pages) |
| Change Terms / Privacy | `src/server/docs/legal-content.ts` |
| Add a database index | `src/server/db/mongo.ts` → `ensureIndexes()` |
| Record an auditable action | `logAudit()` from `src/server/audit/audit.ts` |
| Add shared admin styling | `src/components/admin/admin-ui.ts` (`CARD`, `FIELD`, `FIELD_TRIGGER`, `PRIMARY_BTN`) |

---

## `src/server/` by domain

| Folder | Owns |
|---|---|
| `analytics/` | `analytics.ts` (KPIs, `$facet` aggregation), `billing.ts` (real Meta cost), `weekly-report.ts` |
| `audit/` | `audit.ts` — `logAudit`, `listAudit`, the `AUDIT_ACTIONS` registry, TTL retention |
| `auth/` | `session.ts` (`getSessionUser`, `requireRole`), `roles.ts`, `credentials.ts`, `login-guard.ts` |
| `booking/` | `booking.ts` (config/appointments), `booking-engine.ts` (slot maths, chat flow) |
| `campaigns/` | `campaigns.ts` — broadcasts, audience resolution, self-chaining send worker |
| `commerce/` | `products.ts` (catalogue + variants), `orders.ts` |
| `config/` | `app-config.ts` (**encrypted settings, TTL-cached**), `features.ts` (module switches), `ai-provider.ts`, `base-url.ts` |
| `contacts/` | `contacts.ts` — CRM merge of chat activity + `wa_settings` |
| `db/` | `mongo.ts` — connection singleton + `ensureIndexes()` |
| `docs/` | `docs-content.ts`, `legal-content.ts` — all prose lives here as data |
| `forms/` | `forms.ts`, `form-engine.ts` — chat forms |
| `growth/` | `links.ts` (tracked links/QR), `attribution.ts`, `widget.ts` (served JS) |
| `inbox/` | `chat-rollup.ts` (**perf-critical**), `conversation.ts`, `labels.ts`, `automation.ts`, `knowledge.ts` |
| `media/` | `cloudinary.ts` |
| `security/` | `rate-limit.ts` |
| `users/` | `users.ts` |
| `validation/` | `http.ts` (`parseBody`, shared field types), `schemas.ts` (per-route schemas) |
| `webauthn/` | `webauthn.ts` — passkeys |
| `whatsapp/` | `webhook.ts` (inbound router), `client.ts` (outbound) |

---

## MongoDB collections

All names are literal strings in code — grep for them directly.

| Collection | Holds | Notes |
|---|---|---|
| `wachats` | every message | The big one. `createdAt` is an **ISO string, not a Date** |
| `wa_chat_rollup` | one summary doc per conversation | Powers the sidebar. `_id` = phone |
| `wa_settings` | per-contact CRM (name, labels, attributes, opt-out) | keyed by `phone` |
| `wa_config` | encrypted app settings (`_id: "app"`) + rollup watermark | |
| `wa_users` | team accounts | |
| `wa_audit` | audit trail | TTL index on `expireAt` |
| `wa_products` / `wa_orders` | catalogue and orders | |
| `wa_campaigns` / `wa_campaign_msgs` | broadcasts, one row per recipient | |
| `wa_appointments` / `wa_forms` / `wa_form_sessions` / `wa_form_submissions` | booking and chat forms | |
| `wa_links` | tracked links | |
| `wa_labels`, `wa_reads`, `wa_presence`, `wa_templates`, `wa_quickreplies`, `wa_knowledge`, `wa_scheduled`, `wa_push_subs`, `wa_billing`, `wa_rate`, `wa_login_guard` | supporting | |

---

## Conventions that will bite you

1. **This is Next.js 16.** `params` and `searchParams` are **Promises** — `await` them.
   Read `node_modules/next/dist/docs/` rather than trusting memory; several APIs changed.

2. **Base UI, not Radix.** Use the `render` prop, never `asChild`:
   ```tsx
   <PopoverTrigger render={<Button />}>Label</PopoverTrigger>   // children OUTSIDE render
   ```
   `DropdownMenuLabel` **must** be inside a `DropdownMenuGroup`/`RadioGroup` or it throws
   at runtime. `SelectValue` takes a formatter function to display a label for a value.
   `Select`'s `onValueChange` can emit `null` — handle it.

3. **`SelectTrigger` sets height via a variant class** (`data-[size=default]:h-8`).
   A plain `h-10` will not override it.

4. **Feature flags default ON**, so switching one off must store the literal string
   `"false"` — an empty string reads as "unset" and falls back to the env default.

5. **`createdAt` is an ISO string everywhere.** Bucket dates with `$substrBytes`, not
   `$toDate`/`$dateToString` — the parse cost is ~6× (measured 3.7s vs 0.57s at 100k docs).

6. **Sorts must match an index** or MongoDB sorts in memory and dies at 32MB.
   `wachats` has `{phone:1, createdAt:-1}` — sort that way and reverse in JS.

7. **Never `distinct()` on a large collection.** It builds one BSON array capped at 16MB
   and hard-fails past ~500k values. Use `$group` + `$count`, or read `wa_chat_rollup`.

8. **Never log or return a secret.** `getAppConfigMasked()` returns booleans for secret
   fields. `logAudit` records *which* settings changed, never their values.

9. **`JSON.stringify(NaN)` is `null`, and `Number(null)` is `0`.** This silently created
   free products. Use `num()` in `products.ts` or a Zod schema — never bare `Number()`.

10. **Numeric input** comes from `<input>` as a string. Validate with
    `src/lib/product-schema.ts` helpers before converting.

---

## Performance notes (do not regress these)

The chat list is polled every few seconds by every open tab. It used to aggregate the
**entire** `wachats` collection per poll — 3.06s at 100k messages.

`src/server/inbox/chat-rollup.ts` now maintains one summary doc per conversation behind a
watermark, so the sidebar reads `O(conversations)` instead of `O(messages)`. Measured at
100k messages / 2k contacts:

| Path | Before | After |
|---|---|---|
| Chat list (polled) | 3058ms | 118ms refresh + 258ms read |
| Analytics, 30 days | 6029ms | 970ms |
| Contacts list | 1358ms | 445ms |
| First rollup build | 239,917ms | 366ms (one `$merge` pass) |

**If you touch `chat-rollup.ts` or `analytics.ts`, re-measure.**

---

## Client data fetching

Use TanStack Query and the typed client — not bare `fetch`:

```tsx
import { useQuery } from "@tanstack/react-query";
import { apiGet, qs } from "@/lib/api-client";

const { data, isPending, error } = useQuery({
  queryKey: ["audit", category, page],           // the key IS the filter state
  queryFn: ({ signal }) => apiGet<Payload>(`/api/audit${qs({ category, page })}`, signal),
  placeholderData: (prev) => prev,
});
```

`apiGet`/`apiPost` throw `ApiError` carrying the server's own message, so validation
errors surface to the user unchanged. Provider: `src/components/providers.tsx`.

`src/components/admin/audit-manager.tsx` is the reference implementation — copy its shape.

---

## Verifying a change

**One command before any PR:**

```bash
npm run verify        # typecheck → lint → unit tests → build
```

Individually: `npm run typecheck` · `npm run lint` · `npm test` (watch) ·
`npm run test:run` · `npm run format` · `npm run analyze` (bundle treemap).

A **pre-commit hook** (husky + lint-staged) formats and lints staged files and runs the
unit tests. **CI** (`.github/workflows/ci.yml`) runs the same pipeline plus a production
`npm audit` on every push and PR.

### Unit tests — `tests/`

Vitest, ~0.4s, **no database or credentials needed**. Covers pure logic only:

| File | Covers |
|---|---|
| `tests/validation.test.ts` | Every request schema — the rules that replaced 46 `as` casts |
| `tests/product-schema.test.ts` | The `NaN → null → 0` trap that once created free products |
| `tests/docs.test.ts` | Docs integrity: no duplicate slugs, every admin screen documented, no operator-specific strings leaked |
| `tests/env.test.ts` | Startup config errors, incl. the unreplaced `<password>` placeholder |

`server-only` is stubbed via an alias in `vitest.config.ts` (the real module throws
outside a React Server Component, which breaks a plain Node runner).

**Add a test whenever you add a pure function.** Anything needing MongoDB uses the
temporary-route pattern below instead — mocking the database would test the mock.

### Anything that needs the database

The established pattern is a **temporary route** exercising real logic against it:

```ts
// src/app/api/zverify/route.ts  — DELETE WHEN DONE
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  if (new URL(req.url).searchParams.get("key") !== "VERIFY_2026") {
    return NextResponse.json({ error: "nope" }, { status: 403 });
  }
  const out: string[] = [];
  const ok = (l: string, pass: boolean, extra = "") =>
    out.push(`${pass ? "PASS" : "FAIL"} — ${l}${extra ? ` :: ${extra}` : ""}`);
  try {
    /* seed → assert → assert */
  } finally {
    /* ALWAYS wipe seeded data here */
  }
  return NextResponse.json({ results: out });
}
```

Scope every seed to a distinctive prefix (e.g. phones starting `999001…`) and wipe in
`finally`. **Wipe every collection you touched** — a past cleanup missed
`wa_chat_rollup` and left 2,000 phantom chats in the sidebar.

> **Lint debt, on purpose.** ~50 React Compiler warnings
> (`react-hooks/set-state-in-effect` and friends) remain in older client components that
> fetch inside `useEffect`. They are **warnings, not errors** — see the comment in
> `eslint.config.mjs` for why. Migrating a component to TanStack Query removes its
> warnings entirely. When the count hits zero, promote the rules back to `error` and add
> `--max-warnings=0` to the CI lint step. **Don't add new ones.**

---

## Known gaps

Tracked in `FEATURE-PLAN.md`. Highest leverage first: outbound webhooks + a public REST
API (unlocks Zapier/Make/n8n in one step), then a visual flow builder, multiple WhatsApp
numbers, and finishing the react-hook-form migration of `booking-manager.tsx` (1,763
lines) and `product-editor.tsx` (879 lines).
