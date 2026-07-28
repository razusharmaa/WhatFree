// Declarative specs for each settings form. One page can render several forms
// (e.g. the WhatsApp/Meta page renders three), and each <ConfigForm> saves only
// its own keys. `tokenUrl` powers the "Get your credentials →" shortcut.

export type Field = {
  key: string;
  label: string;
  secret?: boolean;
  placeholder?: string;
  help?: string;
};

export type FormSpec = {
  title: string;
  intro: string;
  required?: boolean;
  tokenUrl?: string;
  tokenLabel?: string;
  fields: Field[];
  test?: "whatsapp" | "cloudinary";
  vapid?: boolean;
  toggleKey?: string;
  toggleLabel?: string;
  toggleRequires?: string[];
  redirectHint?: boolean; // show the Google OAuth redirect URI to paste back
};

const META_APPS = "https://developers.facebook.com/apps";

export const FORMS = {
  branding: {
    title: "Branding",
    intro: "Your app name and header details. Changes apply instantly — no redeploy.",
    fields: [
      {
        key: "appName",
        label: "App name",
        placeholder: "WhatFree",
        help: "Shown in the header and the browser tab.",
      },
      {
        key: "businessNumber",
        label: "Business number",
        placeholder: "+1 555 123 4567",
        help: "Displayed under the app name. Leave blank to hide.",
      },
      {
        key: "timezone",
        label: "Timezone",
        placeholder: "UTC",
        help: "IANA name (e.g. UTC, Europe/London, Asia/Kathmandu). Used for away-message hours.",
      },
    ],
  } as FormSpec,

  whatsappCore: {
    title: "WhatsApp Cloud API",
    intro: "The core connection to WhatsApp. Without this, no messages are sent or received.",
    required: true,
    tokenUrl: META_APPS,
    tokenLabel: "Get your token & Phone number ID (Meta → WhatsApp → API Setup)",
    test: "whatsapp",
    fields: [
      {
        key: "whatsappToken",
        label: "Access token",
        secret: true,
        help: "A permanent System-User token (temporary tokens expire in 24h).",
      },
      {
        key: "whatsappPhoneId",
        label: "Phone number ID",
        help: "The long number under 'API Setup' — NOT your phone number itself.",
      },
      {
        key: "waVerifyToken",
        label: "Webhook verify token",
        secret: true,
        help: "Any secret string you invent. Paste the SAME value into Meta's webhook config.",
      },
    ],
  } as FormSpec,

  webhookSecurity: {
    title: "Webhook security",
    intro:
      "Strongly recommended. Verifies that incoming webhook calls really come from Meta, so nobody can forge messages. Skip it and the webhook still works (just unverified).",
    tokenUrl: META_APPS,
    tokenLabel: "Get your App Secret (Meta → App → Settings → Basic)",
    fields: [
      {
        key: "metaAppSecret",
        label: "App Secret",
        secret: true,
        help: "Once set, forged webhook calls are rejected.",
      },
    ],
  } as FormSpec,

  broadcasts: {
    title: "Broadcasts",
    intro:
      "Only needed if you'll send broadcast campaigns to many customers at once. Leave blank if you don't broadcast.",
    tokenUrl: META_APPS,
    tokenLabel: "Find your WABA ID (Meta → WhatsApp → API Setup)",
    fields: [
      {
        key: "wabaId",
        label: "WhatsApp Business Account ID",
        help: "Found under 'API Setup', next to your phone number ID.",
      },
    ],
  } as FormSpec,

  cloudinary: {
    title: "Image hosting (Cloudinary)",
    intro: "Where sent, forwarded and received images are stored. The free tier is plenty.",
    required: true,
    tokenUrl: "https://console.cloudinary.com/settings/api-keys",
    tokenLabel: "Get your Cloudinary credentials",
    test: "cloudinary",
    fields: [
      { key: "cloudinaryCloudName", label: "Cloud name" },
      { key: "cloudinaryApiKey", label: "API key", secret: true },
      { key: "cloudinaryApiSecret", label: "API secret", secret: true },
    ],
  } as FormSpec,

  notifications: {
    title: "Push notifications",
    intro:
      "Optional. Get notified on your phone/PC even when the app is closed. Click Generate — no manual key creation needed.",
    vapid: true,
    fields: [
      { key: "vapidPublicKey", label: "VAPID public key" },
      { key: "vapidPrivateKey", label: "VAPID private key", secret: true },
      {
        key: "webpushContact",
        label: "Your email",
        placeholder: "you@example.com",
        help: "Push services use it to reach you about delivery problems. No mailto: needed.",
      },
    ],
  } as FormSpec,

  google: {
    title: "Google login",
    intro:
      "Let approved teammates sign in with Google. Username/password login always works too. Add people's Gmail addresses in Manage users.",
    tokenUrl: "https://console.cloud.google.com/apis/credentials",
    tokenLabel: "Create a Google OAuth 2.0 Client (Web application)",
    toggleKey: "googleAuthOn",
    toggleLabel: 'Enable "Continue with Google"',
    toggleRequires: ["googleClientId", "googleClientSecret"],
    redirectHint: true,
    fields: [
      { key: "googleClientId", label: "Client ID" },
      { key: "googleClientSecret", label: "Client secret", secret: true },
    ],
  } as FormSpec,

  linking: {
    title: "External account linking",
    intro:
      "Advanced & optional. Integrate WhatsApp number verification / password recovery with your own user backend. Leave blank to keep disabled.",
    fields: [
      {
        key: "accountLinkApi",
        label: "Account API base URL",
        placeholder: "https://api.yoursite.com/api/v1",
      },
      { key: "internalApiKey", label: "Internal shared key", secret: true },
    ],
  } as FormSpec,
} satisfies Record<string, FormSpec>;
