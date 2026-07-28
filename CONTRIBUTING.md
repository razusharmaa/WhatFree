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

Before opening a PR:

```bash
npx tsc --noEmit     # must be clean
npx next build       # must succeed
```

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
