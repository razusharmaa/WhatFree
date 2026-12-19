"use client";

// Geist-style admin app-shell: collapsible icon sidebar + top header, wrapping
// each admin sub-page. Nav is grouped by use-case; links are real routes
// (next/link) with the active item derived from the pathname. Editors only ever
// see "Manage users".
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ConfigProvider } from "@/components/admin/config-provider";
import { docHrefFor } from "@/lib/doc-links";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  LayoutDashboard,
  MessageCircle,
  Image as ImageIcon,
  Palette,
  Bell,
  KeyRound,
  Link2,
  Users,
  ArrowLeft,
  SlidersHorizontal,
  Route,
  Zap,
  Sparkles,
  FileText,
  ToggleRight,
  ClipboardList,
  CalendarClock,
  QrCode,
  Globe,
  BarChart3,
  ShieldCheck,
  BookOpen,
} from "lucide-react";

type Item = { title: string; href: string; icon: React.ReactNode };
type NavGroup = { label: string; items: Item[] };

const ADMIN_NAV: NavGroup[] = [
  {
    label: "",
    items: [
      { title: "Overview", href: "/admin", icon: <LayoutDashboard /> },
      { title: "Analytics", href: "/admin/analytics", icon: <BarChart3 /> },
    ],
  },
  {
    label: "Essential",
    items: [
      { title: "WhatsApp / Meta", href: "/admin/whatsapp", icon: <MessageCircle /> },
      { title: "Image hosting", href: "/admin/cloudinary", icon: <ImageIcon /> },
    ],
  },
  {
    label: "General",
    items: [
      { title: "Branding", href: "/admin/branding", icon: <Palette /> },
      { title: "Features", href: "/admin/features", icon: <ToggleRight /> },
    ],
  },
  {
    label: "Optional",
    items: [
      { title: "Notifications", href: "/admin/notifications", icon: <Bell /> },
      { title: "Google login", href: "/admin/google", icon: <KeyRound /> },
      { title: "Account linking", href: "/admin/linking", icon: <Link2 /> },
      // Holds a real, cost-affecting API key — admin only (same policy as the
      // secrets above), unlike Automation/Auto-routing which editors can reach.
      { title: "AI provider", href: "/admin/ai-provider", icon: <Sparkles /> },
    ],
  },
  {
    label: "Team",
    items: [
      { title: "Manage users", href: "/admin/users", icon: <Users /> },
      { title: "Auto-routing", href: "/admin/routing", icon: <Route /> },
      { title: "Automation", href: "/admin/automation", icon: <Zap /> },
      { title: "Message templates", href: "/admin/templates", icon: <FileText /> },
      { title: "Chat forms", href: "/admin/forms", icon: <ClipboardList /> },
      { title: "Booking", href: "/admin/booking", icon: <CalendarClock /> },
    ],
  },
  {
    label: "Growth",
    items: [
      { title: "Links & QR", href: "/admin/links", icon: <QrCode /> },
      { title: "Website widget", href: "/admin/widget", icon: <Globe /> },
    ],
  },
  {
    label: "Security",
    items: [
      // Admin-only: the trail records who did what, so it is itself sensitive.
      { title: "Audit log", href: "/admin/audit", icon: <ShieldCheck /> },
    ],
  },
  {
    label: "Help",
    items: [{ title: "Documentation", href: "/docs", icon: <BookOpen /> }],
  },
];

const EDITOR_NAV: NavGroup[] = [
  { label: "", items: [{ title: "Analytics", href: "/admin/analytics", icon: <BarChart3 /> }] },
  {
    label: "Team",
    items: [
      { title: "Manage users", href: "/admin/users", icon: <Users /> },
      { title: "Auto-routing", href: "/admin/routing", icon: <Route /> },
      { title: "Automation", href: "/admin/automation", icon: <Zap /> },
      { title: "Message templates", href: "/admin/templates", icon: <FileText /> },
      { title: "Chat forms", href: "/admin/forms", icon: <ClipboardList /> },
      { title: "Booking", href: "/admin/booking", icon: <CalendarClock /> },
    ],
  },
  {
    label: "Growth",
    items: [
      { title: "Links & QR", href: "/admin/links", icon: <QrCode /> },
      { title: "Website widget", href: "/admin/widget", icon: <Globe /> },
    ],
  },
  {
    label: "Help",
    items: [{ title: "Documentation", href: "/docs", icon: <BookOpen /> }],
  },
];

