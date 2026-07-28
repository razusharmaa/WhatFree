// ---------------------------------------------------------------------------
// In-app documentation (/docs).
//
// One page per admin screen, written to answer the question someone actually
// has when they are stuck on that screen — "what do I put in this box", "why
// is this greyed out", "why did nothing happen". Content lives here as data
// rather than as 20 hand-built pages so the index, search, sidebar, sitemap
// and per-page metadata all derive from one source.
//
// Every entry is deliberately tied to a real admin route (`adminHref`), so the
// docs can be reached from the screen they describe and vice versa.
// ---------------------------------------------------------------------------

export type DocBlock =
  | { kind: "text"; body: string }
  | { kind: "steps"; title?: string; items: string[] }
  | { kind: "fields"; title?: string; items: { name: string; body: string }[] }
  | { kind: "note"; tone: "info" | "warn"; body: string }
  | { kind: "code"; label?: string; body: string }
  | { kind: "faq"; items: { q: string; a: string }[] };

export type DocPage = {
  slug: string;
  title: string;
  summary: string;
  group:
    | "Getting started"
    | "Essential setup"
    | "Inbox & team"
    | "Automation & AI"
    | "Selling"
    | "Growth"
    | "Insights"
    | "Security"
    | "Legal";
  adminHref?: string;
  blocks: DocBlock[];
};

export const DOC_GROUPS = [
  "Getting started",
  "Essential setup",
  "Inbox & team",
  "Automation & AI",
  "Selling",
  "Growth",
  "Insights",
  "Security",
  "Legal",
] as const;

