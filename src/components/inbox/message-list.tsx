"use client";

// The scrolling message area of the open conversation: a "load earlier" button,
// a loading skeleton, messages grouped by day (with grouped bubbles), and the
// bot "typing…" indicator. Presentational — data + handlers come from the shell.
import * as React from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { ChevronDown, Loader2 } from "lucide-react";
import { dayLabel } from "@/lib/format";
import { MessageBubble } from "@/components/inbox/message-bubble";
import type { Msg, MsgAction } from "@/components/inbox/types";

const SKELETON_ROWS = [
  "h-12 w-44",
  "h-16 w-60 self-end",
  "h-9 w-36",
  "h-12 w-52 self-end",
  "h-9 w-40",
  "h-20 w-64 self-end",
  "h-12 w-48",
];

export function MessageList({
  messages,
  msgsLoading,
  hasMore,
  loadingOlder,
  onLoadOlder,
  senderName,
  onMsgAction,
  onPreview,
  deletingIds,
  selectMode,
  selected,
  onToggleSelect,
  initialIds,
  aiEnabled,
  blocked,
  chatKey,
  flashId,
  onRetryMsg,
  onDismissMsg,
}: {
  messages: Msg[];
  msgsLoading: boolean;
  hasMore: boolean;
  loadingOlder: boolean;
  onLoadOlder: () => void;
  senderName: string;
  onMsgAction: (a: MsgAction, m: Msg) => void;
  onPreview: (src: string) => void;
  deletingIds: Set<string>;
  selectMode: boolean;
  selected: Set<string>;
  onToggleSelect: (m: Msg) => void;
  initialIds: Set<string>;
  aiEnabled: boolean;
  blocked: boolean;
  chatKey: string; // the open conversation's phone — resets the scroll pin
  flashId: string | null; // search-jump highlight target
  onRetryMsg?: (m: Msg) => void;
  onDismissMsg?: (m: Msg) => void;
}) {
  const last = messages[messages.length - 1];
  const botTyping =
    !!last &&
    last.direction === "in" &&
    aiEnabled &&
    !blocked &&
    Date.now() - new Date(last.createdAt).getTime() < 30000;

  // ---- Pin-to-bottom scrolling -------------------------------------------
  // A chat must OPEN at the last message with no visible sweep, and STAY there
  // while late-loading content (images, voice players, link previews) grows the
  // list — the old one-shot smooth scroll animated through history and still
  // landed short. A ResizeObserver re-pins instantly on every content-height
  // change while the user is at (or near) the bottom; scrolling up unpins.
  const rootRef = React.useRef<HTMLDivElement>(null);
  const contentRef = React.useRef<HTMLDivElement>(null);
  const stickRef = React.useRef(true);
  const [showJumpDown, setShowJumpDown] = React.useState(false);
  const viewport = () =>
    rootRef.current?.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]') || null;

  // Chat switched: pin again and jump straight to the end before paint.
  React.useLayoutEffect(() => {
    stickRef.current = true;
    const v = viewport();
    if (v) v.scrollTop = v.scrollHeight;
  }, [chatKey]);

  // The user controls the pin: near the bottom = stuck, scrolled up = released.
  React.useEffect(() => {
    const v = viewport();
    if (!v) return;
    const onScroll = () => {
      const gap = v.scrollHeight - v.scrollTop - v.clientHeight;
      stickRef.current = gap < 120;
      setShowJumpDown(gap > 220);
    };
    onScroll();
    v.addEventListener("scroll", onScroll, { passive: true });
    return () => v.removeEventListener("scroll", onScroll);
  }, [chatKey]);

  const scrollToBottom = () => {
    const v = viewport();
    if (!v) return;
    stickRef.current = true;
    setShowJumpDown(false);
    v.scrollTo({ top: v.scrollHeight, behavior: "smooth" });
  };

  // Content grew (new message, image finished loading…) → instantly re-pin.
  React.useEffect(() => {
    const v = viewport();
    const c = contentRef.current;
    if (!v || !c) return;
    const ro = new ResizeObserver(() => {
      if (stickRef.current) v.scrollTop = v.scrollHeight;
    });
    ro.observe(c);
    return () => ro.disconnect();
  }, [chatKey]);
  // ------------------------------------------------------------------------

  return (
    <div ref={rootRef} className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <ScrollArea className="wa-wallpaper h-full min-h-0 flex-1 overflow-hidden">
        <div ref={contentRef} className="flex w-full flex-col px-3 py-4 md:px-[5%] lg:px-[7%]">
          {hasMore && messages.length > 0 && (
            <button
              onClick={onLoadOlder}
              disabled={loadingOlder}
              aria-label="Load earlier messages"
              className="mx-auto mb-2 flex items-center gap-1.5 rounded-full bg-white/90 px-4 py-1.5 text-xs font-medium text-[#008069] shadow-sm transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00a884]/50 disabled:opacity-60 dark:bg-zinc-700 dark:text-[#25d366]"
            >
              {loadingOlder ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                "↑ Load earlier messages"
              )}
            </button>
          )}
          {msgsLoading && messages.length === 0
            ? SKELETON_ROWS.map((c, i) => (
                <Skeleton
                  key={i}
                  className={`mt-3 rounded-lg ${c} ${i % 2 ? "self-end rounded-tr-none bg-[#d9fdd3]/70 dark:bg-[#005c4b]/40" : "rounded-tl-none bg-white/80 dark:bg-[#202c33]/70"}`}
                />
              ))
            : messages.map((m, i) => {
                const prev = messages[i - 1];
                const showDay = i === 0 || dayLabel(m.createdAt) !== dayLabel(prev.createdAt);
                const firstOfGroup =
                  showDay || !prev || prev.direction !== m.direction || prev.by !== m.by;
                return (
                  <React.Fragment key={m.id}>
                    {showDay && (
                      <div className="my-3 self-center rounded-md bg-white/95 px-3 py-1 text-[12px] font-medium uppercase tracking-wide text-[#54656f] shadow-sm dark:bg-[#182229] dark:text-[#8696a0]">
                        {dayLabel(m.createdAt)}
                      </div>
                    )}
                    <MessageBubble
                      m={m}
                      out={m.direction === "out"}
                      senderName={senderName}
                      onAction={onMsgAction}
                      onPreview={onPreview}
                      deleting={deletingIds.has(m.id)}
                      selectMode={selectMode}
                      isSelected={selected.has(m.id)}
                      onToggle={onToggleSelect}
                      firstOfGroup={firstOfGroup}
                      animate={!initialIds.has(m.id)}
                      flash={flashId === m.id}
                      onRetry={m.id.startsWith("local-") ? onRetryMsg : undefined}
                      onDismiss={m.id.startsWith("local-") ? onDismissMsg : undefined}
                    />
                  </React.Fragment>
                );
              })}
          {botTyping && (
            <div className="msg-in mt-2 flex justify-end">
              <div className="relative rounded-lg rounded-tr-none bg-[#d9fdd3] px-4 py-3.5 shadow-sm dark:bg-[#005c4b]">
                <span
                  aria-hidden
                  className="absolute -right-2 top-0 text-[#d9fdd3] dark:text-[#005c4b]"
                >
                  <svg viewBox="0 0 8 13" width="8" height="13">
                    <path
                      fill="currentColor"
                      d="M5.188,1H0v11.193l6.467-8.625C7.526,2.156,6.958,1,5.188,1z"
                    />
                  </svg>
                </span>
                <span className="typing-dots">
                  <i />
                  <i />
                  <i />
                </span>
              </div>
            </div>
          )}
        </div>
      </ScrollArea>
      {showJumpDown && (
        <button
          type="button"
          onClick={scrollToBottom}
          aria-label="Scroll to latest message"
          title="Latest messages"
          className="wa-fab-in absolute bottom-4 right-4 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-black/8 bg-white text-[#54656f] shadow-md transition hover:bg-[#f5f6f6] active:scale-90 dark:border-white/10 dark:bg-[#202c33] dark:text-[#aebac1] dark:hover:bg-[#2a3942]"
        >
          <ChevronDown className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}
