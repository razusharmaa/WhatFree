"use client";

// Message rendering for the conversation pane: clickable links, WhatsApp-style
// link-preview cards, delivery ticks, and the chat bubble itself (with the
// long-press / swipe gestures real WhatsApp uses).
import * as React from "react";
import {
  Reply,
  Forward,
  Check,
  CheckCheck,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Bot,
  FileText,
  Download,
  Loader2,
  RotateCcw,
  X,
} from "lucide-react";
import { VoicePlayer } from "@/components/inbox/voice-player";
import { URL_RE, firstUrl } from "@/lib/format";
import type { Msg, MsgAction } from "./types";

/** Resolve a message's image URL — a hosted URL, or our media proxy for a Meta media id. */
export function imgSrc(m: Msg): string {
  return m.imageUrl || (m.mediaId ? `/api/media/${m.mediaId}` : "");
}

/** Render text with any URLs turned into clickable links. */
function Linkify({ text }: { text: string }) {
  const parts = text.split(URL_RE);
  return (
    <>
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a
            key={i}
            href={p}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="break-all text-[#027eb5] underline dark:text-[#53bdeb]"
          >
            {p}
          </a>
        ) : (
          <React.Fragment key={i}>{p}</React.Fragment>
        ),
      )}
    </>
  );
}

type Og = { title: string; description: string; image: string; host: string };
// Per-URL preview cache so re-renders and re-opens don't re-fetch Open Graph data.
const ogCache = new Map<string, Og | null>();

/** WhatsApp-style link-preview card fetched from /api/link-preview (cached, best-effort). */
function LinkPreview({ url }: { url: string }) {
  const [og, setOg] = React.useState<Og | null | undefined>(ogCache.get(url));
  React.useEffect(() => {
    if (og !== undefined) return;
    let live = true;
    fetch(`/api/link-preview?url=${encodeURIComponent(url)}`)
      .then((r) => r.json())
      .then((d) => {
        const v = d?.title || d?.image ? d : null;
        ogCache.set(url, v);
        if (live) setOg(v);
      })
      .catch(() => {
        ogCache.set(url, null);
        if (live) setOg(null);
      });
    return () => {
      live = false;
    };
  }, [url, og]);
  if (!og) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      className="mb-1 block overflow-hidden rounded-lg bg-black/5 no-underline dark:bg-white/10"
    >
      {og.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={og.image} alt="" className="max-h-40 w-full object-cover" loading="lazy" />
      )}
      <div className="px-2 py-1.5">
        {og.title && (
          <p className="line-clamp-2 text-[13px] font-medium leading-snug">{og.title}</p>
        )}
        {og.description && (
          <p className="line-clamp-2 text-[11.5px] text-muted-foreground">{og.description}</p>
        )}
        <p className="text-[11px] text-muted-foreground/80">{og.host}</p>
      </div>
    </a>
  );
}

/** WhatsApp-style delivery ticks: spinner sending, ✓ sent, ✓✓ delivered, blue ✓✓ read, red ! failed. */
export function Ticks({ m }: { m: Msg }) {
  if (m.status === "sending") {
    return (
      <Loader2
        aria-label="Sending"
        className="ml-0.5 inline h-3 w-3 animate-spin text-muted-foreground/80"
      />
    );
  }
  if (m.status === "failed") {
    return <AlertCircle key="failed" className="tick-pop inline h-3.5 w-3.5 text-red-500" />;
  }
  if (m.status === "read") {
    return <CheckCheck key="read" className="tick-read-pop inline h-3.5 w-3.5 text-[#53bdeb]" />;
  }
  if (m.status === "delivered") {
    return (
      <CheckCheck key="delivered" className="tick-pop inline h-3.5 w-3.5 text-muted-foreground" />
    );
  }
  return <Check key="sent" className="tick-pop inline h-3.5 w-3.5 text-muted-foreground" />;
}

/**
 * One chat bubble. Gestures: long-press / right-click = action menu,
 * swipe left = forward, swipe right = reply (like real WhatsApp).
 */
