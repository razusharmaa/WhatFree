import type { Metadata, Viewport } from "next";
import { Geist_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { Providers } from "@/components/providers";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || "WhatFree";
const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
const TAGLINE =
  "Open-source team inbox, CRM, broadcasts, catalogue and booking for the WhatsApp Cloud API. Self-hosted, no per-seat fees.";

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: {
    default: `${APP_NAME} — open-source WhatsApp Business platform`,
    // Sub-pages set only their own title; this appends the product name.
    template: `%s · ${APP_NAME}`,
  },
  description: TAGLINE,
  applicationName: APP_NAME,
  appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icon-192.png", sizes: "192x192", type: "image/png" }],
  },
  keywords: [
    "WhatsApp Business API",
    "WhatsApp Cloud API",
    "open source",
    "self-hosted",
    "team inbox",
    "shared inbox",
    "WhatsApp CRM",
    "broadcast",
    "chatbot",
    "WATI alternative",
    "customer support",
  ],
  authors: [{ name: APP_NAME }],
  openGraph: {
    type: "website",
    siteName: APP_NAME,
    title: `${APP_NAME} — open-source WhatsApp Business platform`,
    description: TAGLINE,
    url: "/",
  },
  twitter: { card: "summary_large_image", title: APP_NAME, description: TAGLINE },
  // The app itself is a private inbox; only the marketing/legal/docs routes
  // opt back in to indexing via their own metadata.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0b141a" },
    { media: "(prefers-color-scheme: light)", color: "#008069" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${geistMono.variable} h-full antialiased`}>
      <head>
        {/* No-flash theme: runs before paint, server-rendered so React 19 never
            warns about a script inside a component. See src/lib/theme.ts. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <Providers>{children}</Providers>
        <Toaster richColors position="top-center" />
      </body>
    </html>
  );
}
