"use client";

// Left panel: brand header + account/settings menu, search box, all/unread
// filter, and the conversation list (with a global-search results mode and a
// loading skeleton). Presentational — the orchestrator owns the data and the
// handlers; this component only renders and calls back.
import * as React from "react";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import {
  MessageSquarePlus,
  Images,
  MoreVertical,
  FileText,
  Megaphone,
  Cpu,
  Users,
  Briefcase,
  BarChart3,
  BellOff,
  Bell,
  Volume2,
  VolumeX,
  MonitorSmartphone,
  Sun,
  Moon,
  LogOut,
  Search,
  MessageSquareText,
  AlarmClock,
  CheckCircle2,
  Pencil,
  ShoppingCart,
  Package,
  LayoutGrid,
  Send,
  Wrench,
  Settings,
  SlidersHorizontal,
  Loader2,
} from "lucide-react";
import { initials, timeShort } from "@/lib/format";
import type { Chat, Hit, ChatFilter, Label } from "@/components/inbox/types";

type ThemeMode = "light" | "dark" | "system";

/**
 * Horizontal strip of workflow + label filter chips. Scrolls like a phone:
 * grab & drag with the mouse (or swipe on touch); the mouse wheel also slides
 * it. The scroll indicator is a custom thumb rendered on its OWN row below the
 * chips (it can never overlap them) and fades in only while scrolling.
 * The ⚙ manage button sits fixed at the right edge, outside the scroll strip.
 */