export function MessageBubble({
  m,
  out,
  senderName,
  onAction,
  onPreview,
  deleting,
  selectMode,
  isSelected,
  onToggle,
  firstOfGroup,
  animate,
  flash,
  onRetry,
  onDismiss,
}: {
  m: Msg;
  out: boolean;
  senderName: React.ReactNode;
  onAction: (a: MsgAction, m: Msg) => void;
  onPreview: (src: string) => void;
  deleting?: boolean;
  selectMode?: boolean;
  isSelected?: boolean;
  onToggle?: (m: Msg) => void;
  firstOfGroup?: boolean;
  animate?: boolean;
  flash?: boolean; // search-jump highlight
  onRetry?: (m: Msg) => void;
  onDismiss?: (m: Msg) => void;
}) {
  const [dx, setDx] = React.useState(0);
  const touch = React.useRef<{
    x: number;
    y: number;
    horizontal: boolean | null;
    timer: ReturnType<typeof setTimeout> | null;
  }>({ x: 0, y: 0, horizontal: null, timer: null });
  const src = m.type === "image" || m.type === "sticker" ? imgSrc(m) : "";
  const linkUrl = m.type === "text" ? firstUrl(m.text) : "";
  const fileUrl =
    (m.type === "document" || m.type === "audio" || m.type === "video") && m.mediaId
      ? `/api/media/${m.mediaId}`
      : "";

  // Private team note (#4): a distinct amber card, clearly not a WhatsApp
  // message. Right-click / long-press still opens the action menu (copy/delete);
  // no swipe gestures, no ticks, never previewed as a customer-facing bubble.
  if (m.type === "note") {
    return (
      <div
        id={`msg-${m.id}`}
        onClick={selectMode ? () => onToggle?.(m) : undefined}
        className={`${animate ? "msg-in" : ""} ${flash ? "msg-flash" : ""} mt-2 flex justify-center ${selectMode ? "cursor-pointer" : ""} transition-all duration-200 ${deleting ? "scale-90 opacity-0" : ""}`}
      >
        <div
          onContextMenu={(e) => {
            e.preventDefault();
            if (!selectMode) onAction("menu", m);
          }}
          onTouchStart={() => {
            touch.current.timer = setTimeout(() => {
              touch.current.timer = null;
              onAction("menu", m);
            }, 450);
          }}
          onTouchEnd={() => {
            if (touch.current.timer) {
              clearTimeout(touch.current.timer);
              touch.current.timer = null;
            }
          }}
          onTouchMove={() => {
            if (touch.current.timer) {
              clearTimeout(touch.current.timer);
              touch.current.timer = null;
            }
          }}
          className={`max-w-[85%] select-none rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2 shadow-sm dark:border-amber-500/30 dark:bg-amber-950/40 md:max-w-[65%] ${isSelected ? "ring-2 ring-[#00a884]/50" : ""}`}
        >
          <p className="mb-0.5 flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
            📝 Private note · {m.author || "team"}
          </p>
          <p className="whitespace-pre-wrap text-sm text-amber-900 wrap-anywhere dark:text-amber-100/90">
            {m.text}
          </p>
          <p className="mt-0.5 text-right text-[10px] text-amber-700/60 dark:text-amber-400/50">
            {new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} ·
            team only
          </p>
        </div>
      </div>
    );
  }

  const clearTimer = () => {
    if (touch.current.timer) {
      clearTimeout(touch.current.timer);
      touch.current.timer = null;
    }
  };
  const onTouchStart = (e: React.TouchEvent) => {
    if (selectMode) return;
    const t = e.touches[0];
    clearTimer();
    touch.current = {
      x: t.clientX,
      y: t.clientY,
      horizontal: null,
      timer: setTimeout(() => {
        touch.current.timer = null;
        onAction("menu", m);
      }, 450),
    };
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (selectMode) return;
    const t = e.touches[0];
    const ddx = t.clientX - touch.current.x,
      ddy = t.clientY - touch.current.y;
    if (Math.abs(ddx) > 10 || Math.abs(ddy) > 10) clearTimer();
    if (touch.current.horizontal === null && (Math.abs(ddx) > 12 || Math.abs(ddy) > 12))
      touch.current.horizontal = Math.abs(ddx) > Math.abs(ddy) * 1.4;
    if (touch.current.horizontal) setDx(Math.max(-96, Math.min(96, ddx)));
  };
  const onTouchEnd = () => {
    clearTimer();
    if (selectMode) return;
    if (dx <= -60) onAction("forward", m);
    else if (dx >= 60) onAction("reply", m);
    setDx(0);
    touch.current.horizontal = null;
  };

  return (
    <div
      id={`msg-${m.id}`}
      onClick={selectMode ? () => onToggle?.(m) : undefined}
      className={`${animate ? (out ? "msg-in-out" : "msg-in-in") : ""} ${flash ? "msg-flash" : ""} flex items-center ${out ? "justify-end" : "justify-start"} ${firstOfGroup ? "mt-2" : "mt-[2px]"} ${m.reaction ? "mb-3" : ""} ${selectMode ? "cursor-pointer rounded-lg" : ""} ${isSelected ? "bg-[#00a884]/15" : ""} transition-all duration-200 ${deleting ? "scale-90 opacity-0" : ""}`}
    >
      {selectMode && (
        <span className={`mr-2 shrink-0 ${out ? "order-first" : ""}`}>
          {isSelected ? (
            <CheckCircle2 className="h-5 w-5 text-[#00a884]" />
          ) : (
            <span className="block h-5 w-5 rounded-full border-2 border-muted-foreground/40" />
          )}
        </span>
      )}
      {/* swipe hint icons revealed behind the bubble */}
      {dx >= 30 && (
        <span className="mr-2 self-center text-[#00a884]">
          <Reply className="h-5 w-5" />
        </span>
      )}
      <div
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={() => {
          clearTimer();
          setDx(0);
          touch.current.horizontal = null;
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          if (!selectMode) onAction("menu", m);
        }}
        style={{
          transform: dx ? `translateX(${dx}px)` : undefined,
          transition: dx ? "none" : "transform 150ms ease-out",
          touchAction: "pan-y",
        }}
        className={`group relative min-w-0 max-w-[85%] select-none rounded-lg px-2 py-1.5 shadow-sm transition-opacity duration-200 md:max-w-[65%] lg:max-w-[540px] ${m.status === "sending" ? "opacity-90" : "opacity-100"} ${firstOfGroup ? (out ? "rounded-tr-none" : "rounded-tl-none") : ""} ${out ? "bg-[#d9fdd3] dark:bg-[#005c4b] dark:text-[#e9edef]" : "bg-white dark:bg-[#202c33] dark:text-[#e9edef]"}`}
      >
        {firstOfGroup && (
          <span
            aria-hidden
            className={`absolute top-0 ${out ? "-right-2 text-[#d9fdd3] dark:text-[#005c4b]" : "-left-2 text-white dark:text-[#202c33]"}`}
          >
            <svg viewBox="0 0 8 13" width="8" height="13">
              {out ? (
                <path
                  fill="currentColor"
                  d="M5.188,1H0v11.193l6.467-8.625C7.526,2.156,6.958,1,5.188,1z"
                />
              ) : (
                <path
                  fill="currentColor"
                  d="M1.533,3.568L8,12.193V1H2.812C1.042,1,0.474,2.156,1.533,3.568z"
                />
              )}
            </svg>
          </span>
        )}
        {!selectMode && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onAction("menu", m);
            }}
            aria-label="Message menu"
            className="absolute right-0.5 top-0.5 hidden rounded-full p-0.5 text-[#667781] opacity-0 transition-opacity group-hover:opacity-100 md:block dark:text-[#8696a0]"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        )}
        {firstOfGroup && (
          <span
            className={`mb-0.5 flex items-center gap-1 text-[11px] font-semibold ${out ? (m.by === "admin" ? "text-[#7c3aed] dark:text-violet-300" : "text-[#008069] dark:text-[#25d366]") : "text-[#3b82f6]"}`}
          >
            {out ? (
              m.by === "admin" ? (
                "You"
              ) : (
                <>
                  <Bot className="h-3 w-3" /> Flow Assistant
                </>
              )
            ) : (
              senderName
            )}
          </span>
        )}
        {m.forwarded && (
          <span className="mb-0.5 flex items-center gap-1 text-[11px] italic text-muted-foreground">
            <Forward className="h-3 w-3" /> Forwarded
          </span>
        )}
        {m.replyPreview && (
          <div className="mb-1 min-w-0 rounded border-l-4 border-[#00a884] bg-black/5 px-2 py-1 text-xs text-muted-foreground wrap-anywhere dark:bg-white/10">
            {m.replyPreview}
          </div>
        )}
        {src && m.type === "image" && (
          // WhatsApp-Web-sized image: ~330px wide, tall shots capped at ~440px
          // and cropped (object-cover), shrinking gracefully on small screens.
          <div className="relative mb-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt="attachment"
              onClick={() => onPreview(src)}
              className={`h-auto max-h-[440px] w-[330px] max-w-full cursor-pointer rounded-md object-cover transition ${m.status === "sending" ? "brightness-75" : ""}`}
              loading="lazy"
            />
            {m.status === "sending" && (
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white shadow-lg backdrop-blur-xs">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </span>
              </span>
            )}
          </div>
        )}
        {src && m.type === "sticker" && (
          // Stickers render small and uncropped, like WhatsApp.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="sticker" className="h-32 w-32 object-contain" loading="lazy" />
        )}
        {/* Video: streams from the media proxy; a corner button forces a real download */}
        {m.type === "video" && fileUrl && (
          <div className="group relative mb-1 w-[330px] max-w-full">
            <video
              controls
              preload="metadata"
              src={fileUrl}
              className="max-h-[440px] w-full rounded-md bg-black/20"
            />
            <a
              href={`${fileUrl}?dl=1`}
              download={m.filename || "video"}
              title="Download"
              aria-label="Download video"
              className="absolute right-2 top-2 rounded-full bg-black/55 p-1.5 text-white opacity-0 transition hover:bg-black/75 focus-visible:opacity-100 group-hover:opacity-100"
            >
              <Download className="h-3.5 w-3.5" />
            </a>
          </div>
        )}
        {/* Optimistic uploading document/audio placeholder while uploading to Meta */}
        {(m.type === "document" || m.type === "audio") && !fileUrl && (
          <div className="mb-1 flex w-64 max-w-full items-center gap-2.5 rounded-lg bg-black/5 p-2.5 dark:bg-white/8">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]">
              {m.status === "sending" ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <FileText className="h-5 w-5" />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">
                {m.filename || (m.type === "audio" ? "Voice / Audio" : "Document")}
              </span>
              <span className="block text-[11px] text-muted-foreground">
                {m.status === "sending" ? "Uploading…" : m.text}
              </span>
            </span>
          </div>
        )}
        {/* Document: WhatsApp-style file card — click opens a preview tab, the
            Download button forces a real save-to-device (Content-Disposition:
            attachment via ?dl=1) since the files live on Meta's servers, not ours. */}
        {m.type === "document" && fileUrl && (
          <div className="mb-1 flex w-70 max-w-full items-center gap-2.5 rounded-lg bg-black/5 p-2.5 dark:bg-white/8">
            <a
              href={fileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg transition hover:opacity-80"
              title="Open"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]">
                <FileText className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">
                  {m.filename || "Document"}
                </span>
                {m.fileSize > 0 && (
                  <span className="block text-[11px] text-muted-foreground">
                    {m.fileSize < 1024 * 1024
                      ? `${Math.max(1, Math.round(m.fileSize / 1024))} KB`
                      : `${(m.fileSize / 1024 / 1024).toFixed(1)} MB`}
                  </span>
                )}
              </span>
            </a>
            <a
              href={`${fileUrl}?dl=1`}
              download={m.filename || "file"}
              onClick={(e) => e.stopPropagation()}
              title="Download"
              aria-label="Download document"
              className="shrink-0 rounded-full p-2 text-muted-foreground transition hover:bg-black/10 hover:text-foreground active:scale-90 dark:hover:bg-white/15"
            >
              <Download className="h-4 w-4" />
            </a>
          </div>
        )}
        {/* Audio / voice message: WhatsApp-style player streaming from the media proxy */}
        {m.type === "audio" && fileUrl && <VoicePlayer src={fileUrl} />}
        {/* Quick-reply buttons this message carried (#27) — display-only, like WhatsApp */}
        {m.buttons && m.buttons.length > 0 && (
          <span className="mb-1 mt-0.5 flex flex-wrap gap-1.5 px-1">
            {m.buttons.map((b, i) => (
              <span
                key={i}
                className="rounded-full border border-[#00a884]/40 px-2.5 py-1 text-xs font-medium text-[#008069] dark:text-[#25d366]"
              >
                {b}
              </span>
            ))}
          </span>
        )}
        {linkUrl && <LinkPreview url={linkUrl} />}
        {(m.type === "text" ||
          m.type === "other" ||
          (m.type === "image" && m.text && m.text !== "📷 Photo") ||
          (m.type === "video" && m.text && m.text !== "🎥 Video")) && (
          <span className="wrap-anywhere whitespace-pre-wrap px-1 text-[16px] leading-[1.35] tracking-[-0.01em] wrap-anywhere md:text-[14.5px] md:leading-[1.4]">
            <Linkify text={m.text} />
          </span>
        )}
        <span className="ml-2 inline-flex translate-y-1 items-center gap-0.5 px-1 text-[10px] text-muted-foreground">
          {new Date(m.createdAt).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })}
          {out && <Ticks m={m} />}
        </span>
        {out && m.status === "failed" && (
          <div className="mt-1 flex flex-wrap items-center gap-2 px-1 text-[11px] text-red-500">
            <span className="wrap-anywhere">
              Not delivered{m.statusError ? ` — ${m.statusError}` : ""}
            </span>
            {onRetry && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRetry(m);
                }}
                className="inline-flex items-center gap-1 rounded-full bg-red-500/12 px-2 py-0.5 font-semibold text-red-600 transition hover:bg-red-500/20 active:scale-95 dark:text-red-400"
              >
                <RotateCcw className="h-3 w-3" /> Retry
              </button>
            )}
            {onDismiss && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDismiss(m);
                }}
                aria-label="Dismiss failed message"
                className="rounded-full p-0.5 text-muted-foreground hover:bg-black/10 dark:hover:bg-white/10"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        )}
        {m.reaction && (
          <span
            className={`wa-react-pop absolute -bottom-3 ${out ? "right-1" : "left-1"} rounded-full border border-black/10 bg-white px-1.5 py-0.5 text-[13px] leading-none shadow-sm dark:border-white/10 dark:bg-[#233138]`}
          >
            {m.reaction}
          </span>
        )}
      </div>
      {dx <= -30 && (
        <span className="ml-2 self-center text-[#00a884]">
          <Forward className="h-5 w-5" />
        </span>
      )}
    </div>
  );
}
