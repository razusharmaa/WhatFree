# 📋 Feature Plan — WATI / WhatChimp Parity Roadmap

> **Goal:** grow this WhatsApp Cloud API inbox into a full customer-engagement platform with the
> same feature set that WATI and WhatChimp sell — implemented one feature at a time on our own
> stack (Next.js + MongoDB + Meta Cloud API + Cloudinary), with **no per-seat SaaS fees** and
> **0% markup on Meta conversation pricing** (we already talk to Meta directly, like WhatChimp
> advertises).
>
> **Legend** — Status: ✅ built · 🟡 partial (we have a basic version) · ⬜ to build
> Priority: **P1** (do first, high value/low effort) · **P2** (core parity) · **P3** (advanced / later)
> Effort: **S** (≤1 day) · **M** (2–4 days) · **L** (1–2 weeks+)

---

## Service A — Team Inbox & Live Chat
*What WATI calls "Team Inbox" and WhatChimp calls "Shared Inbox / Multi-Human Live Chat".*

| # | Feature | Status | Priority | Effort |
|---|---------|--------|----------|--------|
| 1 | Shared team inbox (multi-agent, one number) | ✅ | — | — |
| 2 | Chat assignment (assign a conversation to an agent) | ✅ | — | — |
| 3 | Conversation status (Open / Pending / Resolved) | ✅ | — | — |
| 4 | Private notes on a conversation (internal only) | ✅ | — | — |
| 5 | Auto-routing rules (round-robin / by keyword) | ✅ | — | — |
| 6 | Agent collision detection ("Raju is typing…") | ✅ | — | — |
| 7 | Away & greeting messages, business hours | ✅ | — | — |
| 8 | Snooze / follow-up reminders on a chat | ✅ | — | — |

**1. Shared team inbox — ✅ built.** Multiple users (admin/editor/agent roles) already work the
same WhatsApp number from `/` with live updates, read state, mute, custom names, search, media.

**2. Chat assignment.** Every conversation gets an `assignedTo` (username or unassigned). Inbox
gains a filter: *Mine / Unassigned / All*. Why it matters: with 3+ agents, two people answering
the same customer looks unprofessional — assignment gives ownership. *Build:* `assignedTo` field
on a `wa_conversations` meta collection (we already have `wa_settings` per phone — extend it),
an assign dropdown in the chat header, and a sidebar filter. This is the single most requested
"team" feature in WATI.

**3. Conversation status.** Open → Pending (waiting on customer) → Resolved. Resolved chats
leave the default view, so the sidebar becomes a to-do list instead of an endless scroll.
*Build:* `status` field alongside `assignedTo`; automatic re-open when the customer writes again
(webhook sets `status: "open"`). Filter tabs: Open / Pending / Resolved.

**4. Private notes.** Agents leave internal comments on a chat ("VIP — always offer discount")
that customers never see. *Build:* store as messages with `type: "note"` rendered with a yellow
background and excluded from any send path — trivially small since the message pipeline exists.

**5. Auto-routing rules.** When a new conversation starts, assign it automatically: round-robin
across online agents, or by keyword ("price" → sales team), or by label. *Build:* a rules array
in config, applied in the webhook when a chat has no `assignedTo`.

**6. Collision detection.** Show "X is viewing/typing" to other agents. *Build:* lightweight
presence pings on the chats API; overkill until the team grows.

**8. Snooze / reminders.** "Remind me about this chat tomorrow 10:00" — chat resurfaces at the
top with a badge. *Build:* `snoozeUntil` field + a cron check (we have Vercel Cron patterns
already in campaigns).

---

## Service B — Contacts & CRM
*WATI: "Advanced contact management, attributes, tags." WhatChimp: "Contact Management, Custom Fields, Segments".*

| # | Feature | Status | Priority | Effort |
|---|---------|--------|----------|--------|
| 9 | Contact profile (name, phone, avatar, notes) | ✅ | — | — |
| 10 | Custom attributes (city, budget, plan, any field) | ✅ | — | — |
| 11 | Tags / labels on contacts (+ bulk tagging) | ✅ | — | — |
| 12 | Contact list page with search, filter, sort | ✅ | — | — |
| 13 | CSV import / export of contacts | ✅ | — | — |
| 14 | Segments (saved filters: "VIP in Kathmandu") | ⬜ | P2 | M |
| 15 | Opt-in / opt-out management (STOP/START) | ✅ | — | — |
| 16 | Contact activity timeline (campaigns received, orders) | ⬜ | P3 | M |