function FilterChips({
  filter,
  onFilter,
  totalUnread,
  filterCounts,
  labels,
  onManageLabels,
}: {
  filter: ChatFilter;
  onFilter: (f: ChatFilter) => void;
  totalUnread: number;
  filterCounts: { mine: number; unassigned: number };
  labels: Label[];
  onManageLabels: () => void;
}) {
  const stripRef = React.useRef<HTMLDivElement>(null);
  const drag = React.useRef({ down: false, startX: 0, startLeft: 0, moved: false });
  const [scrolling, setScrolling] = React.useState(false);
  const [thumb, setThumb] = React.useState({ widthPct: 100, leftPct: 0 });
  const scrollTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  // Recompute the thumb from real scroll geometry; fade it out after movement stops.
  const syncThumb = React.useCallback(() => {
    const el = stripRef.current;
    if (!el) return;
    const { scrollWidth, clientWidth, scrollLeft } = el;
    if (scrollWidth <= clientWidth + 1) {
      setThumb({ widthPct: 100, leftPct: 0 });
      return;
    }
    setThumb({
      widthPct: (clientWidth / scrollWidth) * 100,
      leftPct: (scrollLeft / scrollWidth) * 100,
    });
  }, []);
  const markScrolling = React.useCallback(() => {
    syncThumb();
    setScrolling(true);
    if (scrollTimer.current) clearTimeout(scrollTimer.current);
    scrollTimer.current = setTimeout(() => setScrolling(false), 700);
  }, [syncThumb]);

  // Mouse wheels only emit vertical deltas — translate them to sideways scroll.
  const onWheel = (e: React.WheelEvent) => {
    const el = stripRef.current;
    if (el && Math.abs(e.deltaY) > Math.abs(e.deltaX)) el.scrollLeft += e.deltaY;
  };
  // Grab-and-drag with the mouse, exactly like swiping on mobile. IMPORTANT:
  // pointer capture is taken only AFTER real movement (>4px) — capturing on
  // pointer-down retargets the click to the strip, which silently swallowed
  // every chip tap. Once dragging, capture keeps the drag alive even when the
  // cursor wanders off the strip; it ends only on mouse-button release.
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return; // touch scrolls natively
    const el = stripRef.current;
    if (!el) return;
    drag.current = { down: true, startX: e.clientX, startLeft: el.scrollLeft, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current.down) return;
    const el = stripRef.current;
    if (!el) return;
    const dx = e.clientX - drag.current.startX;
    if (!drag.current.moved && Math.abs(dx) > 4) {
      drag.current.moved = true;
      el.setPointerCapture(e.pointerId); // now it's a drag — keep it alive anywhere
    }
    if (drag.current.moved) el.scrollLeft = drag.current.startLeft - dx;
  };
  const endDrag = (e?: React.PointerEvent) => {
    drag.current.down = false;
    if (e && stripRef.current?.hasPointerCapture(e.pointerId)) {
      stripRef.current.releasePointerCapture(e.pointerId);
    }
  };
  // A drag must not also count as a chip click.
  const onClickCapture = (e: React.MouseEvent) => {
    if (drag.current.moved) {
      e.preventDefault();
      e.stopPropagation();
      drag.current.moved = false;
    }
  };

  const builtIn: [ChatFilter, string][] = [
    ["all", "All"],
    ["unread", `Unread${totalUnread > 0 ? " " + totalUnread : ""}`],
    ["mine", `Mine${filterCounts.mine > 0 ? " " + filterCounts.mine : ""}`],
    ["unassigned", `Unassigned${filterCounts.unassigned > 0 ? " " + filterCounts.unassigned : ""}`],
    ["pending", "Pending"],
    ["resolved", "Resolved"],
    ["snoozed", "Snoozed"],
  ];

  const chipClass = (active: boolean) =>
    `flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition ${active ? "bg-[#00a884]/15 text-[#008069] dark:bg-[#0a332c] dark:text-[#25d366]" : "bg-[#f0f2f5] text-muted-foreground hover:bg-black/5 dark:bg-[#202c33] dark:hover:bg-[#2a3942]"}`;

  return (
    <div className="mt-2">
      <div className="flex items-center gap-1.5">
        {/* scrollable strip */}
        <div
          ref={stripRef}
          onScroll={markScrolling}
          onWheel={onWheel}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onClickCapture={onClickCapture}
          className="scrollbar-none min-w-0 flex-1 cursor-grab overflow-x-auto active:cursor-grabbing"
        >
          <div className="flex w-max select-none gap-1.5">
            {builtIn.map(([f, label]) => (
              <button key={f} onClick={() => onFilter(f)} className={chipClass(filter === f)}>
                {label}
              </button>
            ))}
            {labels.map((l) => (
              <button
                key={l.id}
                onClick={() => onFilter(`label:${l.id}`)}
                title={l.scope === "private" ? "Private label — only you see this" : "Shared label"}
                className={chipClass(filter === `label:${l.id}`)}
              >
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: l.color }} />
                {l.name}
                {l.scope === "private" && <span className="text-[9px] opacity-60">🔒</span>}
              </button>
            ))}
          </div>
        </div>
        {/* fixed manage button — never scrolls away */}
        <button
          onClick={onManageLabels}
          title="Edit labels"
          aria-label="Edit labels"
          className="shrink-0 rounded-full bg-[#f0f2f5] p-1.5 text-muted-foreground transition hover:bg-black/5 hover:text-foreground dark:bg-[#202c33] dark:hover:bg-[#2a3942]"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
      </div>
      {/* scroll indicator on its own row — fades in only while scrolling */}
      <div className="relative mt-1 h-1">
        <div
          className={`absolute top-0 h-1 rounded-full bg-black/20 transition-opacity duration-300 dark:bg-white/25 ${scrolling && thumb.widthPct < 100 ? "opacity-100" : "opacity-0"}`}
          style={{ width: `${thumb.widthPct}%`, left: `${thumb.leftPct}%` }}
        />
      </div>
    </div>
  );
}

