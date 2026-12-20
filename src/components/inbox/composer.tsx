"use client";

// Message composer: the "/" template quick-pick popup, the reply-to bar, the
// image-attach button, the text input (Enter to send), and the send button.
// Also hosts the private-note mode (#4): a toggle that turns the composer
// yellow and saves an internal note instead of sending to WhatsApp.
// Owns only its own file-input ref; all other state comes from the shell.
import * as React from "react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  ImageIcon,
  Zap,
  Reply,
  X,
  Loader2,
  Send,
  CornerDownLeft,
  StickyNote,
  Plus,
  FileText,
  Headphones,
  Mic,
  Trash2,
  Sparkles,
  Languages,
  Wand2,
  Clock,
  Package,
  CalendarClock,
} from "lucide-react";
import { blobToMp3 } from "@/lib/audio";
import type { Msg, Tpl } from "@/components/inbox/types";

// Broad but safe set of document types WhatsApp accepts.
const DOC_ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.rar";

export function Composer({
  draft,
  onDraft,
  onSend,
  sending,
  blocked,
  aiEnabled,
  noteMode,
  onToggleNoteMode,
  onSendNote,
  onTyped,
  replyTo,
  onCancelReply,
  slashActive,
  slashMatches,
  onPickTemplate,
  onPickImage,
  onPickDocument,
  onPickAudio,
  copilotEnabled,
  translateEnabled,
  translateLanguage,
  aiBusy,
  onSuggest,
  onRewrite,
  scheduledCount,
  onOpenSchedule,
  onOpenProducts,
  onSendBooking,
}: {
  draft: string;
  onDraft: (v: string) => void;
  onSend: () => void;
  sending: boolean;
  blocked: boolean;
  aiEnabled: boolean;
  noteMode: boolean;
  onToggleNoteMode: () => void;
  onSendNote: () => void;
  onTyped: () => void;
  replyTo: Msg | null;
  onCancelReply: () => void;
  slashActive: boolean;
  slashMatches: Tpl[];
  onPickTemplate: (t: Tpl) => void;
  onPickImage: (f: File) => void;
  onPickDocument: (f: File) => void;
  onPickAudio: (f: File) => void;
  // Service E — both independently toggle-able from Admin → AI provider;
  // the button itself only renders when at least one is on.
  copilotEnabled: boolean;
  translateEnabled: boolean;
  /** Operator's second language (Admin → AI provider). Blank hides that item. */
  translateLanguage?: string;
  aiBusy: boolean;
  onSuggest: () => void;
  onRewrite: (action: "translate_en" | "translate_local" | "formal" | "casual" | "fix") => void;
  // Scheduled single messages (#40) — badge shows how many are waiting for this chat.
  scheduledCount: number;
  onOpenSchedule: () => void;
  // Commerce (#43): opens the product picker from the attach menu.
  // Undefined when the Commerce module is off — the entry is then hidden.
  onOpenProducts?: () => void;
  // Booking (#50): sends the service menu into this chat so the agent can start
  // a booking instead of waiting for the customer to type the trigger word.
  onSendBooking?: () => void;
}) {
  const fileRef = React.useRef<HTMLInputElement>(null);
  const docRef = React.useRef<HTMLInputElement>(null);
  const audioRef = React.useRef<HTMLInputElement>(null);
  const taRef = React.useRef<HTMLTextAreaElement>(null);
  const submit = noteMode ? onSendNote : onSend;

  // Shared onChange for the hidden pickers (clears value so re-picking the same file works).
  const picked = (handler: (f: File) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) handler(f);
    e.target.value = "";
  };

  // Auto-grow the textarea with its content (Shift+Enter = new line), capped at
  // ~7 lines, after which it scrolls — exactly like WhatsApp Web.
  React.useLayoutEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, 168)}px`;
  }, [draft]);

  // ---- Voice notes: record with the browser mic, send via the audio pipeline.
  // Prefers formats WhatsApp accepts (m4a on Chrome/Safari, ogg-opus on Firefox).
  const [rec, setRec] = React.useState(false);
  const [recSecs, setRecSecs] = React.useState(0);
  const recRef = React.useRef<{
    mr: MediaRecorder | null;
    chunks: Blob[];
    timer: ReturnType<typeof setInterval> | null;
    stream: MediaStream | null;
    discard: boolean;
  }>({ mr: null, chunks: [], timer: null, stream: null, discard: false });

  const pickRecMime = () => {
    const candidates = [
      "audio/mp4",
      "audio/ogg;codecs=opus",
      "audio/webm;codecs=opus",
      "audio/webm",
    ];
    return (
      candidates.find(
        (m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m),
      ) || ""
    );
  };

  // Mic problems open a proper dialog (not a toast) with the exact fix + retry.
  const [micHelp, setMicHelp] = React.useState<"" | "denied" | "nodevice" | "unsupported">("");

  const startRec = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicHelp("unsupported");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = pickRecMime();
      const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      recRef.current = { mr, chunks: [], timer: null, stream, discard: false };
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) recRef.current.chunks.push(e.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recRef.current.timer) clearInterval(recRef.current.timer);
        if (!recRef.current.discard && recRef.current.chunks.length > 0) {
          const type = mr.mimeType || "audio/webm";
          const blob = new Blob(recRef.current.chunks, { type });
          // Browsers record fragmented MP4/WebM, which WhatsApp's processor
          // rejects — transcode to plain MP3 (universally accepted). Only if
          // transcoding itself fails do we fall back to the raw recording.
          try {
            onPickAudio(await blobToMp3(blob));
          } catch {
            const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
            onPickAudio(new File([blob], `voice-note.${ext}`, { type }));
          }
        }
        setRec(false);
        setRecSecs(0);
      };
      mr.start(250);
      setRec(true);
      setRecSecs(0);
      recRef.current.timer = setInterval(() => setRecSecs((s) => s + 1), 1000);
    } catch (e) {
      const name = (e as DOMException)?.name || "";
      setMicHelp(
        name === "NotFoundError" || name === "OverconstrainedError" ? "nodevice" : "denied",
      );
    }
  };
  const stopRec = (discard: boolean) => {
    recRef.current.discard = discard;
    recRef.current.mr?.stop();
  };
  // Never leave the mic running if the component unmounts mid-recording.
  React.useEffect(
    () => () => {
      recRef.current.discard = true;
      recRef.current.mr?.stop();
      recRef.current.stream?.getTracks().forEach((t) => t.stop());
      if (recRef.current.timer) clearInterval(recRef.current.timer);
    },
    [],
  );

  const recClock = `${String(Math.floor(recSecs / 60)).padStart(1, "0")}:${String(recSecs % 60).padStart(2, "0")}`;

  return (
    <footer
      className={`relative shrink-0 border-t p-2 transition-colors md:p-3 ${noteMode ? "border-amber-300/60 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-950/30" : "bg-[#f0f2f5] dark:border-[#222d34] dark:bg-[#202c33]"}`}
    >
      {/* "/" template quick-pick (never in note mode — notes are free text).
          A floating card above the bar: image thumbnails, title + shortcut chip,
          message preview. Full-width on phones, comfortable fixed width on desktop. */}
      {!noteMode && slashActive && slashMatches.length > 0 && (
        <div className="wa-slide-up absolute bottom-full left-2 right-2 mb-2 overflow-hidden rounded-2xl border border-black/5 bg-white shadow-[0_12px_40px_rgba(0,0,0,0.18)] sm:left-3 sm:right-auto sm:w-[420px] dark:border-white/10 dark:bg-[#233138]">
          <p className="flex items-center gap-1.5 border-b border-black/5 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground dark:border-white/8">
            <Zap className="h-3 w-3 text-[#00a884]" /> Templates
            <span className="ml-auto font-normal normal-case tracking-normal">tap to insert</span>
          </p>
          <div className="max-h-[300px] overflow-y-auto p-1.5">
            {slashMatches.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  onPickTemplate(t);
                  if (t.type !== "image" || !t.imageUrl) {
                    requestAnimationFrame(() => {
                      const ta = taRef.current;
                      if (!ta) return;
                      ta.focus();
                      ta.setSelectionRange(ta.value.length, ta.value.length);
                    });
                  }
                }}
                className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition hover:bg-black/4 active:bg-black/8 dark:hover:bg-white/6 dark:active:bg-white/10"
              >
                {t.type === "image" && t.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={t.imageUrl}
                    alt=""
                    className="h-11 w-11 shrink-0 rounded-lg object-cover"
                    loading="lazy"
                  />
                ) : (
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#00a884]/12">
                    <Zap className="h-5 w-5 text-[#00a884]" />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{t.title || t.shortcut}</span>
                    <span className="shrink-0 rounded-full bg-[#00a884]/12 px-1.5 py-px text-[10px] font-semibold text-[#008069] dark:text-[#25d366]">
                      /{t.shortcut}
                    </span>
                  </span>
                  {t.text && (
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                      {t.text}
                    </span>
                  )}
                </span>
                <CornerDownLeft className="h-4 w-4 shrink-0 text-muted-foreground/40" />
              </button>
            ))}
          </div>
        </div>
      )}
      {replyTo && !noteMode && (
        <div className="wa-slide-up mb-2 flex items-center gap-2 rounded-lg border-l-4 border-[#00a884] bg-white px-3 py-1.5 text-xs dark:bg-[#2a3942]">
          <Reply className="h-3.5 w-3.5 shrink-0 text-[#00a884]" />
          <span className="min-w-0 flex-1 truncate text-muted-foreground">
            Replying to: {replyTo.text || "📷 Photo"}
          </span>
          <button
            onClick={onCancelReply}
            className="rounded-full p-1 hover:bg-black/5 dark:hover:bg-white/10"
            aria-label="Cancel reply"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={picked(onPickImage)} />
      <input
        ref={docRef}
        type="file"
        accept={DOC_ACCEPT}
        hidden
        onChange={picked(onPickDocument)}
      />
      <input ref={audioRef} type="file" accept="audio/*" hidden onChange={picked(onPickAudio)} />

      {/* One flat WhatsApp-Web-style bar: icons + growing textarea + send, all inside. */}
      <div
        className={`flex items-end gap-0.5 rounded-3xl px-1.5 py-1 ${noteMode ? "bg-amber-100/70 dark:bg-amber-900/30" : "bg-white dark:bg-[#2a3942]"}`}
      >
        {rec ? (
          /* Recording a voice note: discard · pulsing timer · stop-and-send */
          <div className="wa-slide-up flex h-11 flex-1 items-center gap-3 px-1">
            <button
              onClick={() => stopRec(true)}
              aria-label="Discard recording"
              title="Discard"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-red-500 transition hover:bg-red-500/10"
            >
              <Trash2 className="h-5 w-5" />
            </button>
            <span className="flex min-w-0 flex-1 items-center gap-2.5">
              <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-red-500" />
              <span className="text-sm font-medium tabular-nums">{recClock}</span>
              <span className="truncate text-sm text-muted-foreground">Recording voice note…</span>
            </span>
            <button
              onClick={() => stopRec(false)}
              aria-label="Send voice note"
              title="Send"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#00a884] text-white transition hover:bg-[#008f72]"
            >
              <Send className="h-5 w-5" />
            </button>
          </div>
        ) : (
          <>
            {/* "+" attach menu (hidden in note mode) */}
            {!noteMode && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  disabled={blocked}
                  aria-label="Attach"
                  title="Attach"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-black/5 active:scale-90 disabled:opacity-40 data-open:rotate-45 data-open:bg-black/5 dark:hover:bg-white/10 dark:data-open:bg-white/10"
                >
                  <Plus className="h-[22px] w-[22px] transition-transform" />
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="start"
                  side="top"
                  sideOffset={12}
                  className="min-w-52 p-1.5"
                >
                  <DropdownMenuItem onClick={() => docRef.current?.click()} className="gap-3 py-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-violet-500/15">
                      <FileText className="h-4 w-4 text-violet-500" />
                    </span>
                    Document
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => fileRef.current?.click()} className="gap-3 py-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-500/15">
                      <ImageIcon className="h-4 w-4 text-blue-500" />
                    </span>
                    Photos
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => audioRef.current?.click()}
                    className="gap-3 py-2"
                  >
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-orange-500/15">
                      <Headphones className="h-4 w-4 text-orange-500" />
                    </span>
                    Audio
                  </DropdownMenuItem>
                  {onOpenProducts && (
                    <DropdownMenuItem onClick={onOpenProducts} className="gap-3 py-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#00a884]/15">
                        <Package className="h-4 w-4 text-[#00a884]" />
                      </span>
                      Product
                    </DropdownMenuItem>
                  )}
                  {onSendBooking && (
                    <DropdownMenuItem onClick={onSendBooking} className="gap-3 py-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-500/15">
                        <CalendarClock className="h-4 w-4 text-blue-500" />
                      </span>
                      Booking
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {/* Private-note toggle (#4). While active it becomes an explicit ✕ cancel. */}
            <button
              onClick={onToggleNoteMode}
              title={noteMode ? "Cancel note (Esc)" : "Write a private note (team only)"}
              aria-label={noteMode ? "Cancel note" : "Write a private note"}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition active:scale-90 disabled:opacity-40 ${noteMode ? "text-amber-600 hover:bg-amber-500/15 dark:text-amber-400" : "text-muted-foreground hover:bg-black/5 dark:hover:bg-white/10"}`}
            >
              {noteMode ? <X className="h-5 w-5" /> : <StickyNote className="h-5 w-5" />}
            </button>
            {/* AI menu (Service E) — only rendered when at least one AI feature is
            switched on in Admin → AI provider. Suggest works with an empty
            draft (drafts FROM the conversation); rewrite needs existing text. */}
            {!noteMode && (copilotEnabled || translateEnabled) && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  disabled={sending || aiBusy || blocked}
                  aria-label="AI assist"
                  title="AI assist"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-black/5 disabled:opacity-40 dark:hover:bg-white/10"
                >
                  {aiBusy ? (
                    <Loader2 className="h-4.5 w-4.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-4.5 w-4.5" />
                  )}
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="start"
                  side="top"
                  sideOffset={12}
                  className="min-w-56 p-1.5"
                >
                  {copilotEnabled && (
                    <DropdownMenuItem onClick={onSuggest} className="gap-3 py-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#00a884]/15">
                        <Wand2 className="h-4 w-4 text-[#00a884]" />
                      </span>
                      Suggest a reply
                    </DropdownMenuItem>
                  )}
                  {translateEnabled && (
                    <>
                      <DropdownMenuItem
                        onClick={() => onRewrite("translate_en")}
                        disabled={!draft.trim()}
                        className="gap-3 py-2"
                      >
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-500/15">
                          <Languages className="h-4 w-4 text-blue-500" />
                        </span>
                        Translate to English
                      </DropdownMenuItem>
                      {/* Only when the operator has named a second language. */}
                      {!!translateLanguage && (
                        <DropdownMenuItem
                          onClick={() => onRewrite("translate_local")}
                          disabled={!draft.trim()}
                          className="gap-3 py-2"
                        >
                          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-500/15">
                            <Languages className="h-4 w-4 text-blue-500" />
                          </span>
                          Translate to {translateLanguage}
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem
                        onClick={() => onRewrite("formal")}
                        disabled={!draft.trim()}
                        className="gap-3 py-2"
                      >
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-violet-500/15">
                          <Wand2 className="h-4 w-4 text-violet-500" />
                        </span>
                        Make it formal
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => onRewrite("fix")}
                        disabled={!draft.trim()}
                        className="gap-3 py-2"
                      >
                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-violet-500/15">
                          <Wand2 className="h-4 w-4 text-violet-500" />
                        </span>
                        Fix grammar
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {/* Schedule a message for later (#40) — badge shows how many are waiting. */}
            {!noteMode && (
              <button
                onClick={onOpenSchedule}
                disabled={blocked}
                title={
                  scheduledCount > 0
                    ? `${scheduledCount} scheduled message${scheduledCount === 1 ? "" : "s"}`
                    : "Schedule a message"
                }
                aria-label="Schedule a message"
                className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-black/5 disabled:opacity-40 dark:hover:bg-white/10"
              >
                <Clock className="h-4.5 w-4.5" />
                {scheduledCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#00a884] px-1 text-[9px] font-bold text-white">
                    {scheduledCount}
                  </span>
                )}
              </button>
            )}
            {/* Auto-growing textarea: Enter sends, Shift+Enter makes a new line. */}
            <textarea
              ref={taRef}
              rows={1}
              placeholder={
                noteMode
                  ? "Private note — team only"
                  : blocked
                    ? "Contact blocked"
                    : "Type a message"
              }
              value={draft}
              disabled={blocked && !noteMode}
              onChange={(e) => {
                onDraft(e.target.value);
                onTyped();
              }}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing &&
                  !e.repeat &&
                  (noteMode || !slashActive)
                ) {
                  e.preventDefault();
                  submit();
                }
                if (e.key === "Escape" && noteMode) onToggleNoteMode(); // quick exit
              }}
              className="max-h-[168px] min-w-0 flex-1 resize-none self-center overflow-y-auto border-0 bg-transparent px-2 py-2.5 text-[15px] leading-[1.4] outline-none placeholder:text-muted-foreground disabled:opacity-60"
            />
            {/* Empty + normal mode → mic (record a voice note); otherwise → send.
                Uses WhatsApp's spring rotate+scale morph between Mic and Send,
                and never blocks rapid-fire messaging while background sends finish. */}
            {!noteMode && !draft.trim() && !blocked ? (
              <button
                key="mic-btn"
                onClick={startRec}
                aria-label="Record voice note"
                title="Record a voice note"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-black/5 active:scale-90 dark:hover:bg-white/10"
              >
                <Mic className="wa-morph-btn h-5 w-5" />
              </button>
            ) : (
              <button
                key={noteMode ? "note-btn" : "send-btn"}
                onClick={submit}
                disabled={!draft.trim() || (blocked && !noteMode)}
                aria-label={noteMode ? "Save note" : "Send"}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white transition active:scale-90 disabled:opacity-40 ${noteMode ? "bg-amber-500 hover:bg-amber-600" : "bg-[#00a884] hover:bg-[#008f72]"}`}
              >
                {noteMode ? (
                  <StickyNote className="wa-morph-btn h-5 w-5" />
                ) : (
                  <Send className="wa-morph-btn h-5 w-5" />
                )}
              </button>
            )}
          </>
        )}
      </div>

      {/* Microphone help — shadcn dialog with the exact fix for each failure */}
      <Dialog
        open={!!micHelp}
        onOpenChange={(o) => {
          if (!o) setMicHelp("");
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-red-500/15">
                <Mic className="h-4 w-4 text-red-500" />
              </span>
              Microphone access needed
            </DialogTitle>
            <DialogDescription>
              {micHelp === "denied" &&
                "The browser blocked the microphone. Click the lock (or mic) icon in the address bar, set Microphone to Allow for this site, then try again."}
              {micHelp === "nodevice" &&
                "No microphone was found. Plug in or enable a mic, then try again."}
              {micHelp === "unsupported" &&
                "This browser can't record audio. Use a recent Chrome, Edge, Safari or Firefox over HTTPS (or localhost)."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMicHelp("")}>
              Close
            </Button>
            {micHelp !== "unsupported" && (
              <Button
                onClick={() => {
                  setMicHelp("");
                  startRec();
                }}
                className="gap-1.5 bg-[#00a884] hover:bg-[#008f72]"
              >
                <Mic className="h-4 w-4" /> Try again
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </footer>
  );
}
