"use client";

// Top bar of the open conversation. Two modes: the multi-select action toolbar
// (copy / forward / delete the checked messages) and the normal header (contact
// identity, team workflow controls — assignment + status/snooze — the AI
// toggle, and the chat menu). Presentational.
import * as React from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  X,
  Copy,
  Forward,
  Trash2,
  ArrowLeft,
  Ban,
  Loader2,
  Bot,
  Power,
  MoreVertical,
  Search,
  Images,
  Pencil,
  Bell,
  BellOff,
  Download,
  ShieldCheck,
  UserPlus,
  Check,
  CircleDot,
  CheckCircle2,
  AlarmClock,
  Eye,
  CalendarClock,
  Tag,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { initials } from "@/lib/format";
import { TimePartSelect, HOURS, MINUTES, combineDayTime } from "@/components/inbox/time-select";
import type { ChatStatus, Teammate, Viewer } from "@/components/inbox/types";

const QUICK_TIMES = ["09:00", "12:00", "15:00", "18:00", "21:00"];

/** Visual spec per workflow status: label + dot color. */
const STATUS_UI: Record<ChatStatus, { label: string; dot: string }> = {
  open: { label: "Open", dot: "bg-[#00a884]" },
  pending: { label: "Pending", dot: "bg-amber-500" },
  resolved: { label: "Resolved", dot: "bg-zinc-400" },
};

