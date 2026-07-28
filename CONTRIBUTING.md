# Contributing to WhatFree

Thanks for wanting to help. This project is meant to be genuinely usable by small
businesses who can't justify per-agent SaaS pricing, so the bar is: does this make it
work better for them?

## Before you start

For anything larger than a bug fix, **open an issue first**. It's a short conversation
that saves you building something that doesn't fit — and often someone has already
thought about the problem.

Small fixes (a typo, a clear bug, a missing null check) don't need one. Just send the PR.

## Getting set up

```bash
npm install
cp .env.example .env.local     # set MONGODB_URI — a free Atlas cluster is fine
npm run dev
```

The first sign-in creates the admin account. You don't need real WhatsApp credentials to
work on most things; you do need them to test actual message sending.

Before opening a PR, one command:

```bash
npm run verify       # typecheck → lint → unit tests → build
```

A pre-commit hook formats and lints your staged files and runs the unit tests
automatically, so most of this happens without you thinking about it. CI runs the same
pipeline on every PR.

| Command | Does |
|---|---|
| `npm test` | Unit tests in watch mode (~0.4s, no database needed) |
| `npm run test:run` | Unit tests once |
| `npm run test:coverage` | Coverage report |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run format` | Prettier over `src/` |
| `npm run analyze` | Bundle treemap — use it if you add a dependency |

### Testing

Unit tests live in `tests/` and cover **pure logic only** — validation schemas, slug and
variant maths, docs integrity, env parsing. They need no database and no credentials, so
anyone can run them on a fresh clone.

Anything that genuinely needs MongoDB is verified with the temporary-route pattern in
[PROJECT-MAP.md](PROJECT-MAP.md) — mocking the database would only test the mock.

**Add a test whenever you add a pure function**, and add a regression test whenever you
fix a bug. `tests/product-schema.test.ts` is a good model: it pins the exact mechanism of
a real bug (`NaN → null → 0`) so it cannot come back quietly.

### Lint warnings you'll see

Around 50 React Compiler warnings exist in older client components that fetch inside
`useEffect`. They're warnings rather than errors on purpose — see the comment in
`eslint.config.mjs`. **Don't add new ones.** Migrating a component to TanStack Query
removes them; `src/components/admin/audit-manager.tsx` is the reference shape.

## How the code is organised

```
src/app/          routes — pages and API handlers, thin
src/server/       the actual logic, one folder per domain
src/components/   UI, grouped the same way
src/lib/          shared helpers usable from client or server
```

Route handlers should stay thin: parse the request, check the role, call into
`src/server/…`, return. Business logic that lives in a route can't be reused or tested.

## Conventions worth knowing

- **This is Next.js 16.** `params` and `searchParams` are Promises. Check
  `node_modules/next/dist/docs/` rather than relying on memory — several APIs changed.
- **UI is Base UI (shadcn), not Radix.** Use the `render` prop, not `asChild`.
- **Never log or return a secret.** Stored credentials are encrypted at rest and the
  settings API returns only whether a value is set, never the value.
- **Sensitive actions get audited.** If you add something that deletes data, exports it,
  messages customers in bulk, or changes permissions, add a `logAudit` call.
- **Comments should explain *why*.** The code already says what it does. Explain the
  reason a decision was made, especially a non-obvious one.
- Match the style of the file you're editing rather than introducing a new one.

## Pull requests

- One change per PR. A bug fix and a refactor in the same branch is hard to review.
- Say what you changed and why. If it's visual, include a screenshot.
- Say how you tested it. "Sent a broadcast to two numbers and watched delivery" is more
  useful than "works".
- Update `/docs` content if you changed how something is configured — the docs live in
  `src/server/docs/docs-content.ts` and are the first place a stuck user looks.

## Licence

WhatFree is AGPL-3.0. By contributing you agree your work is released under the same
licence. This is deliberate: it keeps the project impossible to enclose.