**9. Contact profile — 🟡.** We store per-chat custom names and profile names, but there is no
dedicated contact page. *Build:* a right-side drawer in the chat (click the header) showing
phone, names, attributes, tags, notes — one place for everything about the person.

**10. Custom attributes.** The heart of WATI's CRM: arbitrary key→value per contact
(`city: "Pokhara"`, `plan: "gold"`). They power personalization (`{{city}}` in templates) and
segmentation. *Build:* `attributes: {}` object in `wa_settings` (or a new `wa_contacts`
collection), editable in the contact drawer, usable as `{{attr}}` variables in campaigns.

**11. Tags — 🟡.** A `labels` API exists; finish the UI: colored chips on chats + sidebar filter
by tag + bulk-tag from the contact list.

**12. Contact list page.** `/contacts` — a table of every contact (not just active chats):
search by name/number, filter by tag/attribute, sort by last activity. This is the CRM home.
*Build:* new page + a paginated `/api/contacts` (we now know the cursor-pagination pattern).

**13. CSV import/export.** Import: upload CSV → map columns (phone, name, attributes) → create
contacts (validates numbers, dedupes). Export: current filter → CSV download. Required for
migrating from any other tool and for broadcast lists. *Build:* client-side CSV parse
(PapaParse) + bulk upsert endpoint with a preview step.

**14. Segments.** Save a filter as a named audience ("Kathmandu VIPs" = tag `vip` +
`city=Kathmandu`). Campaigns can then target a segment instead of pasting numbers. *Build:*
`wa_segments` collection storing filter JSON; campaigns resolve the segment at send time.

**15. Opt-out — ✅.** The webhook already handles STOP/START keywords with confirmations, and
campaigns skip unsubscribed numbers.

---

## Service C — Broadcast & Campaigns
*WATI: "Broadcast with best delivery rates." WhatChimp: "Bulk Broadcast, Drip Messaging".*

| # | Feature | Status | Priority | Effort |
|---|---------|--------|----------|--------|
| 17 | One-off broadcast to a list (template message) | ✅ | — | — |
| 18 | Personalization variables (name / custom / attribute) | ✅ | — | — |
| 19 | Scheduled broadcasts (send later) | ✅ | — | — |
| 20 | Broadcast to a label audience | ✅ | — | — |
| 21 | Drip sequences (Day 0, Day 2, Day 7 …) | ⬜ | P2 | L |
| 22 | Retry failed sends + delivery report per campaign | ✅ | — | — |
| 23 | Auto-pause on repeated Meta failures (quality) | ✅ | — | — |
| 24 | A/B test campaigns (two templates, compare) | ⬜ | P3 | M |

**17. Broadcast — ✅.** Campaigns exist: pick a template, paste numbers (max 1000), per-message
status tracking (sent/delivered/read/failed), opt-out skipping.

**18. Personalization — 🟡.** `{{name}}` and one custom variable work; extend to any contact
attribute (`{{city}}`) once #10 lands. Personalized broadcasts convert far better than generic
blasts — this is why WATI leads with it.

**19. Scheduled broadcasts.** Pick date/time → campaign sends itself. Essential for marketing
("send Saturday 10am"). *Build:* `scheduledAt` on campaign + a Vercel Cron route that fires due
campaigns (the send loop already exists).