export function ConversationHeader({
  selectMode,
  selectedCount,
  onExitSelect,
  onCopySelected,
  onForwardSelected,
  onDeleteSelected,
  onBack,
  name,
  phone,
  blocked,
  messageCount,
  assignedTo,
  status,
  snoozeUntil,
  teammates,
  meUsername,
  viewers,
  onAssign,
  onStatus,
  onSnooze,
  onSnoozeUntil,
  onOpenLabels,
  onOpenProfile,
  aiEnabled,
  aiGlobalOff,
  aiBusy,
  onToggleAi,
  searchOpen,
  searchQ,
  onSearchQ,
  searchBusy,
  matchCount,
  matchIndex,
  onNavPrev,
  onNavNext,
  onCloseSearch,
  onOpenSearch,
  onOpenMedia,
  onEditName,
  muted,
  onToggleMute,
  onExport,
  onToggleBlock,
  onClearChat,
  canClearChat,
}: {
  selectMode: boolean;
  selectedCount: number;
  onExitSelect: () => void;
  onCopySelected: () => void;
  onForwardSelected: () => void;
  onDeleteSelected: () => void;
  onBack: () => void;
  name: string;
  phone: string;
  blocked: boolean;
  messageCount: number;
  assignedTo: string;
  status: ChatStatus;
  snoozeUntil: string;
  teammates: Teammate[];
  meUsername: string;
  viewers: Viewer[];
  onAssign: (username: string) => void;
  onStatus: (s: ChatStatus) => void;
  onSnooze: (hours: number | null) => void;
  onSnoozeUntil: (iso: string) => void;
  onOpenLabels: () => void;
  onOpenProfile: () => void;
  aiEnabled: boolean;
  aiGlobalOff?: boolean;
  aiBusy: boolean;
  onToggleAi: () => void;
  // in-chat search (WhatsApp-style header bar)
  searchOpen: boolean;
  searchQ: string;
  onSearchQ: (v: string) => void;
  searchBusy: boolean;
  matchCount: number;
  matchIndex: number; // 0-based position within the matches
  onNavPrev: () => void; // older match
  onNavNext: () => void; // newer match
  onCloseSearch: () => void;
  onOpenSearch: () => void;
  onOpenMedia: () => void;
  onEditName: () => void;
  muted: boolean;
  onToggleMute: () => void;
  onExport: () => void;
  onToggleBlock: () => void;
  onClearChat: () => void;
  canClearChat: boolean; // editors/admins only — agents never see "Clear chat"
}) {
  // Custom snooze picker (hooks must run before the select-mode early return):
  // shadcn Calendar for the day + a small time field, combined on save.
  const [customOpen, setCustomOpen] = React.useState(false);
  const [customDay, setCustomDay] = React.useState<Date | undefined>(undefined);
  const [customTime, setCustomTime] = React.useState("09:00");
  const customWhen = customDay ? combineDayTime(customDay, customTime) : null;
  const customValid = !!customWhen && customWhen.getTime() > Date.now();

  // In-chat search bar — replaces the header while searching, like WhatsApp.
  if (searchOpen) {
    return (
      <header className="flex shrink-0 items-center gap-1 border-b bg-[#f0f2f5] px-2 py-2 dark:border-[#222d34] dark:bg-[#202c33] md:px-4">
        <button
          onClick={onCloseSearch}
          className="rounded-full p-2 hover:bg-black/5 dark:hover:bg-white/10"
          aria-label="Close search"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            autoFocus
            value={searchQ}
            onChange={(e) => onSearchQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onCloseSearch();
              if (e.key === "Enter") (e.shiftKey ? onNavNext : onNavPrev)();
            }}
            placeholder="Search in this chat…"
            className="h-10 w-full rounded-full border-0 bg-white pl-9 pr-3 text-[15px] outline-none placeholder:text-muted-foreground dark:bg-[#2a3942]"
          />
        </div>
        <span className="w-16 shrink-0 text-center text-xs tabular-nums text-muted-foreground">
          {searchBusy ? (
            <Loader2 className="mx-auto h-4 w-4 animate-spin" />
          ) : searchQ.trim().length >= 2 ? (
            matchCount > 0 ? (
              `${matchIndex + 1} of ${matchCount}`
            ) : (
              "No results"
            )
          ) : (
            ""
          )}
        </span>
        <button
          onClick={onNavPrev}
          disabled={matchCount === 0 || matchIndex >= matchCount - 1}
          aria-label="Older match"
          className="rounded-full p-2 transition hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10"
        >
          <ChevronUp className="h-5 w-5" />
        </button>
        <button
          onClick={onNavNext}
          disabled={matchCount === 0 || matchIndex === 0}
          aria-label="Newer match"
          className="rounded-full p-2 transition hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10"
        >
          <ChevronDown className="h-5 w-5" />
        </button>
      </header>
    );
  }

  if (selectMode) {
    return (
      <header className="flex shrink-0 items-center gap-1 border-b bg-[#f0f2f5] px-2 py-2 dark:border-[#222d34] dark:bg-[#202c33] md:px-4">
        <button
          onClick={onExitSelect}
          className="rounded-full p-2 hover:bg-black/5 dark:hover:bg-white/10"
          aria-label="Cancel selection"
        >
          <X className="h-5 w-5" />
        </button>
        <p className="min-w-0 flex-1 font-semibold">{selectedCount} selected</p>
        <button
          onClick={onCopySelected}
          disabled={selectedCount === 0}
          className="rounded-full p-2.5 hover:bg-black/5 disabled:opacity-40 dark:hover:bg-white/10"
          aria-label="Copy selected"
          title="Copy"
        >
          <Copy className="h-5 w-5" />
        </button>
        <button
          onClick={onForwardSelected}
          disabled={selectedCount === 0}
          className="rounded-full p-2.5 hover:bg-black/5 disabled:opacity-40 dark:hover:bg-white/10"
          aria-label="Forward selected"
          title="Forward"
        >
          <Forward className="h-5 w-5" />
        </button>
        <button
          onClick={onDeleteSelected}
          disabled={selectedCount === 0}
          className="rounded-full p-2.5 text-red-500 hover:bg-red-500/10 disabled:opacity-40"
          aria-label="Delete selected"
          title="Delete"
        >
          <Trash2 className="h-5 w-5" />
        </button>
      </header>
    );
  }

  return (
    <header className="flex shrink-0 items-center gap-2 border-b bg-[#f0f2f5] px-2 py-2 dark:border-[#222d34] dark:bg-[#202c33] md:px-4">
      <button
        onClick={onBack}
        className="rounded-full p-2 hover:bg-black/5 md:hidden"
        aria-label="Back"
      >
        <ArrowLeft className="h-5 w-5" />
      </button>
      {/* identity — click to open the contact profile drawer (#9) */}
      <button
        onClick={onOpenProfile}
        title="View contact profile"
        className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1 py-0.5 text-left transition hover:bg-black/5 dark:hover:bg-white/5"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#00a884]/15 font-semibold text-[#008069] dark:text-[#25d366]">
          {initials(name, phone)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold leading-tight">
            {name || "+" + phone}{" "}
            {blocked && <Ban className="ml-1 inline h-3.5 w-3.5 text-red-500" />}
          </span>
          {viewers.length > 0 ? (
            // Collision detection (#6): another agent is here right now.
            <span className="flex items-center gap-1 truncate text-xs font-medium text-[#008069] dark:text-[#25d366]">
              <Eye className="h-3 w-3 shrink-0" />
              {viewers.map((v) => v.name || v.username).join(", ")}{" "}
              {viewers.some((v) => v.typing)
                ? "typing…"
                : viewers.length === 1
                  ? "is viewing"
                  : "are viewing"}
            </span>
          ) : (
            <span className="block truncate text-xs text-muted-foreground">
              +{phone} · {messageCount} messages
            </span>
          )}
        </span>
      </button>

      {/* Assignment (#2): who owns this conversation. */}
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="Assign conversation"
          title={assignedTo ? `Assigned to ${assignedTo}` : "Assign to a teammate"}
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold uppercase transition ${assignedTo ? (assignedTo === meUsername ? "bg-[#00a884]/20 text-[#008069] hover:bg-[#00a884]/30 dark:text-[#25d366]" : "bg-black/10 text-foreground/70 hover:bg-black/15 dark:bg-white/10 dark:hover:bg-white/15") : "border border-dashed border-muted-foreground/50 text-muted-foreground hover:bg-black/5 dark:hover:bg-white/10"}`}
        >
          {assignedTo ? assignedTo.slice(0, 2) : <UserPlus className="h-4 w-4" />}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Assign to
          </p>
          {teammates.map((t) => (
            <DropdownMenuItem key={t.username} onClick={() => onAssign(t.username)}>
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#00a884]/15 text-[10px] font-bold uppercase text-[#008069] dark:text-[#25d366]">
                {t.username.slice(0, 2)}
              </span>
              <span className="min-w-0 flex-1 truncate">
                {t.name}
                {t.username === meUsername ? " (you)" : ""}
              </span>
              {assignedTo === t.username && <Check className="h-4 w-4 shrink-0 text-[#00a884]" />}
            </DropdownMenuItem>
          ))}
          {assignedTo && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => onAssign("")}>
                <X className="h-4 w-4" /> Unassign
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Status + snooze (#3, #8): the conversation's workflow state. */}
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="Conversation status"
          title={`Status: ${STATUS_UI[status].label}`}
          className="flex shrink-0 items-center gap-1.5 rounded-full bg-black/5 px-2.5 py-1.5 text-xs font-semibold transition hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/15"
        >
          <span className={`h-2 w-2 rounded-full ${STATUS_UI[status].dot}`} />
          <span className="hidden sm:inline">{STATUS_UI[status].label}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem onClick={() => onStatus("open")}>
            <CircleDot className="h-4 w-4 text-[#00a884]" /> Open
            {status === "open" && <Check className="ml-auto h-4 w-4 text-[#00a884]" />}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onStatus("pending")}>
            <CircleDot className="h-4 w-4 text-amber-500" /> Pending
            {status === "pending" && <Check className="ml-auto h-4 w-4 text-[#00a884]" />}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onStatus("resolved")}>
            <CheckCircle2 className="h-4 w-4 text-zinc-500" /> Resolved
            {status === "resolved" && <Check className="ml-auto h-4 w-4 text-[#00a884]" />}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Snooze
          </p>
          <DropdownMenuItem onClick={() => onSnooze(1)}>
            <AlarmClock className="h-4 w-4" /> 1 hour
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onSnooze(24)}>
            <AlarmClock className="h-4 w-4" /> Until tomorrow
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onSnooze(72)}>
            <AlarmClock className="h-4 w-4" /> 3 days
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              setCustomDay(new Date(Date.now() + 24 * 3600_000));
              setCustomTime("09:00");
              setCustomOpen(true);
            }}
          >
            <CalendarClock className="h-4 w-4" /> Pick date &amp; time…
          </DropdownMenuItem>
          {!!snoozeUntil && (
            <DropdownMenuItem onClick={() => onSnooze(null)}>
              <X className="h-4 w-4" /> Remove snooze
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Custom snooze — compact full-bleed card: calendar, time strip, actions */}
      <Dialog open={customOpen} onOpenChange={setCustomOpen}>
        <DialogContent className="w-auto max-w-[320px] gap-0 overflow-hidden p-0">
          <DialogHeader className="space-y-0.5 px-4 pb-2 pt-4">
            <DialogTitle className="flex items-center gap-2 text-[15px]">
              <CalendarClock className="h-4 w-4 text-[#00a884]" /> Snooze until…
            </DialogTitle>
            <DialogDescription className="text-xs">
              Comes back at this time, or when the customer replies.
            </DialogDescription>
          </DialogHeader>

          <Calendar
            mode="single"
            selected={customDay}
            onSelect={setCustomDay}
            disabled={{ before: new Date() }}
            className="mx-auto"
            autoFocus
          />

          {/* time strip */}
          <div className="space-y-2 border-t px-4 py-3 dark:border-[#222d34]">
            <div className="flex items-center justify-center gap-1">
              {QUICK_TIMES.map((t) => (
                <button
                  key={t}
                  onClick={() => setCustomTime(t)}
                  className={`rounded-full px-2 py-1 text-[11px] font-medium tabular-nums transition ${customTime === t ? "bg-[#00a884]/15 text-[#008069] dark:bg-[#0a332c] dark:text-[#25d366]" : "text-muted-foreground hover:bg-black/5 dark:hover:bg-white/10"}`}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-center gap-1.5">
              <TimePartSelect
                value={customTime.split(":")[0] || "09"}
                options={HOURS}
                onChange={(h) => setCustomTime(`${h}:${customTime.split(":")[1] || "00"}`)}
              />
              <span className="text-sm font-semibold text-muted-foreground">:</span>
              <TimePartSelect
                value={customTime.split(":")[1] || "00"}
                options={MINUTES}
                onChange={(m) => setCustomTime(`${customTime.split(":")[0] || "09"}:${m}`)}
              />
            </div>
            <p
              className={`text-center text-[11px] font-medium ${customValid ? "text-[#008069] dark:text-[#25d366]" : "text-red-500"}`}
            >
              {customWhen
                ? customValid
                  ? `Comes back ${customWhen.toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}`
                  : "That time is already past."
                : "Pick a day above."}
            </p>
          </div>

          {/* actions — side-by-side, full width */}
          <div className="grid grid-cols-2 gap-2 border-t p-3 dark:border-[#222d34]">
            <Button variant="outline" onClick={() => setCustomOpen(false)} className="h-9">
              Cancel
            </Button>
            <Button
              disabled={!customValid}
              onClick={() => {
                onSnoozeUntil(customWhen!.toISOString());
                setCustomOpen(false);
              }}
              className="h-9 gap-1.5 bg-[#00a884] hover:bg-[#008f72]"
            >
              <AlarmClock className="h-4 w-4" /> Snooze
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <button
        onClick={onToggleAi}
        disabled={aiBusy || blocked || aiGlobalOff}
        title={
          aiGlobalOff
            ? "AI auto-reply is forced OFF globally in Admin dashboard"
            : aiEnabled
              ? "AI replying — tap OFF"
              : "AI off — tap ON"
        }
        className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${aiEnabled && !blocked && !aiGlobalOff ? "bg-[#00a884]/15 text-[#008069] hover:bg-[#00a884]/25 dark:text-[#25d366]" : "bg-zinc-200 text-zinc-500 dark:bg-zinc-700 dark:text-zinc-300"}`}
      >
        {aiBusy ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : aiEnabled && !blocked && !aiGlobalOff ? (
          <Bot className="h-4 w-4" />
        ) : (
          <Power className="h-4 w-4" />
        )}
        <span className="hidden sm:inline">
          {aiGlobalOff ? "AI OFF (Global)" : `AI ${aiEnabled && !blocked ? "ON" : "OFF"}`}
        </span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger className="rounded-full p-2 hover:bg-black/5" aria-label="Chat menu">
          <MoreVertical className="h-5 w-5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuItem onClick={onOpenSearch}>
            <Search className="h-4 w-4" /> Search in chat
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onOpenMedia}>
            <Images className="h-4 w-4" /> Media & links
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onEditName}>
            <Pencil className="h-4 w-4" /> Edit name
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onOpenLabels}>
            <Tag className="h-4 w-4" /> Labels
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onToggleMute}>
            {muted ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
            {muted ? "Unmute notifications" : "Mute notifications"}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onExport}>
            <Download className="h-4 w-4" /> Export chat
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={onToggleBlock}
            className={blocked ? "text-[#00a884]" : "text-orange-600"}
          >
            {blocked ? (
              <>
                <ShieldCheck className="h-4 w-4" /> Unblock contact
              </>
            ) : (
              <>
                <Ban className="h-4 w-4" /> Block contact
              </>
            )}
          </DropdownMenuItem>
          {canClearChat && (
            <DropdownMenuItem onClick={onClearChat} className="text-red-600">
              <Trash2 className="h-4 w-4" /> Clear chat
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
