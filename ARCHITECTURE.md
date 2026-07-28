# Architecture

A self-hostable WhatsApp Cloud API inbox built on **Next.js (App Router)**. The
only required environment variable is `MONGODB_URI`; everything else is
configured at runtime from the in-app Admin dashboard and stored (secrets
encrypted) in MongoDB.

## Layout

```
src/
├── app/                      # Next.js routes — thin HTTP adapters only
│   ├── api/**/route.ts       #   parse request → call a src/server function → respond
│   └── (login, admin, media, page)
│
├── server/                   # server-only business logic (never imported by client code)
│   ├── db/mongo.ts           #   single pooled Mongo connection (getDb)
│   ├── config/               #   app-config.ts (encrypted runtime config), ai-config.ts
│   ├── auth/                 #   nextauth.ts, session.ts (requireRole/getSessionUser),
│   │                         #   credentials.ts, password.ts (scrypt), roles.ts, login-guard.ts
│   ├── users/users.ts        #   wa_users store + last-admin invariants
│   ├── whatsapp/             #   client.ts (creds), webhook.ts (inbound message pipeline)
│   ├── campaigns/            #   campaigns.ts (broadcast create/list/cancel + send worker)
│   ├── media/cloudinary.ts   #   image upload/delete
│   └── webauthn/webauthn.ts  #   passkey RP config (login currently disabled)
│
├── components/
│   ├── inbox/                # the inbox feature
│   │   ├── index.ts          #   public entry — re-exports <Inbox>
│   │   ├── inbox.tsx         #   orchestrator: state + handlers + effects + wiring (no markup)
│   │   ├── chat-sidebar.tsx  #   left panel: search, filter, chat list, account menu
│   │   ├── conversation-header.tsx  # contact header / AI toggle / chat menu / select toolbar
│   │   ├── message-list.tsx  #   day-grouped bubbles, load-earlier, typing indicator
│   │   ├── composer.tsx      #   reply bar, "/" templates, image attach, input, send
│   │   ├── message-bubble.tsx#   bubble + ticks + link preview + linkify (presentational)
│   │   ├── types.ts          #   shared UI shapes (Chat, Msg, Tpl, …)
│   │   └── dialogs/          #   one presentational component per dialog (confirm, misc,
│   │                         #   templates, broadcast, ai, settings, message-actions)
│   ├── admin/                # admin-settings.tsx, users-manager.tsx, admin-ui.ts (design tokens)
│   ├── media/media-library.tsx
│   └── ui/                   # shadcn (Base UI) primitives
│
└── lib/                      # client-safe generic utilities only
    ├── utils.ts              #   cn()
    ├── format.ts             #   pure formatters (initials, timeShort, dayLabel, URL_RE)
    ├── chat-cache.ts         #   localStorage stale-while-revalidate cache
    └── fingerprint.ts        #   WebAuthn browser helper
```

**Rule of thumb:** anything that touches Mongo, secrets, or the WhatsApp/Meta API
lives under `src/server`. Route handlers in `src/app/api` stay thin — they do
auth + request parsing and delegate. `src/lib` holds only code that is safe to
run in the browser.

## Data flow — an inbound message

1. Meta calls `POST /api/wa-webhook`. The route ACKs immediately and hands the
   payload to `server/whatsapp/webhook.ts`.
2. `handleInboundMessage` logs the message to the `wachats` collection, fans out
   web-push notifications, and applies the rule chain: block → account-linking
   codes → broadcast opt-out → greeting → away message → AI auto-reply.
3. The AI reply (if configured via `server/config/ai-config.ts`) is sent back
   through the WhatsApp API and logged as an outbound message.
4. Delivery-status callbacks upgrade each message's tick state (`applyStatusEvents`).
5. The browser `<Inbox>` polls `/api/chats` + `/api/chats/[phone]`, painting from
   the local cache first (`lib/chat-cache.ts`) for a zero-flicker first render.

## Auth & roles

NextAuth (Auth.js) with a Credentials provider (username/password, always on) and
an optional Google provider (toggled + configured from Admin settings). Roles are
`agent < editor < admin`; `requireRole()` gates every privileged route. Login is
protected by a per-account **and** per-IP brute-force guard (`server/auth/login-guard.ts`).