export function ChatSidebar({
  appName,
  businessNumber,
  totalUnread,
  me,
  isEditor,
  isAdmin,
  search,
  onSearch,
  filter,
  onFilter,
  filterCounts,
  labels,
  onManageLabels,
  showingSearch,
  searching,
  hits,
  commerceOn,
  chats,
  chatsLoaded,
  active,
  sendingPhones,
  onOpenChat,
  notify,
  onToggleNotify,
  onOpenNotifyCenter,
  soundOn,
  onToggleSound,
  themeMode,
  onTheme,
  onNewChat,
  onNavigate,
  onOpenTemplates,
  onOpenBroadcast,
  onOpenAi,
  onOpenTools,
  onOpenStats,
  onLogout,
}: {
  appName: string;
  businessNumber: string;
  totalUnread: number;
  me: { username: string; name: string; role: string };
  isEditor: boolean;
  isAdmin: boolean;
  search: string;
  onSearch: (v: string) => void;
  filter: ChatFilter;
  onFilter: (f: ChatFilter) => void;
  filterCounts: { mine: number; unassigned: number };
  labels: Label[];
  onManageLabels: () => void;
  showingSearch: boolean;
  searching: boolean;
  hits: Hit[];
  chats: Chat[];
  chatsLoaded: boolean;
  active: string | null;
  sendingPhones?: Set<string>;
  onOpenChat: (phone: string) => void;
  /** Commerce module switch (Admin → Features) — hides Orders/Products. */
  commerceOn: boolean;
  notify: boolean;
  onToggleNotify: () => void;
  onOpenNotifyCenter: () => void;
  soundOn: boolean;
  onToggleSound: () => void;
  themeMode: ThemeMode;
  onTheme: (m: ThemeMode) => void;
  onNewChat: () => void;
  onNavigate: (path: string) => void;
  onOpenTemplates: () => void;
  onOpenBroadcast: () => void;
  onOpenAi: () => void;
  onOpenTools: () => void;
  onOpenStats: () => void;
  onLogout: () => void;
}) {
  return (
    <aside
      className={`${active ? "hidden md:flex" : "flex"} w-full min-h-0 flex-col border-r bg-white dark:border-[#222d34] dark:bg-[#111b21] md:w-95`}
    >
      <header className="flex shrink-0 items-center gap-2 bg-[#008069] px-3 py-3 text-white dark:bg-[#202c33] md:px-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20 text-lg">
          💬
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-2 truncate font-semibold leading-tight">
            {appName}
            {totalUnread > 0 && (
              <span className="rounded-full bg-red-500 px-1.5 text-[11px] font-bold">
                {totalUnread}
              </span>
            )}
          </h1>
          {businessNumber && <p className="text-[11px] text-white/75">{businessNumber}</p>}
        </div>
        <button
          onClick={onOpenNotifyCenter}
          title={
            notify
              ? "Notifications ON — click to manage lock-screen & quiet-hour settings"
              : "Enable instant lock-screen notifications"
          }
          aria-label="Notification settings"
          className="relative rounded-full p-2 transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        >
          {notify ? <Bell className="h-5 w-5" /> : <BellOff className="h-5 w-5 opacity-80" />}
          {!notify && (
            <span
              aria-hidden
              className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-amber-300 ring-2 ring-[#008069] dark:ring-[#202c33]"
            />
          )}
        </button>
        <button
          onClick={onNewChat}
          title="New chat"
          aria-label="New chat"
          className="rounded-full p-2 transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        >
          <MessageSquarePlus className="h-5 w-5" />
        </button>
        <button
          onClick={() => onNavigate("/media")}
          title="Media library"
          aria-label="Media library"
          className="rounded-full p-2 transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        >
          <Images className="h-5 w-5" />
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger
            className="rounded-full p-2 text-white transition hover:bg-white/15"
            aria-label="Menu"
          >
            <MoreVertical className="h-5 w-5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            {me.username && (
              <div className="mb-1 flex items-center gap-2.5 border-b px-2.5 pb-2.5 pt-1 dark:border-[#222d34]">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#00a884]/15 text-[11px] font-bold uppercase text-[#008069] dark:text-[#25d366]">
                  {initials(me.name || me.username, me.username)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold leading-tight">
                    {me.name || me.username}
                  </p>
                  <p className="text-[11px] capitalize text-muted-foreground">{me.role}</p>
                </div>
              </div>
            )}

            {/* Workspace — the records & catalog you browse */}
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <LayoutGrid className="h-4 w-4" /> Workspace
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-52">
                <DropdownMenuItem onClick={() => onNavigate("/contacts")}>
                  <Users className="h-4 w-4" /> Contacts
                </DropdownMenuItem>
                {/* Commerce module (Admin → Features) — hidden when switched off. */}
                {commerceOn && (
                  <DropdownMenuItem onClick={() => onNavigate("/orders")}>
                    <ShoppingCart className="h-4 w-4" /> Orders
                  </DropdownMenuItem>
                )}
                {commerceOn && (
                  <DropdownMenuItem onClick={() => onNavigate("/products")}>
                    <Package className="h-4 w-4" /> Products
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => onNavigate("/media")}>
                  <Images className="h-4 w-4" /> Media library
                </DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuSub>

            {/* Marketing — outreach & automation (editors and admins) */}
            {isEditor && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <Megaphone className="h-4 w-4" /> Marketing
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-52">
                  <DropdownMenuItem onClick={onOpenBroadcast}>
                    <Send className="h-4 w-4" /> Broadcast
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={onOpenTemplates}>
                    <FileText className="h-4 w-4" /> Templates
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={onOpenAi}>
                    <Cpu className="h-4 w-4" /> AI integration
                  </DropdownMenuItem>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}

            {/* Manage — team, tools, insights & admin (editors and admins) */}
            {isEditor && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <Wrench className="h-4 w-4" /> Manage
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-52">
                  <DropdownMenuItem onClick={onOpenStats}>
                    <BarChart3 className="h-4 w-4" /> Stats · last 7 days
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={onOpenTools}>
                    <Briefcase className="h-4 w-4" /> Business tools
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => onNavigate("/admin/users")}>
                    <Users className="h-4 w-4" /> Manage users
                  </DropdownMenuItem>
                  {isAdmin && (
                    <DropdownMenuItem onClick={() => onNavigate("/admin")}>
                      <Settings className="h-4 w-4" /> Admin settings
                    </DropdownMenuItem>
                  )}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}

            <DropdownMenuSeparator />

            {/* Preferences — notifications + appearance */}
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <SlidersHorizontal className="h-4 w-4" /> Preferences
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-52">
                <DropdownMenuCheckboxItem checked={notify} onCheckedChange={() => onToggleNotify()}>
                  {notify ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />} Push
                  notifications
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem checked={soundOn} onCheckedChange={() => onToggleSound()}>
                  {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}{" "}
                  Notification sound
                </DropdownMenuCheckboxItem>
                <DropdownMenuItem onClick={onOpenNotifyCenter}>
                  <SlidersHorizontal className="h-4 w-4" /> Notification settings…
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {/* The label must live INSIDE the radio group — Base UI's
                    GroupLabel reads its context from Menu.Group/RadioGroup. */}
                <DropdownMenuRadioGroup
                  value={themeMode}
                  onValueChange={(v) => onTheme(v as ThemeMode)}
                >
                  <DropdownMenuLabel>Appearance</DropdownMenuLabel>
                  <DropdownMenuRadioItem value="system">
                    <MonitorSmartphone className="h-4 w-4" /> System
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="light">
                    <Sun className="h-4 w-4" /> Light
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="dark">
                    <Moon className="h-4 w-4" /> Dark
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>

            <DropdownMenuSeparator />

            <DropdownMenuItem variant="destructive" onClick={onLogout}>
              <LogOut className="h-4 w-4" /> Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      <div className="shrink-0 border-b p-2 dark:border-[#222d34]">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search or start a new chat"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            className="h-9 rounded-full border-0 bg-[#f0f2f5] pl-9 dark:bg-[#202c33]"
          />
        </div>
        {/* Workflow + label filter chips: drag/wheel-scrollable, custom fade-in
            scroll indicator on its own row, pencil = manage labels. */}
        <FilterChips
          filter={filter}
          onFilter={onFilter}
          totalUnread={totalUnread}
          filterCounts={filterCounts}
          labels={labels}
          onManageLabels={onManageLabels}
        />
      </div>

      <ScrollArea className="min-h-0 flex-1 overflow-hidden">
        {showingSearch ? (
          <div>
            <p className="px-3 pt-3 text-xs font-medium text-muted-foreground">
              {searching
                ? "Searching…"
                : `${hits.length} message${hits.length === 1 ? "" : "s"} found`}
            </p>
            {hits.map((h, i) => (
              <button
                key={i}
                onClick={() => onOpenChat(h.phone)}
                className="flex w-full items-start gap-3 border-b border-black/5 px-3 py-2.5 text-left hover:bg-[#f5f6f6] dark:border-[#222d34]/60 dark:hover:bg-[#202c33]"
              >
                <MessageSquareText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{h.name || "+" + h.phone}</p>
                  <p className="truncate text-xs text-muted-foreground">{h.text}</p>
                </div>
                <span className="shrink-0 text-[10px] text-muted-foreground">
                  {timeShort(h.createdAt)}
                </span>
              </button>
            ))}
          </div>
        ) : !chatsLoaded ? (
          <div className="space-y-3 p-3">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-center gap-3">
                <Skeleton className="h-11 w-11 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3 w-1/3" />
                  <Skeleton className="h-3 w-2/3" />
                </div>
              </div>
            ))}
          </div>
        ) : chats.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">
            No conversations yet.
            <br />
            They appear here when customers message the bot.
          </p>
        ) : (
          chats.map((c) => (
            <button
              key={c.phone}
              onClick={() => onOpenChat(c.phone)}
              className={`flex w-full items-center gap-3 border-b border-black/5 px-3 py-3 text-left transition-all duration-150 hover:bg-[#f5f6f6] active:scale-[0.99] focus-visible:bg-[#f5f6f6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#00a884] dark:border-[#222d34]/60 dark:hover:bg-[#202c33] dark:focus-visible:bg-[#202c33] ${active === c.phone ? "bg-[#f0f2f5] dark:bg-[#2a3942]" : ""}`}
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#00a884]/15 font-semibold text-[#008069] dark:text-[#25d366]">
                {initials(c.name, c.phone)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className={`truncate ${c.unread ? "font-bold" : "font-medium"}`}>
                    {c.name || "+" + c.phone}
                  </p>
                  <span
                    className={`flex shrink-0 items-center gap-1 text-[11px] ${c.unread ? "font-semibold text-[#00a884]" : "text-muted-foreground"}`}
                  >
                    {c.muted && <BellOff className="h-3 w-3" />}
                    {timeShort(c.lastAt)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <p
                    className={`truncate text-sm ${c.unread ? "text-foreground" : "text-muted-foreground"}`}
                  >
                    {sendingPhones?.has(c.phone) ? (
                      <Loader2
                        aria-label="Sending"
                        className="mr-1 inline h-3 w-3 animate-spin text-[#00a884]"
                      />
                    ) : (
                      c.lastBy !== "customer" && (
                        <span className="text-[#008069] dark:text-[#25d366]">↩ </span>
                      )
                    )}
                    {c.lastText}
                  </p>
                  <span className="flex shrink-0 items-center gap-1">
                    {/* label dots (up to 3) + workflow badges: pending / resolved / snoozed / assignee */}
                    {(c.labels || []).slice(0, 3).map((id) => {
                      const l = labels.find((x) => x.id === id);
                      return l ? (
                        <span
                          key={id}
                          title={l.name}
                          className="h-2 w-2 rounded-full"
                          style={{ background: l.color }}
                        />
                      ) : null;
                    })}
                    {c.status === "pending" && (
                      <span title="Pending" className="h-2 w-2 rounded-full bg-amber-500" />
                    )}
                    {c.status === "resolved" && (
                      <CheckCircle2
                        className="h-3.5 w-3.5 text-muted-foreground"
                        aria-label="Resolved"
                      />
                    )}
                    {!!c.snoozeUntil && c.snoozeUntil > new Date().toISOString() && (
                      <AlarmClock
                        className="h-3.5 w-3.5 text-muted-foreground"
                        aria-label="Snoozed"
                      />
                    )}
                    {c.assignedTo && (
                      <span
                        title={`Assigned to ${c.assignedTo}`}
                        className={`flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-bold uppercase ${c.assignedTo === me.username ? "bg-[#00a884]/20 text-[#008069] dark:text-[#25d366]" : "bg-black/10 text-muted-foreground dark:bg-white/10"}`}
                      >
                        {c.assignedTo.slice(0, 2)}
                      </span>
                    )}
                    {c.unread > 0 && (
                      <span className="badge-pop flex h-5 min-w-5 items-center justify-center rounded-full bg-[#25d366] px-1.5 text-[11px] font-bold text-white dark:text-[#111b21]">
                        {c.unread}
                      </span>
                    )}
                  </span>
                </div>
              </div>
            </button>
          ))
        )}
      </ScrollArea>
    </aside>
  );
}