const CORE_DOCS: DocPage[] = [
  // ---------------------------------------------------------------- start ---
  {
    slug: "getting-started",
    title: "Getting started",
    summary: "From an empty deployment to your first reply, in order.",
    group: "Getting started",
    blocks: [
      {
        kind: "text",
        body: "WhatFree connects to the official WhatsApp Cloud API. You bring your own Meta app and your own database, so there is no per-seat pricing and no third party sitting between you and your customers.",
      },
      {
        kind: "steps",
        title: "The order that works",
        items: [
          "Deploy the app and open it. The first person to sign in becomes the admin — do this yourself, immediately, before sharing the URL.",
          "Go to Admin → WhatsApp / Meta and paste your access token and phone number ID. Press Test connection until it passes.",
          "Set the webhook in Meta's dashboard so incoming messages reach you. The exact URL is shown on that same page.",
          "Go to Admin → Image hosting and add Cloudinary keys. Without these you can still send text, but not images, documents or voice notes.",
          "Message your WhatsApp number from your own phone. It should appear in the inbox within a second or two.",
          "Add your team under Admin → Manage users, and turn off any modules you don't need under Admin → Features.",
        ],
      },
      {
        kind: "note",
        tone: "warn",
        body: "If step 5 produces nothing, the webhook is almost always the cause — not the token. See the WhatsApp / Meta page for the checklist.",
      },
    ],
  },
  {
    slug: "deploying",
    title: "Deploying",
    summary: "Hosting options, the one required variable, and what to set in production.",
    group: "Getting started",
    blocks: [
      {
        kind: "text",
        body: "Any host that runs Node works. The only environment variable you must set is MONGODB_URI — everything else can be configured in the browser afterwards and is stored encrypted in your database.",
      },
      {
        kind: "fields",
        title: "Worth setting in production",
        items: [
          { name: "MONGODB_URI", body: "Your MongoDB connection string. Required." },
          {
            name: "NEXT_PUBLIC_APP_URL",
            body: "Your real https URL. Used for QR codes, tracked links, OpenGraph tags and the sitemap. Getting this wrong makes generated links point at localhost.",
          },
          {
            name: "RP_ID / WEBAUTHN_ORIGIN",
            body: "Needed for passkey and fingerprint unlock. RP_ID is the bare domain (inbox.example.com); WEBAUTHN_ORIGIN is the full URL with https://.",
          },
          {
            name: "AUDIT_RETENTION_DAYS",
            body: "How long the audit log keeps entries. Defaults to 90.",
          },
        ],
      },
      {
        kind: "note",
        tone: "info",
        body: "Copy .env.example to .env.local for local development. Never commit .env.local — it is gitignored deliberately.",
      },
      {
        kind: "note",
        tone: "warn",
        body: "Put the app behind https in production. Passkeys, push notifications and clipboard access are all disabled by browsers on plain http.",
      },
    ],
  },

  // ------------------------------------------------------------ essential ---
  {
    slug: "whatsapp",
    title: "WhatsApp / Meta",
    summary: "Access token, phone number ID, webhook and signature verification.",
    group: "Essential setup",
    adminHref: "/admin/whatsapp",
    blocks: [
      {
        kind: "text",
        body: "This is the only genuinely required integration. Everything else in the app is optional.",
      },
      {
        kind: "fields",
        title: "What goes in each box",
        items: [
          {
            name: "Access token",
            body: "A permanent System User token from Meta → Business Settings → System Users. The temporary token shown on the API Setup page expires after 24 hours and will silently stop your inbox the next day.",
          },
          {
            name: "Phone number ID",
            body: "The long numeric ID under API Setup. This is NOT your phone number — a common mix-up that produces a confusing 'invalid parameter' error.",
          },
          {
            name: "Webhook verify token",
            body: "Any secret string you invent. Its only job is to match the value you paste into Meta's webhook configuration screen.",
          },
          {
            name: "App secret",
            body: "Optional but strongly recommended. Lets the app verify that incoming webhook calls genuinely come from Meta, so nobody can forge inbound messages.",
          },
          {
            name: "WhatsApp Business Account ID",
            body: "Needed only to list your approved message templates for broadcasts.",
          },
        ],
      },
      {
        kind: "steps",
        title: "Connecting the webhook",
        items: [
          "In Meta's dashboard open your app → WhatsApp → Configuration.",
          "Set the Callback URL to the webhook address shown on the admin page.",
          "Set the Verify token to exactly the same string you saved here.",
          "Press Verify and save. Meta calls your app once to confirm.",
          "Subscribe to the messages field. Without this subscription the webhook verifies successfully but no messages ever arrive.",
        ],
      },
      {
        kind: "faq",
        items: [
          {
            q: "The connection test passes but no messages arrive.",
            a: "The token is fine and the webhook is the problem. Confirm the messages field is subscribed, and that your Callback URL is publicly reachable over https — Meta cannot call localhost.",
          },
          {
            q: "Messages stopped arriving after a day.",
            a: "You almost certainly used the 24-hour temporary token. Replace it with a permanent System User token.",
          },
          {
            q: "Sending fails with 'Recipient phone number not in allowed list'.",
            a: "Your Meta app is still in development mode. Either add the number as a test recipient, or take the app live.",
          },
          {
            q: "Can I use two WhatsApp numbers?",
            a: "Not yet — one number per deployment. Run a second instance with its own database if you need a second number.",
          },
        ],
      },
    ],
  },
  {
    slug: "image-hosting",
    title: "Image hosting",
    summary: "Cloudinary keys — required for any media at all.",
    group: "Essential setup",
    adminHref: "/admin/cloudinary",
    blocks: [
      {
        kind: "text",
        body: "WhatsApp does not host media for you in a way you can re-serve, so images, documents and voice notes are uploaded to Cloudinary and referenced from there. The free tier is comfortably enough for most installs.",
      },
      {
        kind: "steps",
        items: [
          "Create a free account at cloudinary.com.",
          "From the dashboard copy your Cloud name, API key and API secret.",
          "Paste all three here and press Test connection.",
        ],
      },
      {
        kind: "note",
        tone: "info",
        body: "Product photos are uploaded to their own folder and de-duplicated by content hash, so re-uploading the same picture does not consume extra storage.",
      },
      {
        kind: "note",
        tone: "warn",
        body: "Without these keys, sending or receiving any image, document or voice note fails. Text still works.",
      },
    ],
  },
  {
    slug: "branding",
    title: "Branding",
    summary: "App name, business number and timezone.",
    group: "Essential setup",
    adminHref: "/admin/branding",
    blocks: [
      {
        kind: "fields",
        items: [
          {
            name: "App name",
            body: "Shown in the header, on the login screen and in the browser tab.",
          },
          {
            name: "Business number",
            body: "Displayed under the app name so agents can see which number they are answering as. Leave blank to hide it.",
          },
          {
            name: "Timezone",
            body: "An IANA name such as UTC, Europe/London or Asia/Kolkata. This drives away-message hours, booking availability and the day boundaries in analytics — set it before configuring any of those.",
          },
        ],
      },
      {
        kind: "note",
        tone: "info",
        body: "Changes apply immediately. There is no redeploy and no cache to clear.",
      },
    ],
  },
  {
    slug: "features",
    title: "Features",
    summary: "Turn whole modules on or off.",
    group: "Essential setup",
    adminHref: "/admin/features",
    blocks: [
      {
        kind: "text",
        body: "If you only want a shared inbox, switch the rest off. A disabled module disappears from navigation, its pages redirect, and its API routes refuse requests — it is genuinely off, not just hidden.",
      },
      {
        kind: "fields",
        items: [
          {
            name: "Commerce",
            body: "Products, orders, the public storefront and the in-chat product picker.",
          },
          {
            name: "Forms & booking",
            body: "Chat forms and appointment booking, including their automated reminders.",
          },
          {
            name: "Growth",
            body: "Tracked links, QR codes, the website widget and lead-source attribution.",
          },
        ],
      },
      {
        kind: "note",
        tone: "info",
        body: "Turning a module off never deletes data. Switch it back on and everything is exactly where you left it.",
      },
    ],
  },

  // ----------------------------------------------------------- inbox/team ---
  {
    slug: "users",
    title: "Manage users",
    summary: "Roles, what each one can do, and how sign-in works.",
    group: "Inbox & team",
    adminHref: "/admin/users",
    blocks: [
      {
        kind: "fields",
        title: "The three roles",
        items: [
          {
            name: "Agent",
            body: "Reads and replies to chats. No admin area at all. This is the right role for most of your team.",
          },
          {
            name: "Editor",
            body: "Everything an agent can do, plus contacts, templates, automation, forms, booking, broadcasts and links. Cannot see credentials or the audit log.",
          },
          {
            name: "Admin",
            body: "Full access, including API keys, module switches, the audit log and the ability to manage other admins.",
          },
        ],
      },
      {
        kind: "note",
        tone: "warn",
        body: "Only admins can create or modify other admins. An editor cannot promote themselves — that restriction is enforced on the server, not just hidden in the interface.",
      },
      {
        kind: "faq",
        items: [
          {
            q: "How does the very first account get created?",
            a: "Whoever signs in first on a fresh database becomes the admin, using whatever password they type. Sign in yourself immediately after deploying.",
          },
          {
            q: "Someone forgot their password.",
            a: "An admin sets a new one here. The reset is recorded in the audit log.",
          },
          {
            q: "What is the difference between disabling and deleting?",
            a: "Disabling blocks sign-in but keeps their name on past messages and notes. Deleting removes the account outright. Prefer disabling.",
          },
        ],
      },
    ],
  },
  {
    slug: "routing",
    title: "Auto-routing",
    summary: "Deciding which agent picks up a new conversation.",
    group: "Inbox & team",
    adminHref: "/admin/routing",
    blocks: [
      {
        kind: "text",
        body: "Routing assigns an owner to incoming conversations so they don't sit in a shared pile that everyone assumes someone else is handling.",
      },
      {
        kind: "note",
        tone: "info",
        body: "Assignment is a hint, not a lock. Any agent can still open and reply to any chat — this only sets who is responsible by default.",
      },
    ],
  },
  {
    slug: "templates",
    title: "Message templates",
    summary: "Saved replies typed with '/', and Meta's approved templates.",
    group: "Inbox & team",
    adminHref: "/admin/templates",
    blocks: [
      {
        kind: "text",
        body: "There are two different things called 'templates' and confusing them causes most broadcast problems.",
      },
      {
        kind: "fields",
        items: [
          {
            name: "Quick replies (this page)",
            body: "Your own saved snippets. An agent types / in the composer and picks one. These are local to this app — Meta never sees them and no approval is needed.",
          },
          {
            name: "Meta templates",
            body: "Pre-approved messages registered with Meta. These are the ONLY thing you may send to someone who has not messaged you in the last 24 hours, which is why broadcasts require them.",
          },
        ],
      },
      {
        kind: "note",
        tone: "warn",
        body: "Meta's 24-hour rule: outside that window, a free-form message is rejected. Inside it, you can send anything.",
      },
    ],
  },

  // ------------------------------------------------------- automation/AI ---
  {
    slug: "automation",
    title: "Automation",
    summary: "Keyword replies, welcome menus and handoff to a human.",
    group: "Automation & AI",
    adminHref: "/admin/automation",
    blocks: [
      {
        kind: "text",
        body: "Rule-based automation runs before any AI does, costs nothing per message, and is predictable. Reach for it first — most 'we need a chatbot' problems are really five keyword rules.",
      },
      {
        kind: "note",
        tone: "info",
        body: "Always leave a route to a person. A customer who types 'agent' should reach one.",
      },
    ],
  },
  {
    slug: "ai-provider",
    title: "AI provider",
    summary: "One API key, and a switch for each AI feature.",
    group: "Automation & AI",
    adminHref: "/admin/ai-provider",
    blocks: [
      {
        kind: "text",
        body: "One API key powers every AI feature, so enabling a second capability never means setting up another provider. Each feature has its own switch because tokens cost money — leave everything off until you want that specific capability.",
      },
      {
        kind: "fields",
        items: [
          {
            name: "Knowledge base auto-reply",
            body: "Answers customers directly from entries you write. The riskiest switch on the page: it messages customers without a human reading first.",
          },
          {
            name: "Agent copilot",
            body: "Adds a button that drafts a reply for the agent to review. Nothing is ever sent automatically. The safest way to start.",
          },
          {
            name: "Rewrite / translate",
            body: "Lets an agent fix tone or translate a draft before sending. Set 'Your local language' to add a second one-tap translate option beside English.",
          },
          {
            name: "Remember conversation history",
            body: "Lets auto-reply see the last few messages instead of only the newest one. Costs more tokens per reply.",
          },
        ],
      },
      {
        kind: "note",
        tone: "warn",
        body: "Test with the copilot before ever enabling auto-reply. Auto-reply talks to real customers with no human in the loop.",
      },
    ],
  },
  {
    slug: "forms",
    title: "Chat forms",
    summary: "Collecting structured answers inside a conversation.",
    group: "Automation & AI",
    adminHref: "/admin/forms",
    blocks: [
      {
        kind: "text",
        body: "A chat form asks questions one at a time in the conversation and stores the answers against the contact — a lead-capture or intake flow without leaving WhatsApp.",
      },
      {
        kind: "note",
        tone: "info",
        body: "Keep forms short. Every extra question loses people; three or four is usually the practical limit.",
      },
    ],
  },
  {
    slug: "booking",
    title: "Booking",
    summary: "Services, availability, limits and the messages customers receive.",
    group: "Automation & AI",
    adminHref: "/admin/booking",
    blocks: [
      {
        kind: "text",
        body: "Booking runs entirely in the chat and needs no AI. A customer types your trigger word, picks a service, picks a slot, and the appointment is stored.",
      },
      {
        kind: "fields",
        title: "What each tab is for",
        items: [
          {
            name: "Services",
            body: "What can be booked, how long each takes, and any per-service limits. Nothing else works until at least one active service has a name.",
          },
          {
            name: "Schedule",
            body: "Which hours and days you are open, days off, and how many bookings you will accept per day.",
          },
          {
            name: "Messages",
            body: "Every message the customer sees, plus which extra details you collect at booking time.",
          },
          {
            name: "Rules",
            body: "How far ahead people may book, how much notice you need, and cancellation handling.",
          },
        ],
      },
      {
        kind: "note",
        tone: "info",
        body: "An agent can also start a booking from inside a chat, so customers who don't know the trigger word are not stuck.",
      },
      {
        kind: "note",
        tone: "warn",
        body: "Set your timezone in Branding first. Availability is interpreted in that timezone, and changing it later shifts every existing slot.",
      },
    ],
  },

  // ----------------------------------------------------------------- sell ---
  {
    slug: "commerce",
    title: "Products & orders",
    summary: "Catalogue, variants, storefront and order tracking.",
    group: "Selling",
    blocks: [
      {
        kind: "text",
        body: "Products can be sent into a chat, browsed on a public storefront, and ordered without the customer ever leaving WhatsApp. Each product gets its own shareable URL.",
      },
      {
        kind: "fields",
        items: [
          {
            name: "Options and variants",
            body: "Size, colour and similar choices, each with their own price and stock. Customers pick from a list inside the chat.",
          },
          {
            name: "Featured image",
            body: "The first image customers see. Drag to reorder; paste or drop files straight onto the uploader.",
          },
          {
            name: "Payment instructions",
            body: "Set in the inbox under Business tools. Attached to order confirmations while an order is unpaid.",
          },
        ],
      },
      {
        kind: "note",
        tone: "info",
        body: "Don't need any of this? Turn Commerce off under Admin → Features and it disappears completely.",
      },
    ],
  },

  // --------------------------------------------------------------- growth ---
  {
    slug: "links",
    title: "Links & QR",
    summary: "Trackable click-to-chat links, QR codes and lead sources.",
    group: "Growth",
    adminHref: "/admin/links",
    blocks: [
      {
        kind: "text",
        body: "Each tracked link is a short link you own, so clicks are countable and the prefilled message stays editable after the poster is printed. Attribution then tells you which channel actually produced conversations, not just clicks.",
      },
      {
        kind: "steps",
        items: [
          "Create a link, give it a name and choose the message it prefills.",
          "Share the link, or download the QR code for print.",
          "Watch clicks and resulting chats on the same page.",
        ],
      },
      {
        kind: "note",
        tone: "info",
        body: "Set NEXT_PUBLIC_APP_URL in production. Otherwise generated links and QR codes point at localhost — and a printed QR code cannot be fixed later.",
      },
    ],
  },
  {
    slug: "widget",
    title: "Website widget",
    summary: "A chat button for your site, with setup for every framework.",
    group: "Growth",
    adminHref: "/admin/widget",
    blocks: [
      {
        kind: "text",
        body: "The widget is a floating button that opens WhatsApp with a prefilled message. It is one script tag with no dependencies, and it attributes any resulting conversation to your website.",
      },
      {
        kind: "code",
        label: "Plain HTML — before </body>",
        body: '<script src="https://your-domain.com/widget.js" defer></script>',
      },
      {
        kind: "code",
        label: "Next.js (app router) — app/layout.tsx",
        body: 'import Script from "next/script";\n\n<Script src="https://your-domain.com/widget.js" strategy="afterInteractive" />',
      },
      {
        kind: "note",
        tone: "info",
        body: "The admin page generates the exact snippet for React, Vue, WordPress, Shopify and others, already filled in with your settings.",
      },
    ],
  },

  // ------------------------------------------------------------- insights ---
  {
    slug: "analytics",
    title: "Analytics",
    summary: "Volume, response times, agent performance and cost.",
    group: "Insights",
    adminHref: "/admin/analytics",
    blocks: [
      {
        kind: "fields",
        items: [
          {
            name: "Median first reply",
            body: "How long a customer waits for a human. The median is used deliberately — one forgotten chat would wreck an average.",
          },
          {
            name: "Reply rate",
            body: "The share of inbound conversations that got any reply at all. Anything below 100% means someone was left unanswered.",
          },
          {
            name: "Busiest hours",
            body: "Shown in your configured timezone. Useful for setting away-message hours honestly.",
          },
          {
            name: "Cost",
            body: "Built from the conversation pricing Meta reports on each message, not from an estimate.",
          },
        ],
      },
      {
        kind: "note",
        tone: "info",
        body: "Private notes are never counted as messages anywhere in analytics.",
      },
    ],
  },
  {
    slug: "notifications",
    title: "Notifications",
    summary: "Browser push alerts for new messages.",
    group: "Insights",
    adminHref: "/admin/notifications",
    blocks: [
      {
        kind: "text",
        body: "Push notifications reach you when the app is closed. Press Generate to create the key pair — you never need to run a command line tool.",
      },
      {
        kind: "note",
        tone: "warn",
        body: "Push requires https and per-device permission. Each device must allow notifications once; a device that was denied has to be re-enabled in the browser's own site settings.",
      },
    ],
  },

  // ------------------------------------------------------------- security ---
  {
    slug: "audit-log",
    title: "Audit log",
    summary: "Who deleted, exported or broadcast what.",
    group: "Security",
    adminHref: "/admin/audit",
    blocks: [
      {
        kind: "text",
        body: "The audit log records actions that destroy data, move customer data out of the system, message customers in bulk, or change who is allowed to do those things. Ordinary reads and day-to-day replies are deliberately not recorded — a log nobody can scan is the same as no log.",
      },
      {
        kind: "fields",
        title: "What gets recorded",
        items: [
          { name: "Data", body: "Conversation deletions, contact exports and imports." },
          { name: "Messaging", body: "Broadcasts started or cancelled, and scheduled messages." },
          {
            name: "Team",
            body: "Members added or removed, role changes, and password resets performed by an admin.",
          },
          {
            name: "Config",
            body: "Which settings changed and which modules were switched on or off.",
          },
        ],
      },
      {
        kind: "note",
        tone: "warn",
        body: "Admin-only. The log itself records who did what, so it is sensitive in its own right.",
      },
      {
        kind: "note",
        tone: "info",
        body: "Settings entries record which fields changed, never their values — API keys and tokens are never written to the log. Entries cannot be edited or deleted from the app, and expire automatically after AUDIT_RETENTION_DAYS (90 by default).",
      },
    ],
  },
  {
    slug: "security",
    title: "Security",
    summary: "Sign-in, passkeys, encryption and sensible production practice.",
    group: "Security",
    blocks: [
      {
        kind: "fields",
        items: [
          {
            name: "Passwords",
            body: "Hashed, never stored in readable form. Repeated failures lock out the account and the IP address progressively.",
          },
          {
            name: "Passkeys",
            body: "Fingerprint or face unlock via WebAuthn. Requires RP_ID and WEBAUTHN_ORIGIN to be set correctly for your domain.",
          },
          {
            name: "Stored credentials",
            body: "API keys and tokens are encrypted at rest in your database and are never returned to the browser — the settings screens show only whether a value is set.",
          },
          {
            name: "Webhook verification",
            body: "With your Meta app secret configured, incoming webhook calls are signature-checked so forged messages are rejected.",
          },
        ],
      },
      {
        kind: "steps",
        title: "Before you go live",
        items: [
          "Sign in and claim the admin account before sharing the URL with anyone.",
          "Serve the app over https.",
          "Add the Meta app secret so webhooks are verified.",
          "Give each team member their own account — never a shared login, or the audit log cannot tell you who did anything.",
          "Give people the lowest role that lets them do their job.",
        ],
      },
      {
        kind: "note",
        tone: "warn",
        body: "Found a vulnerability? Report it privately rather than opening a public issue. See SECURITY.md in the repository.",
      },
    ],
  },

  // ---------------------------------------------------------------- legal ---
  {
    slug: "self-hosting-and-data",
    title: "Your data and your obligations",
    summary: "Who is responsible for what when you self-host.",
    group: "Legal",
    blocks: [
      {
        kind: "text",
        body: "WhatFree is software you run yourself. Your messages and customer data live in your database, on your infrastructure. The project's maintainers cannot see any of it and have no access to your deployment.",
      },
      {
        kind: "note",
        tone: "warn",
        body: "That also means the obligations are yours: you are the data controller for your customers' personal data, and you must comply with WhatsApp's Business Messaging Policy and any privacy law that applies to you.",
      },
      {
        kind: "fields",
        items: [
          {
            name: "Consent",
            body: "Only message people who agreed to hear from you. Buying a phone list and broadcasting to it will get your number banned by Meta, quickly.",
          },
          {
            name: "Opt-out",
            body: "Honour STOP requests. The app tracks opt-outs and excludes them from broadcasts automatically — don't work around it.",
          },
          {
            name: "Retention",
            body: "Delete what you no longer need. Conversations, contacts and media are yours to remove at any time.",
          },
        ],
      },
      {
        kind: "note",
        tone: "info",
        body: "See the Terms and Privacy pages for the full text, and adapt them to your own business before publishing them to customers.",
      },
    ],
  },
];