**20. Broadcast to segment.** Instead of pasting numbers, choose "All", a tag, or a segment.
(*S\* after #14 exists.*)

**21. Drip sequences.** WhatChimp's "Drip Messaging": enroll a contact in a series — welcome now,
tips at day 2, offer at day 7. Auto-stop if they purchase or opt out. *Build:* `wa_sequences`
(steps: template + delay) + `wa_enrollments` (contact, step, nextAt) + cron tick. The most
powerful marketing feature after plain broadcast; do it after segments.

**22. Delivery report — 🟡.** We track per-message status; add a per-campaign summary screen
(delivered %, read %, failed list, reply count) + a "retry failed" button.

**23. Throttling — 🟡.** We batch sends; make the rate configurable and pause the campaign
automatically if Meta returns quality errors (protects the number from being flagged).

---

## Service D — Automation & No-Code Chatbot
*WATI: "No-code chatbot builder." WhatChimp: "WhatsApp Chatbot, Automatic Agent Routing".*

| # | Feature | Status | Priority | Effort |
|---|---------|--------|----------|--------|
| 25 | Keyword auto-replies ("price" → send price list) | ✅ | — | — |
| 26 | Welcome flow with quick-reply buttons | ✅ | — | — |
| 27 | Interactive quick-reply buttons (lists: receive-only) | ✅ | — | — |
| 28 | Visual flow builder (drag-and-drop bot) | ⬜ | P2 | L |
| 29 | Data-collection steps (ask name → email → save) | ✅ | — | — |
| 30 | Human handoff ("talk to agent" → assign + notify) | ✅ | — | — |
| 31 | Working-hours aware automation | ✅ | — | — |

**25. Keyword auto-replies.** The simplest, highest-ROI bot: admin defines
keyword/phrase → reply (text/image/template). Handles "price", "location", "menu", "hours"
instantly, 24/7. *Build:* `wa_keywords` collection + a matcher in the webhook before the AI
fallback. Match modes: exact / contains / starts-with.

**26. Welcome flow — 🟡.** Greeting message exists; extend it to send an interactive menu
(buttons) rather than plain text once #27 lands.

**27. Interactive buttons & lists.** The Cloud API natively supports reply **buttons** (up to 3)
and **list menus** (up to 10 rows) — no extra cost, hugely better UX than "reply 1 for sales".
*Build:* extend the send pipeline + composer (button editor), render button taps in the chat as
the tapped value, and let keyword replies/welcome flows answer with button messages. This
unlocks every "menu bot" pattern WATI sells.

**28. Visual flow builder.** The drag-and-drop canvas (trigger → message → buttons → branch →
action). This is WATI/WhatChimp's flagship feature and the biggest single build. *Build:* store
flows as a JSON graph (`wa_flows`); execution engine in the webhook keeps per-contact position
(`wa_flow_state`); UI with React Flow. Do it **after** #25/#27 prove the execution engine —
keyword replies + buttons already cover 70% of real bot use-cases.

**29 — ✅ (built as Service H #49).** Chat forms ask questions one by one and save the answers
into contact attributes (#10) — WhatChimp's "Interactive User Input Collection". Built in
Admin → Chat forms; see Service H for the details.

**30. Human handoff.** A button/keyword ("agent") that stops automation for that chat, sets
status Open, assigns round-robin, and push-notifies agents (push already exists).

---

## Service E — AI Features
*WATI: "KnowBot / AI Agents." WhatChimp: "AI Chatbot trained on your business".*

| # | Feature | Status | Priority | Effort |
|---|---------|--------|----------|--------|
| 32 | AI auto-reply — off / n8n / webhook / **Direct (own key)** | ✅ | — | — |
| 33 | Knowledge-base AI (answer from your docs/FAQs) | ✅ | — | — |
| 34 | AI reply suggestions for agents (copilot) | ✅ | — | — |
| 35 | Per-chat AI on/off + AI-to-human handoff | ✅ | — | — |
| 36 | AI translation / tone rewrite in composer | ✅ | — | — |

**32. AI auto-reply — ✅.** Configurable AI webhook with fallback text, per-chat toggle.

**33. Knowledge-base AI.** Upload FAQs/docs → AI answers only from them (WATI's "KnowBot",
WhatChimp's "train on website/PDFs"). *Build:* store chunks in Mongo (Atlas Vector Search or
plain keyword retrieval first), prepend retrieved context to the AI call. Do when AI usage is
real; the custom-endpoint design already lets you point at any brain.

**34. Copilot suggestions.** Agent opens a chat → AI drafts a suggested reply from the
conversation; agent edits and sends. Speeds up human support without letting AI talk directly.
*Build:* a "✨ Suggest" button in the composer calling the existing AI config with the last N
messages.

---

## Service F — Templates & Message Tools
*Both platforms: template management, quick replies.*

| # | Feature | Status | Priority | Effort |
|---|---------|--------|----------|--------|
| 37 | Quick-reply templates with images (`/shortcut`) | ✅ | — | — |
| 38 | Meta template manager (create/submit/track approval) | ✅ | — | — |
| 39 | Template variables preview + fill helper | ✅ | — | — |
| 40 | Scheduled single messages ("send tomorrow 9am") | ✅ | — | — |
| 41 | Message export (chat → PDF/CSV) | 🟡 | P3 | S |

**38. Meta template manager — ✅.** Admin → Message templates: create & submit templates (name,
category, language, body with `{{n}}` variables + required example values, optional text
header/footer, up to 3 quick-reply buttons) via the Graph API, with live status badges
(Approved/Pending/Rejected + Meta's rejection reason) and delete. Scope note: only TEXT
headers are supported — an IMAGE header needs Meta's separate resumable media-upload flow
(multi-step: create an upload session, stream bytes, get a handle), a meaningfully bigger
integration left for later; the app's own quick-reply templates already send images directly
without Meta review.

**39. Template preview — ✅.** `src/lib/template-preview.ts` fills `{{n}}` placeholders with
real/example values; used in both the new template-creation form and the Broadcast dialog
(shows what recipients will actually read, not raw `{{1}}` markers).

**40. Scheduled messages — ✅.** A clock button in the composer opens a per-chat scheduler:
pick a day/time, and the message sends itself later — with a badge showing how many are
queued and a cancel option. Reuses the same due-tick pattern as scheduled campaigns (#19),
piggybacked on the same hot request path, but simpler (no batching — one message per
due-check, atomically claimed so nothing double-sends).

---

## Service G — WhatsApp Commerce

> **Optional module.** Commerce can be switched off in **Admin → Features** (it defaults
> to ON). Off is a real kill switch, not a hidden menu: `/products`, `/orders`, `/shop` and
> every `/p/<slug>` link return 404, the commerce APIs return 404, Products/Orders vanish from
> the sidebar and the ＋ Product button disappears from the composer, and the webhook stops
> turning order buttons / catalog carts into orders (those messages fall through to normal chat
> handling). No data is deleted — switching it back on restores everything as it was. The switch
> is read through the shared config cache, so it takes effect within ~20 seconds.
*WhatChimp: "Catalog, Payments, Cart, Order confirmation." WATI: catalog + Shopify/WooCommerce.*

| # | Feature | Status | Priority | Effort |
|---|---------|--------|----------|--------|
| 42 | Product catalog (in-app, `/products`) | ✅ | — | — |
| 42a | Product **options & variants** (Size / Colour → per-variant price, SKU, stock) | ✅ | — | — |
| 42b | **Public product links** `/p/<slug>` + storefront `/shop` (OG previews) | ✅ | — | — |
| 42c | Categories, image gallery, compare-at (discount) pricing | ✅ | — | — |
| 42d | **Full-page product editor** (Shopify-style) + cost/margin, brand, tags, barcode, weight, SEO | ✅ | — | — |
| 43 | Send product cards in chat + **in-chat variant picker** (list message) | ✅ | — | — |
| 44 | Order intake (tap / variant / **product link** / Meta cart / manual) → `/orders` | ✅ | — | — |
| 45 | Order status pipeline with automatic customer updates | ✅ | — | — |
| 46 | Payments: paid toggle + payment-instructions note | ✅ | — | — |
| 46a | **Inventory tracking** — atomic reservation, auto sold-out, restock on cancel | ✅ | — | — |
| 47 | Abandoned-cart recovery (Shopify/WooCommerce hook) | ⬜ | P3 | L |

**42–44 — ✅.** The catalog lives in OUR database (`/products`: responsive grid, Cloudinary
images, stock + active toggles) — deliberately NOT Meta Commerce Manager, which needs manual
catalog/feed setup most teams never finish. Products are sent from the composer's ＋ menu as
interactive cards (image header + price/description + **🛒 Order now** / **More info** buttons
whose ids carry the product id). A tap creates a real order in `wa_orders` — with a double-tap
dedupe guard, out-of-stock refusal, sequential order numbers (atomic counter), and an internal
chat note so the conversation tells the story. Native Meta-catalog `order` (cart) webhook
messages are ALSO ingested, so connecting Commerce Manager later just works.

**42a — Options & variants ✅.** A product is either *simple* or has up to 3 options (Size,
Colour, Material) with up to 20 values each. Options generate the variant grid (cartesian
product, capped at 60), and every variant carries its own price, SKU and stock. The variant
list is **always rebuilt server-side** from the options, so a client can never inject a
combination that doesn't exist; per-variant edits merge over the stored values by id, using
the same `src/lib/variants.ts` helper the admin form previews with — one source of truth for
ids on both sides. In chat, tapping **🛒 Choose & order** on a product with options replies
with a WhatsApp **list message** of the sellable variants (≤10 rows, WhatsApp's cap), and
picking a row places the order for exactly that size/colour. The variant travels all the way
into the order line (`variantId` / `variantLabel` / `sku`) and shows on `/orders`.

**42b — Public product links ✅.** Every product gets a slug and its own public page at
`/p/<slug>` (legacy `/p/<id>` still resolves — no migration needed). This is the *direct
product URL*: no login, mobile-first, image gallery, option pickers that re-price live, and a
big **Order on WhatsApp** button. `generateMetadata` emits OpenGraph/Twitter tags, so pasting
the link into WhatsApp/Instagram renders a rich preview with the photo, name and price. The
wa.me deep link is prefilled with a reference token `[#productId.variantId]`; the webhook
recognises it and answers with a **one-tap confirmation card** rather than silently creating
an order — the customer stays in control and price/stock are re-checked live. `/shop` is the
browsable, server-rendered index of the same products (category chips included). Deactivating
a product 404s its link instantly. Copy any product's link from the catalog's **Link** button.

**42d — Product editor ✅.** The cramped "add product" dialog was replaced by a real
**full-page editor** (`/products/new`, `/products/<id>`) laid out like Shopify/Daraz: content
column (details · media · pricing · inventory · options & variants · shipping) beside a meta
column (status · organisation · link & SEO), with a sticky save bar on mobile and an
unsaved-changes guard. Inputs are properly formatted — money fields carry the currency inside
the field and right-align, cost price drives a live **profit + margin** readout, compare-at
shows the **% off**, tags and option values are chip inputs, and the URL handle previews the
real public link with copy/open buttons. New fields: cost per item, brand/vendor, tags,
barcode, weight + unit, low-stock threshold, backorder ("continue selling when out of stock"),
SEO title/description, and an editable slug.

The **description is rich text** in WhatsApp's own markup (`src/lib/whatsapp-format.ts`) — a
toolbar (bold · italic · strikethrough · monospace · bullet & numbered lists, with Ctrl+B/I)
plus a Preview tab. Storing WhatsApp markers rather than HTML is deliberate: the same string is
sent into chats, where WhatsApp renders `*bold*`/`_italic_` natively, and `waToHtml` turns it
into real HTML (escaped first) for the public page. Link/meta previews use `waToPlain` so
markers never leak into search results.

**Media** takes up to 8 photos with **drag-and-drop upload**, **paste from clipboard** (Ctrl+V
anywhere — only fires when the clipboard holds an image, so pasting text is unaffected),
**drag-to-reorder**, arrow buttons as a touch/keyboard fallback, and an explicit **★ Featured**
control to pick which photo leads (it's the image used on cards, the link preview and the shop
grid). The catalog list keeps browse duties and gained status filters
(Active/Draft/Sold out) plus search across name, SKU, brand, tag and category.

**Image storage.** Catalog photos upload to their own Cloudinary folder (`whatsapp-products`),
so they never appear in the media library's chat/template groupings. Uploads are also
**content-addressed**: the asset is named after a SHA-1 of its own bytes with `overwrite:false`,
so re-uploading the same photo — across products, or after re-sending a card into many chats —
resolves to the SAME asset instead of storing another copy.

**46a — Inventory ✅.** Stock is opt-in per product/variant (blank = unlimited). Orders
**reserve** stock through a guarded atomic `$inc`, so two customers can never buy the same last
unit; anything hitting zero auto-flips to out-of-stock, and canceling an order puts the units
back. A partial reservation that can't be completed rolls back the lines it already took.

**45 — ✅.** `/orders` dashboard: status chips with live counts, search by #/phone, pagination,
and a detail sheet with items, an immutable timeline, internal note, and one-tap advance
(pending → confirmed → shipped → delivered, cancel anytime before delivery). Every status
change automatically messages the customer on WhatsApp — "mark as shipped" IS the notification.

**46 — ✅ (link-free v1).** Per-order **paid** toggle + a "Payment instructions" note (Business
tools) appended to confirmations while unpaid — eSewa/Khalti/bank details or any link. Real
gateway integration (Stripe/Razorpay webhooks marking orders paid automatically) is the
deferred upgrade; it slots into the same `paid` field when needed.

---

## Service H — WhatsApp Forms (Flows) & Booking
*WhatChimp: "Native WhatsApp Forms, Appointment Booking". WATI: WhatsApp Flows.*

> **Optional module.** Forms & booking can be switched off in **Admin → Features** (defaults
> to ON). Off stops the triggers firing and 404s the admin screens; nothing is deleted.

| # | Feature | Status | Priority | Effort |
|---|---------|--------|----------|--------|
| 48 | WhatsApp Flows (native in-chat forms) | ⬜ | P3 | L |
| 49 | Chat forms — Q&A collection (delivers #29) | ✅ | — | — |
| 50 | Appointment booking (slots → book → reminder) | ✅ | — | — |

**49 — ✅ (also closes #29).** Admin → **Chat forms** builds a keyword-triggered question set;
the bot then asks **one question at a time** right in the chat. Field types are text / email /
phone / number / **choice**, and a choice renders as real WhatsApp UI — tappable reply buttons
for ≤3 options, a picker list for more — so answers arrive as structured ids we can trust
rather than free text. Answers are validated per type (a bad email re-asks that question
instead of advancing), `cancel`/`stop` exits at any point, and an abandoned session expires
after an hour so nobody gets trapped mid-form. On completion each answer can be written
straight onto the contact as a **CRM attribute** (`saveAs`), the submission is stored, and the
chat is reopened + marked unread so a human follows up. State lives in `wa_form_sessions`
(one live session per contact, enforced by a unique index).

Sequencing note: forms run **after** commerce intake but **before** keyword automation and the
AI, so an in-progress question always captures the reply instead of a keyword rule hijacking it.

**50 — ✅.** Admin → **Booking**: services (name, duration, price), weekly opening hours, slot
granularity, minimum notice, how far ahead to allow, and the reminder lead time. The customer
sends the trigger word → taps a service → taps one of the **next free times** → it's booked.
Slots are generated from opening hours minus anything already booked, the notice period and the
horizon; booking re-checks availability at the moment of writing, so two customers racing for
the last slot can't both win. **Reminders** go out automatically before the appointment,
claimed atomically so duplicate sends are impossible, piggybacked on the same 30s due-tick the
scheduled messages use. Cancelling frees the slot again.

All times are computed in the **business timezone** (Settings → General) via a dependency-free
`Intl`-based helper — verified against a +05:45 zone (Kathmandu) and across a DST boundary
(New York in January vs July), which is exactly where naive date maths breaks.

**48 — still deferred, deliberately.** Meta's native Flows need a Flow JSON build, an RSA
keypair, and a public **encrypted** endpoint that Meta health-checks before the Flow can
publish — a large amount of infrastructure whose whole payoff is a nicer input widget. #49
already collects the same data on the webhook we already run, works on every WhatsApp client,
and needs zero extra Meta setup. Worth revisiting only if a use-case genuinely needs
multi-screen forms with in-app date pickers.

---

## Service I — Growth: Ads, Links & Website
*Both: "Click-to-WhatsApp Ads". WhatChimp: QR/links; WATI: website chat widget.*

> **Optional module.** Growth can be switched off in **Admin → Features** (defaults to ON).
> Off stops the short links redirecting, serves an empty widget script, and hides the screens.

| # | Feature | Status | Priority | Effort |
|---|---------|--------|----------|--------|
| 51 | Tracked wa.me links & QR generator (click counting) | ✅ | — | — |
| 52 | Website chat widget ("Chat with us on WhatsApp") | ✅ | — | — |
| 53 | Click-to-WhatsApp ads tracking (referral in webhook) | ✅ | — | — |
| 54 | Source attribution on contacts (ad / QR / widget / organic) | ✅ | — | — |

**51 — ✅ Tracked links & QR.** Admin → **Links & QR**. Every link is a **short link we own**
(`/l/<code>`), not a bare wa.me URL — WhatsApp hands the business no referrer, so a raw wa.me
link is completely unmeasurable. The hop counts the click (fire-and-forget, never delaying the
customer), then 302s to wa.me with the prefilled message. Codes avoid look-alike characters
(`0/O/1/l/I`) because they get read off printed posters. QR codes render server-side as **SVG**
(crisp at poster size) or **PNG** and encode the short link, so the prefilled message stays
editable after the poster is printed. Each link shows **clicks vs chats** — the second number
is the one that matters.

**52 — ✅ Website widget.** Admin → **Website widget**: colour, position, greeting bubble and
delay, prefilled message with `{page}` (replaced by the page title so you know what they were
reading), plus a live preview and a one-line embed:
`<script src="…/widget.js" defer></script>`. The script is **served, not bundled**, so
restyling here updates every embedding site with no redeploy on their end. It's dependency-free
ES5-ish DOM code, guarded against double-load, CORS-open, and its config values are escaped
against `</script>` breakout. Widget chats can be pointed at a tracked link so they appear in
attribution rather than looking organic.

**53 — ✅ Click-to-WhatsApp ads.** The webhook now reads Meta's `referral` object on the first
message (ad id, headline, source URL, `ctwa_clid`) and records it as the contact's source.

**54 — ✅ Source attribution.** Every contact carries where they came from — **ad / tracked link
/ widget / organic** — shown as a ranked breakdown with share-of-total on the Links page.
Attribution is **first-touch**: written once and never overwritten, so a lead from an ad stays
credited to the ad even after they later scan a table QR. That's what keeps the numbers
comparable month to month. A conversation is counted once per contact, not per message.

*Implementation note:* the `[#code]` token appended to a link's prefilled text is the only
mechanism that can tie a resulting **conversation** (not just a click) back to its poster or
bio — WhatsApp gives the receiving business nothing else to join on.

---

## Service J — Analytics & Reporting
*WATI: dashboards for conversations, agents, campaigns. WhatChimp: "Powerful Analytics".*

| # | Feature | Status | Priority | Effort |
|---|---------|--------|----------|--------|
| 55 | Overview dashboard (chats, messages, response times) | ✅ | — | — |
| 56 | Campaign analytics (delivered/read per campaign) | ✅ | — | — |
| 57 | Agent performance (chats handled, first-response time) | ✅ | — | — |
| 58 | Conversation-cost tracking (Meta pricing categories) | ✅ | — | — |
| 59 | Scheduled push report (weekly summary) | ✅ | — | — |

**55 — ✅ Dashboard.** Admin → **Analytics**. Stat tiles for the headline numbers
(conversations, received, sent split human vs automated, **median first reply** + reply rate),
a **messages-over-time** line chart, and a **busiest-hours** bar chart — the staffing signal,
counting only inbound. Range switch: 7 / 14 / 30 / 90 days. Private notes are excluded
everywhere, and all bucketing uses the **business timezone**, not UTC.

Response times are computed by *walking* the message stream (inbound → next human reply)
rather than in an aggregation pipeline: "first reply to a waiting customer" is a sequence
question Mongo expresses only awkwardly. Absurd gaps (>7 days, i.e. imports/backfills) are
discarded so one bad row can't skew the median, and the scan is capped with the UI saying so
when a range exceeds it.

**56 — ✅ Broadcast delivery.** Recent campaigns with delivered / read rates and failure counts.

**57 — ✅ Agent performance.** Per person: replies sent, distinct chats, **median first reply**,
and conversations resolved. Bot replies never count toward a human's response time.

**58 — ✅ Conversation costs.** The webhook now captures Meta's `pricing` + `conversation`
objects off status events — the only place the billing category is ever disclosed, previously
discarded. Stored **one doc per conversation id**, so a chatty thread counts once rather than
once per message. Monthly counts per category (marketing / utility / authentication / service)
with an estimated spend. Rates are **not hardcoded** — Meta's per-conversation price varies by
country and changes; the shop enters its own and we do the counting.

**59 — ✅ Weekly summary.** An opt-in weekly **push** digest (conversations, volume, median
first reply, new contacts) to every device that enabled notifications — no SMTP provider to
configure. The slot is claimed atomically before sending, so two server instances can't both
deliver it.

*Charts note:* built as hand-rolled SVG (no chart dependency). The two-series palette was
run through a contrast/colour-blindness validator against this app's actual light and dark
surfaces — all six checks pass in both modes. Every chart carries a legend when it has two
series, a hover tooltip, and a **table view** toggle, so identity is never colour-alone.

---

## Service K — Integrations, API & Webhooks
*WhatChimp: Google Sheets, Zapier/Make/n8n/Pabbly, custom webhooks. WATI: 100+ integrations, API.*

| # | Feature | Status | Priority | Effort |
|---|---------|--------|----------|--------|
| 60 | Outgoing webhooks (new message/contact → your URL) | ⬜ | P2 | S |
| 61 | Public REST API + API keys (send message, upsert contact) | ⬜ | P2 | M |
| 62 | Google Sheets sync (contacts/leads → sheet) | ⬜ | P3 | M |
| 63 | Zapier / Make / n8n compatibility (via #60 + #61) | ⬜ | P3 | — |
| 64 | Shopify / WooCommerce order notifications | ⬜ | P3 | L |

**60. Outgoing webhooks.** Fire a POST to user-configured URLs on events (`message.received`,
`contact.created`, `campaign.finished`) with HMAC signature (we already have the HMAC pattern
from the Meta webhook). This single feature makes the app composable with *everything* —
Zapier/Make/n8n all consume webhooks, which is exactly how WhatChimp's integrations work.

**61. Public API.** `POST /api/v1/messages`, `POST /api/v1/contacts` etc. secured by API keys
(hashed in Mongo, per-key rate limits — our rate-limiter exists). Lets any external system send
WhatsApp messages through this app.

---

## Service L — Platform, Teams & Security

| # | Feature | Status | Priority | Effort |
|---|---------|--------|----------|--------|
| 65 | Roles & permissions (admin / editor / agent) | ✅ | — | — |
| 66 | Passkey / fingerprint unlock | ✅ | — | — |
| 67 | Push notifications (new message alerts) | ✅ | — | — |
| 68 | Webhook signature verification, rate limiting, session revocation | ✅ | — | — |
| 69 | Multiple WhatsApp numbers in one workspace | ⬜ | P3 | L |
| 70 | Audit log (who deleted/exported/broadcast what) | ⬜ | P3 | M |
| 71 | White-label / multi-tenant (sell as your own SaaS) | ⬜ | P3 | XL |

**69. Multiple numbers.** WATI/WhatChimp charge per number; supporting several WABA phone IDs
means config becomes per-number, chats get a `numberId`, and the sidebar gets a number
switcher. Do this only when a second number actually exists.

**71. White-label.** The endgame: tenant isolation (per-tenant DB or tenant field everywhere),
custom domains, billing. This is literally WhatChimp's own business model — possible, but a
project of its own.

---

## 🗺️ Suggested build order (phases)

**Phase 1 — Team & CRM foundations (all P1, ~2 weeks)**
`#2 assignment → #3 status → #4 notes → #9/#10 contact drawer + attributes → #11 tags UI → #12 contacts page → #13 CSV import`
*Why first:* every later feature (routing, segments, agent analytics, personalization) depends
on contacts + assignment existing.

**Phase 2 — Marketing power (~2 weeks)**
`#51 QR/link generator (quick win) → #19 scheduled broadcasts → #18 full personalization → #14 segments → #20 broadcast-to-segment → #22 delivery reports`

**Phase 3 — Automation (~2–3 weeks)**
`#25 keyword replies → #27 interactive buttons/lists → #26 welcome menu → #30 human handoff → #29 data collection → #38 template manager`

**Phase 4 — Bots & analytics (~3 weeks)**
`#28 visual flow builder → #55 dashboard → #57 agent performance → #21 drip sequences → #34 AI copilot`

**Phase 5 — Commerce & ecosystem (as needed)**
`#42–44 catalog + orders → #46 payment links → #60 outgoing webhooks → #61 public API → #52 website widget → #48 WhatsApp Flows → #50 booking`

---

*Researched from WATI (wati.io) and WhatChimp (whatchimp.com) public feature pages, July 2026.
Status column reflects the current codebase (`src/app/api/*`, campaigns, business-settings,
labels, ai-config, webauthn, push).*
