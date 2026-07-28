<div align="center">

# WhatFree

### The open-source WhatsApp Business platform

Team inbox · CRM · Broadcasts · Catalogue · Booking · Analytics
**Self-hosted. No per-agent pricing. Your data stays in your database.**

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL%20v3-blue.svg)](LICENSE)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-black.svg)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6.svg)](https://www.typescriptlang.org)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

[Quick start](#quick-start) · [Features](#what-you-get) · [Docs](#documentation) · [Deploy](#deploy) · [FAQ](#faq)

</div>

---

## Why this exists

Every WhatsApp Business platform charges you **per agent, per month, forever** — to answer
your own customers, on your own phone number, through an API Meta already bills you for
directly.

WhatFree does the same job. You run it yourself on the official WhatsApp Cloud API, and
the only things you pay for are a database and hosting — both of which start free.

| | [WATI](https://www.wati.io) | [Respond.io](https://respond.io/pricing) | [WhatChimp](https://whatchimp.com/pricing/) | **WhatFree** |
|---|---|---|---|---|
| Entry price | $39/mo | $79/mo | $24/mo | **$0** |
| Typical plan | $79–$229/mo | $159/mo | $60/mo | **$0** |
| Extra agents | $12–$24 each | included in tier | tier-limited | **free** |
| Markup on Meta's fees | **~20%** | 0% | 0% | **0%** |
| Metered by contacts | — | **yes** (MACs) | subscriber caps | **no** |
| Your chats stored | their servers | their servers | their servers | **your database** |
| Missing feature | support ticket | support ticket | support ticket | **pull request** |

<sub>Vendors' published 2026 pricing — verify before relying on it. Sources at the bottom.</sub>

A five-agent team on WATI typically lands at **$200–$400/month** before message volume.
The same team on WhatFree pays for a database.

**Being fair about it:** these are good products. They run the servers, answer at 3am, and
Respond.io does true omnichannel (Instagram, Messenger, email) which WhatFree does not.
[How WhatFree compares](#documentation) covers where they genuinely win, and
[what isn't built yet](#documentation) lists every gap before you commit.

### Your data isn't in someone else's product

This is the part that doesn't show up on a pricing page. With a hosted platform, your
customer list, pricing conversations, complaints and order history live in a database
you don't control, under a contract you can't change.

WhatFree has no middle party. You connect straight to Meta with your own credentials and
everything is written to **your** database. This project's maintainers have no account,
no key and no access — **there is no telemetry, no phone-home and no licence server in
this codebase.** That isn't a promise about our intentions; there's simply no mechanism.
You can verify it in the source in about five minutes.

> **The only thing you must configure is a MongoDB connection string.** WhatsApp
> credentials, image hosting, AI keys and branding are all set up in the browser and
> stored encrypted in your own database.

---

## What you get

<table>
<tr><td width="50%" valign="top">

**💬 Shared team inbox**
Live conversations, search, media and links. Delivery ticks (sent / delivered / read /
failed). Reply & quote, forward, react, voice notes. Private internal notes your
customer never sees. See who else is viewing a chat before you both answer it.

**👥 Contacts & CRM**
Labels, custom fields, CSV import and export, full history beside every conversation.

**📢 Broadcasts**
Send approved templates to your whole list, one label, or a pasted set of numbers.
Schedule them, watch delivery live, and STOP replies opt people out automatically.

</td><td width="50%" valign="top">

**🤖 Automation & AI**
Keyword rules, welcome menus, tappable buttons, clean handoff to a human. Optional AI
with **your own** key: auto-reply from a knowledge base, a copilot that drafts replies
for you to approve, and one-tap translation.

**🛍️ Selling**
Product catalogue with sizes, colours and stock. A public storefront and shareable
product links with rich previews. Orders tracked from first message to paid.

**📅 Booking**
Services, opening hours, daily limits, automatic reminders — entirely inside the chat.
No AI required.

</td></tr>
<tr><td valign="top">

**📈 Growth**
Tracked links and QR codes, a website chat button, and click-to-WhatsApp ad attribution
that tells you which channel actually produced conversations.

</td><td valign="top">

**🔐 Security & insight**
Response times, reply rate, busiest hours, real cost from Meta's own pricing. Full audit
log of every deletion, export and broadcast. Passkey unlock, encrypted credentials,
webhook signature verification.

</td></tr>
</table>

**Only want the inbox?** Turn Commerce, Booking and Growth off in **Admin → Features**.
They vanish from the interface. Nothing is deleted — switch them back on any time.

---

## Quick start

**You'll need:** [Node 20+](https://nodejs.org), a
[MongoDB connection string](https://www.mongodb.com/atlas) (free tier is fine), and a
[Meta app with WhatsApp](https://developers.facebook.com) added.

```bash
git clone https://github.com/YOUR-USERNAME/whatfree.git
cd whatfree
npm install
cp .env.example .env.local     # add your MONGODB_URI
npm run dev
```

Open **http://localhost:3000**.

> ⚠️ **The first person to sign in becomes the admin.** Do this yourself, immediately,
> before the URL reaches anyone else.

Then open **Admin → WhatsApp / Meta**, paste your access token and phone number ID, and
press **Test connection**. Every screen has a **Help** button that opens the page
explaining it.

---

## Deploy

<div align="center">

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FYOUR-USERNAME%2Fwhatfree&env=MONGODB_URI&envDescription=Your%20MongoDB%20connection%20string%20—%20the%20only%20required%20variable&envLink=https%3A%2F%2Fgithub.com%2FYOUR-USERNAME%2Fwhatfree%2Fblob%2Fmain%2F.env.example&project-name=whatfree&repository-name=whatfree)

**One click. It asks for `MONGODB_URI` and nothing else.**

</div>

> Replace `YOUR-USERNAME` in that button's link with your GitHub username after forking,
> or it will deploy someone else's fork.

Any host that runs Node works equally well — Railway, Render, Fly, a VPS. Vercel's free
tier is enough to start.

### After it deploys

**1. Claim the admin account.** Open your URL and sign in. The first person to sign in
becomes the admin — do this immediately, before the link reaches anyone else.

**2. Set your public URL.** In Vercel → Settings → Environment Variables, add
`NEXT_PUBLIC_APP_URL` with your real domain, then redeploy. QR codes and tracked links
are built from it, and a printed QR code pointing at the wrong domain can't be fixed later.

**3. Connect the webhook** — the one step no app can do for you:

| | |
|---|---|
| Where | Meta dashboard → your app → **WhatsApp → Configuration** |
| Callback URL | `https://your-domain.com/api/wa-webhook` |
| Verify token | the same string you saved in **Admin → WhatsApp / Meta** |
| Then | press **Verify and save** |
| **Finally** | **subscribe to the `messages` field** ← miss this and nothing ever arrives |

**4. Send yourself a message.** It should land in the inbox within a second or two.

### Your URLs after deploying

Everything below is on your own domain. Only the last three are public.

| Path | What it is | Public? |
|---|---|---|
| `/` | The team inbox | 🔒 sign-in |
| `/admin` | All configuration | 🔒 admin/editor |
| `/admin/audit` | Who deleted, exported or broadcast what | 🔒 admin only |
| `/api/wa-webhook` | **Paste this into Meta** | 🔑 signature-verified |
| `/widget.js` | Chat button script for your website | 🌍 public |
| `/shop` and `/p/<slug>` | Storefront and product pages | 🌍 public |
| `/docs`, `/terms`, `/privacy` | Docs and legal pages | 🌍 public |

### Environment variables

| Variable | When | What it's for |
|---|---|---|
| `MONGODB_URI` | **always** | Your database. The only required variable. |
| `DB_NAME` | optional | Database name (default `whatfree`) |
| `NEXT_PUBLIC_APP_URL` | production | Your real https URL — QR codes, tracked links and OpenGraph previews all use it |
| `RP_ID` / `WEBAUTHN_ORIGIN` | for passkeys | Bare domain, and full https URL |
| `CONFIG_ENC_KEY` | recommended | Encrypts stored credentials. Defaults to a key derived from `MONGODB_URI` — set it explicitly so you can change your database URI later without re-entering every secret |
| `AUDIT_RETENTION_DAYS` | optional | How long the audit log keeps entries (default 90) |

Everything else is configured in the browser. See [`.env.example`](.env.example) for the
full annotated list.

---

## Documentation

Docs ship with the app and don't require a login — so you can read the fix even if
you're locked out of your own install.

| Page | Answers |
|---|---|
| `/docs/getting-started` | What order to do things in |
| `/docs/whatsapp` | Tokens, webhooks, and why messages stop after a day |
| `/docs/your-data` | **Who can read your conversations — and who structurally cannot** |
| `/docs/compared` | **Honest comparison with WATI, WhatChimp and Respond.io, including where they win** |
| `/docs/not-built-yet` | **Every gap, stated plainly, before you commit** |
| `/docs/what-it-costs` | Real running costs, including the bill you pay Meta either way |
| `/docs/booking` | What each booking tab is for |
| `/docs/audit-log` | What gets recorded, and what deliberately doesn't |
| `/docs/security` | What to do before going live |

Working on the code? **[PROJECT-MAP.md](PROJECT-MAP.md)** is a navigation guide for the
whole codebase — a "change X → edit this file" table, the MongoDB schema, the conventions
that will bite you, and the performance budgets not to regress. Written so an AI coding
assistant can orient itself in one read instead of grepping 283 files.

---

## FAQ

<details>
<summary><b>Is this against WhatsApp's rules?</b></summary>
<br>
No. It uses the official WhatsApp Cloud API exactly as documented. You bring your own
Meta app and your own approved number. Follow Meta's Business Messaging Policy — in
particular, only message people who agreed to hear from you.
</details>

<details>
<summary><b>Do I need to know how to code?</b></summary>
<br>
To deploy it, you need to be comfortable following setup steps and pasting API keys.
You don't need to write any code, and everything after deployment is configured in the
browser.
</details>

<details>
<summary><b>What does it actually cost to run?</b></summary>
<br>
The software is free. You pay for a database (free tier is enough to start), image
hosting (Cloudinary's free tier), and whatever Meta charges for conversations — which
you'd pay with any provider. The analytics page shows your real Meta cost, taken from
Meta's own pricing on each message rather than an estimate.
</details>

<details>
<summary><b>Can I use more than one WhatsApp number?</b></summary>
<br>
Not yet — one number per deployment. Run a second instance with its own database if you
need a second number.
</details>

<details>
<summary><b>Will my data leave my server?</b></summary>
<br>
Messages travel through WhatsApp, as they must. Images go to your Cloudinary account.
If you enable AI, the message being processed goes to the AI provider you chose. Nothing
goes to this project's authors — we have no access to your deployment at all.
</details>

<details>
<summary><b>Can I sell this as my own service?</b></summary>
<br>
You can charge for hosting and support. Because it's AGPL, if you run a modified version
as a service you must publish your changes. You can't take it closed-source.
</details>

---

## Built with

[Next.js 16](https://nextjs.org) · [React 19](https://react.dev) · TypeScript ·
[Tailwind v4](https://tailwindcss.com) · [Base UI](https://base-ui.com) (shadcn) ·
[MongoDB](https://www.mongodb.com) · [Zod](https://zod.dev) ·
[TanStack Query](https://tanstack.com/query) · [React Hook Form](https://react-hook-form.com) ·
[Vitest](https://vitest.dev) · [Pino](https://getpino.io) · [Prettier](https://prettier.io)

Every request body is validated with Zod, not cast. Unit tests run in under half a second
with no database. A pre-commit hook and CI run typecheck, lint, tests and a production
build on every change. `/api/health` is there for your uptime monitor.

**No observability SaaS.** Logs are structured JSON on stdout with credentials redacted —
your host already captures that. Nothing is sent anywhere, because the promise above only
means something if it holds in the tooling too.

Codebase guide: **[PROJECT-MAP.md](PROJECT-MAP.md)** · Architecture: [ARCHITECTURE.md](ARCHITECTURE.md) · Feature status: [FEATURE-PLAN.md](FEATURE-PLAN.md)

<sub>**Pricing sources:** [WATI pricing analysis](https://chatarmin.com/en/blog/wati-pricing) ·
[Wati real costs](https://www.flowcart.ai/blog/wati-pricing) ·
[Respond.io pricing](https://respond.io/pricing) ·
[Respond.io MAC analysis](https://chatarmin.com/en/blog/respond-io-pricing) ·
[WhatChimp pricing](https://whatchimp.com/pricing/) ·
[WhatChimp review](https://dmly.io/whatchimp-review-key-features-pricing-and-why-dmly-is-better/).
Figures are the vendors' published 2026 plans and change often.</sub>

## Contributing

Issues and pull requests welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).
Found a security problem? Report it privately: [SECURITY.md](SECURITY.md).

## Licence

[GNU AGPL-3.0](LICENSE). Use it, change it, self-host it, including commercially.
The one condition: **run a modified version as a network service and you must publish
your source.** That keeps improvements in the commons and stops anyone re-selling this
as closed SaaS.

Deploying publicly? Keep the footer's "Source code" link working — AGPL §13 requires
your users can obtain the source. Point `NEXT_PUBLIC_SOURCE_URL` at your fork.

---

<div align="center">
<sub>

WhatFree is not affiliated with, endorsed by, or connected to Meta Platforms, Inc.
"WhatsApp" is a trademark of Meta Platforms, Inc.
This is an independent client for the publicly documented WhatsApp Cloud API.

</sub>
</div>