// ---------------------------------------------------------- why self-host ---
const EXTRA_DOCS: DocPage[] = [
  {
    slug: "your-data",
    title: "Where your data actually lives",
    summary: "Who can read your customer conversations — and who structurally cannot.",
    group: "Security",
    blocks: [
      {
        kind: "text",
        body: "With a hosted WhatsApp platform, every message between you and your customers passes through — and is stored on — a third party's servers. That is not a criticism of any particular vendor; it is simply how software-as-a-service works. It does mean your customer list, your pricing conversations, your complaints and your order history sit in a database you do not control, under a contract you can't change, on a company whose ownership and priorities may not stay the same.",
      },
      {
        kind: "text",
        body: "WhatFree removes that middle party. You connect directly to Meta's WhatsApp Cloud API with your own credentials, and every message is written to a database you own. The people who wrote this software have no account, no key and no access. That is not a promise about our intentions — there is simply no mechanism.",
      },
      {
        kind: "fields",
        title: "Who can see what",
        items: [
          {
            name: "You",
            body: "Everything. It is your database, your infrastructure, and your export button — no plan tier gates it.",
          },
          {
            name: "Meta (WhatsApp)",
            body: "The messages themselves, as with every WhatsApp tool that exists. Unavoidable: it is their network.",
          },
          {
            name: "Your hosting and database provider",
            body: "Whatever their infrastructure necessarily touches. You choose who these are, and you can move.",
          },
          {
            name: "Cloudinary",
            body: "Images, documents and voice notes — in your own account, under your own retention rules.",
          },
          {
            name: "Your AI provider",
            body: "Only if you enable AI, and only the specific message being processed. Turn it off and nothing is sent.",
          },
          {
            name: "This project's maintainers",
            body: "Nothing. There is no telemetry, no phone-home, no analytics beacon and no licence server in this codebase.",
          },
        ],
      },
      {
        kind: "steps",
        title: "Verify that yourself — don't take our word for it",
        items: [
          "Search the source for outbound hosts: the only external endpoints are Meta's Graph API, Cloudinary, your chosen AI provider and web-push. There is nothing else to find.",
          "Watch the network at runtime. No request leaves your server that you didn't configure.",
          "Read src/server/config/app-config.ts — credentials are encrypted before they are stored and are never returned to the browser.",
          "Delete anything, any time. Conversations, contacts and media are rows in your database, not entries in someone's product.",
        ],
      },
      {
        kind: "note",
        tone: "info",
        body: "This is what people mean by 'no vendor lock-in', stated concretely: there is no export request, no data-portability ticket and no notice period, because the data never left.",
      },
      {
        kind: "fields",
        title: "What protects it once it's yours",
        items: [
          {
            name: "Encrypted credentials",
            body: "API keys and tokens are encrypted at rest. The settings screens show only whether a value is set — never the value, not even to an admin.",
          },
          {
            name: "Role separation",
            body: "Agent, editor and admin are enforced on the server. An editor cannot promote themselves; the check is not merely hidden in the interface.",
          },
          {
            name: "Webhook verification",
            body: "With your Meta app secret configured, inbound webhook calls are signature-checked, so nobody who learns your URL can forge messages.",
          },
          {
            name: "Audit trail",
            body: "Every deletion, export, broadcast and permission change is recorded with who and when — and settings entries store which field changed, never its value.",
          },
          {
            name: "Passkeys",
            body: "Fingerprint or face unlock via WebAuthn, plus progressive lockout on repeated password failures.",
          },
        ],
      },
      {
        kind: "note",
        tone: "warn",
        body: "Self-hosting moves responsibility as well as control. Nobody else is patching your server, watching your backups or rotating your keys. If that trade is wrong for your team, a managed service is a legitimate choice — this page is here so you make it deliberately.",
      },
    ],
  },

  {
    slug: "compared",
    title: "How WhatFree compares",
    summary: "An honest look at WATI, WhatChimp and Respond.io — including where they win.",
    group: "Getting started",
    blocks: [
      {
        kind: "text",
        body: "These are good products built by serious teams. They are also priced per agent, per month, forever — which is exactly the cost that pushes small businesses back to answering customers on a personal phone. Here is the comparison as fairly as we can state it. Prices are the vendors' published 2026 figures and will drift; check before relying on them.",
      },
      {
        kind: "fields",
        title: "What the alternatives cost",
        items: [
          {
            name: "WATI",
            body: "Growth $39/mo, Pro $79/mo, Business $229/mo — each bundling 5 users, with extra seats charged on top. Adds roughly a 20% markup on Meta's own per-conversation fees. A five-agent team typically lands at $200–$400/month before message volume.",
          },
          {
            name: "Respond.io",
            body: "Starter $79/mo, Growth $159/mo, Advanced $279/mo. Priced on Monthly Active Contacts, so the bill scales with how many people you talk to. No markup on Meta's fees — an honest model, and genuinely better at volume.",
          },
          {
            name: "WhatChimp",
            body: "Basic $24/mo for 2 team members, Pro $60/mo for 5. Notably charges 0% markup on Meta's fees, which is a real advantage over WATI.",
          },
          {
            name: "WhatFree",
            body: "No licence fee and no per-seat cost. You pay your database (free tier to start), image hosting (free tier), and Meta's conversation fees at cost — because you are Meta's customer directly, there is nobody in between to add a margin.",
          },
        ],
      },
      {
        kind: "note",
        tone: "info",
        body: "The per-conversation markup matters more than it first appears. At 10,000 conversations a month, a 20% margin on Meta's fees is a recurring charge for no additional service — you are paying a percentage for the privilege of talking to your own customers.",
      },
      {
        kind: "fields",
        title: "Where the hosted platforms genuinely win",
        items: [
          {
            name: "Someone else is on call",
            body: "They run the servers, patch them and answer at 3am. With WhatFree, that is you. This is the single biggest reason to choose a hosted product, and it is a good reason.",
          },
          {
            name: "Omnichannel",
            body: "Respond.io unifies WhatsApp, Instagram, Messenger and email in one inbox. WhatFree is WhatsApp only. If you genuinely work across channels, that is a real gap.",
          },
          {
            name: "Visual flow builders",
            body: "Respond.io's Flow Builder and WhatChimp's chatbot builder let non-technical staff draw complex branching journeys. WhatFree's automation is rule-based and simpler — deliberately, but simpler.",
          },
          {
            name: "Managed BSP onboarding",
            body: "They walk you through Meta verification and number registration. WhatFree assumes you can follow Meta's own setup, which is not hard but is not hand-held.",
          },
          {
            name: "Integration marketplaces",
            body: "Zapier, Make, HubSpot, Salesforce and Shopify connectors, ready-made. WhatFree does not have these yet.",
          },
        ],
      },
      {
        kind: "fields",
        title: "Where WhatFree wins",
        items: [
          {
            name: "Cost at team size",
            body: "Agents are free. Adding your tenth colleague costs nothing, which is precisely where per-seat pricing starts to hurt.",
          },
          {
            name: "Data ownership",
            body: "Your conversations sit in your database. No third party holds your customer list. See 'Where your data actually lives'.",
          },
          { name: "No conversation markup", body: "Meta bills you directly at their rate." },
          {
            name: "It's your code",
            body: "A missing feature is a pull request, not a support ticket that may be declined.",
          },
          {
            name: "No contact-count trap",
            body: "Nothing is metered by Monthly Active Contacts, so a good month doesn't produce a surprise invoice.",
          },
        ],
      },
      {
        kind: "note",
        tone: "warn",
        body: "Choose a hosted platform if you need omnichannel today, want someone accountable for uptime, or have nobody who can maintain a deployment. Those are real needs and no amount of open source substitutes for them.",
      },
    ],
  },

  {
    slug: "not-built-yet",
    title: "What isn't built yet",
    summary: "Known gaps, stated plainly, so you can judge before you commit.",
    group: "Getting started",
    blocks: [
      {
        kind: "text",
        body: "Every comparison page on the internet is written by someone selling something. This one lists what WhatFree does not do, because finding out after migration is worse than finding out now.",
      },
      {
        kind: "fields",
        title: "Not available",
        items: [
          {
            name: "Other channels",
            body: "WhatsApp only. No Instagram, Messenger, email or SMS in the same inbox.",
          },
          {
            name: "Multiple WhatsApp numbers",
            body: "One number per deployment. Run a second instance with its own database if you need a second number.",
          },
          {
            name: "Visual flow builder",
            body: "Automation is keyword rules, menus and buttons. There is no drag-and-drop branching canvas.",
          },
          {
            name: "Public REST API and webhooks",
            body: "No outbound webhooks or API keys yet, so no Zapier, Make or n8n integration without writing code.",
          },
          {
            name: "E-commerce connectors",
            body: "The catalogue is built in. There is no Shopify or WooCommerce sync.",
          },
          {
            name: "Native WhatsApp Flows",
            body: "Data collection uses chat forms rather than Meta's native Flows.",
          },
          {
            name: "Multi-tenant / white-label",
            body: "One workspace per deployment. You cannot resell it as a SaaS from a single install.",
          },
        ],
      },
      {
        kind: "fields",
        title: "Deliberate design choices, not gaps",
        items: [
          {
            name: "No telemetry",
            body: "The app never phones home. That also means nobody is watching your error rates for you.",
          },
          {
            name: "Rule-based before AI",
            body: "Automation runs before any AI does, costs nothing per message and behaves predictably. AI is opt-in, with your own key.",
          },
          {
            name: "Modules can be switched off",
            body: "Commerce, booking and growth can be disabled entirely, because most teams want an inbox and not a suite.",
          },
        ],
      },
      {
        kind: "note",
        tone: "info",
        body: "Anything here is a legitimate contribution. The gaps are tracked in FEATURE-PLAN.md in the repository, with rough effort estimates — outbound webhooks and a public API would unlock Zapier, Make and n8n in one step, and are the highest-leverage things a contributor could add.",
      },
    ],
  },

  {
    slug: "what-it-costs",
    title: "What it actually costs to run",
    summary: "Real numbers, including the bill you pay Meta either way.",
    group: "Getting started",
    blocks: [
      {
        kind: "text",
        body: "The software is free. Running it is not quite free, so here is the whole bill.",
      },
      {
        kind: "fields",
        items: [
          {
            name: "Hosting",
            body: "Free on Vercel's hobby tier for a small team. A small VPS or paid tier is around $5–$20/month once you outgrow it.",
          },
          {
            name: "Database",
            body: "MongoDB Atlas M0 is free and enough to start. The first paid tier is roughly $9/month.",
          },
          {
            name: "Image hosting",
            body: "Cloudinary's free tier covers most small businesses. Paid plans start around $89/month at real scale.",
          },
          {
            name: "WhatsApp conversations",
            body: "Meta bills you directly, at their rate for your customers' countries. You pay this with any provider — the difference is that here nobody adds a margin.",
          },
          {
            name: "AI (optional)",
            body: "Only if you enable it, billed by your chosen provider on your own key. A cheap model answering a few hundred messages a month is typically a couple of dollars.",
          },
          {
            name: "Per agent",
            body: "Nothing. This is the line that differs most from every hosted alternative.",
          },
        ],
      },
      {
        kind: "note",
        tone: "info",
        body: "Admin → Analytics shows your real Meta spend, built from the pricing Meta reports on each conversation rather than an estimate — so the number you see is the number you are charged.",
      },
      {
        kind: "note",
        tone: "warn",
        body: "The honest cost nobody prints: your own time. Budget an hour or two for setup, and occasional maintenance for dependency updates and backups. If that time is worth more than a subscription to you, buy the subscription.",
      },
    ],
  },
];

/** Every documentation page, in sidebar and prev/next order. */
export const DOCS: DocPage[] = [...CORE_DOCS, ...EXTRA_DOCS];

export function docBySlug(slug: string): DocPage | undefined {
  return DOCS.find((d) => d.slug === slug);
}

/** Docs grouped for the sidebar/index, preserving DOC_GROUPS order. */
export function docsByGroup(): { group: string; pages: DocPage[] }[] {
  return DOC_GROUPS.map((group) => ({
    group,
    pages: DOCS.filter((d) => d.group === group),
  })).filter((g) => g.pages.length > 0);
}

/** Reverse lookup so an admin screen can link to the page that explains it. */
export function docForAdminRoute(href: string): DocPage | undefined {
  return DOCS.find((d) => d.adminHref === href);
}