const TITLES: Record<string, string> = {
  "/admin": "Overview",
  "/admin/analytics": "Analytics",
  "/admin/whatsapp": "WhatsApp / Meta",
  "/admin/cloudinary": "Image hosting",
  "/admin/branding": "Branding",
  "/admin/features": "Features",
  "/admin/notifications": "Notifications",
  "/admin/google": "Google login",
  "/admin/linking": "Account linking",
  "/admin/users": "Manage users",
  "/admin/routing": "Auto-routing",
  "/admin/automation": "Automation",
  "/admin/ai-provider": "AI provider",
  "/admin/templates": "Message templates",
  "/admin/forms": "Chat forms",
  "/admin/booking": "Booking",
  "/admin/links": "Links & QR",
  "/admin/widget": "Website widget",
  "/admin/audit": "Audit log",
};

export function AdminShell({
  role,
  children,
}: {
  role: "agent" | "editor" | "admin";
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const nav = role === "admin" ? ADMIN_NAV : EDITOR_NAV;
  const title = TITLES[pathname] ?? "Admin";
  const docHref = docHrefFor(pathname);

  return (
    <TooltipProvider>
      <SidebarProvider>
        <Sidebar collapsible="icon">
          <SidebarHeader>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton size="lg" render={<Link href="/admin" />}>
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-[#00a884] text-white">
                    <SlidersHorizontal className="size-4" />
                  </span>
                  <span className="text-base font-semibold tracking-tight">Admin</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarHeader>

          <SidebarContent>
            {nav.map((g, i) => (
              <SidebarGroup key={i}>
                {g.label && <SidebarGroupLabel>{g.label}</SidebarGroupLabel>}
                <SidebarMenu>
                  {g.items.map((it) => (
                    <SidebarMenuItem key={it.href}>
                      <SidebarMenuButton
                        isActive={pathname === it.href}
                        tooltip={it.title}
                        render={<Link href={it.href} />}
                      >
                        {it.icon}
                        <span>{it.title}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroup>
            ))}
          </SidebarContent>

          <SidebarFooter>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton tooltip="Back to inbox" render={<Link href="/" />}>
                  <ArrowLeft />
                  <span>Back to inbox</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarFooter>
        </Sidebar>

        <SidebarInset className="min-w-0 bg-[#f0f2f5] dark:bg-[#0b141a]">
          <header className="flex h-14 shrink-0 items-center gap-2 border-b border-black/5 bg-[#008069] px-4 text-white dark:border-[#222d34] dark:bg-[#202c33]">
            <SidebarTrigger className="-ml-1 shrink-0 text-white hover:bg-white/15 hover:text-white" />
            <Separator
              orientation="vertical"
              className="mx-1 h-4 shrink-0 bg-white/30 data-vertical:self-auto"
            />
            <h1 className="min-w-0 flex-1 truncate text-sm font-medium tracking-tight">{title}</h1>
            <div className="flex shrink-0 items-center gap-2">
              {/* Contextual help: links to the doc page for THIS screen, so a
                  stuck operator never has to hunt through an index. */}
              {docHref && (
                <Button
                  variant="outline"
                  size="sm"
                  render={<Link href={docHref} />}
                  title={`Help for ${title}`}
                  className="gap-1.5 border-white/30 bg-transparent text-white hover:bg-white/15 hover:text-white"
                >
                  <BookOpen className="h-4 w-4" /> <span className="hidden sm:inline">Help</span>
                </Button>
              )}
              <ThemeToggle className="border-white/30 bg-transparent text-white hover:bg-white/15 hover:text-white" />
              <Button
                variant="outline"
                size="sm"
                onClick={() => router.push("/")}
                className="gap-1.5 border-white/30 bg-transparent text-white hover:bg-white/15 hover:text-white"
              >
                <ArrowLeft className="h-4 w-4" /> <span className="hidden sm:inline">Inbox</span>
              </Button>
            </div>
          </header>
          <div className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto p-4 md:p-6 lg:p-8">
            <div key={pathname} className="wa-page-in mx-auto w-full max-w-6xl">
              <ConfigProvider enabled={role === "admin"}>{children}</ConfigProvider>
            </div>
          </div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
