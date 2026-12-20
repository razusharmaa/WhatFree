"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useThemeMode } from "@/lib/theme";
import { toast } from "sonner";
import { Ban, Settings2, ArrowRight, AlertTriangle, ExternalLink } from "lucide-react";
import { loadChatsCache, saveChatsCache, loadMsgsCache, saveMsgsCache } from "@/lib/chat-cache";
import { openWhatsAppBusiness, evaluateWhatsAppChargeRisk, type SendKind } from "@/lib/wa-pricing";
import {
  bumpChatPreview,
  createOptimisticMsg,
  mergeWithOutbox,
  nextClientId,
  pruneReconciledOutbox,
  type OutboxItem,
} from "@/lib/outbox";
import {
  subscribeDevicePush,
  unsubscribeDevicePush,
  syncDevicePush,
  isSoundEnabled,
  setSoundEnabled,
  unlockNotificationAudio,
  playNotificationSound,
  showLocalNotification,
  updateAppBadge,
} from "@/lib/notifications";
import { ChatSidebar } from "@/components/inbox/chat-sidebar";
import { ConversationHeader } from "@/components/inbox/conversation-header";
import { MessageList } from "@/components/inbox/message-list";
import { Composer } from "@/components/inbox/composer";
import type {
  Chat,
  Biz,
  AiCfg,
  Stats,
  MetaTpl,
  Campaign,
  Msg,
  Tpl,
  Hit,
  MsgAction,
  ChatStatus,
  ChatFilter,
  Teammate,
  Viewer,
  Label,
} from "@/components/inbox/types";
import {
  ManageLabelsDialog,
  ChatLabelsDialog,
  type LabelsInfo,
} from "@/components/inbox/dialogs/labels-dialog";
import { ScheduleDialog } from "@/components/inbox/dialogs/schedule-dialog";
import { ProductPickerDialog } from "@/components/inbox/dialogs/product-picker-dialog";
import type { ProductRow } from "@/components/commerce/product-types";
import { ContactDrawer } from "@/components/contacts/contact-drawer";
import {
  LogoutDialog,
  DeleteChatDialog,
  ConfirmDialog,
  ChargeWarningDialog,
  type ChargeWarningState,
} from "@/components/inbox/dialogs/confirm-dialogs";
import {
  MediaLinksDialog,
  EditNameDialog,
  NewChatDialog,
  ImagePreviewOverlay,
  ImageConfirmDialog,
} from "@/components/inbox/dialogs/misc-dialogs";
import { TemplatesDialog } from "@/components/inbox/dialogs/templates-dialog";
import { BroadcastDialog } from "@/components/inbox/dialogs/broadcast-dialog";
import { AiDialog } from "@/components/inbox/dialogs/ai-dialog";
import { BusinessToolsDialog, StatsDialog } from "@/components/inbox/dialogs/settings-dialogs";
import { NotificationCenterDialog } from "@/components/inbox/dialogs/notification-center-dialog";
import {
  MessageActionsDialog,
  ForwardDialog,
} from "@/components/inbox/dialogs/message-action-dialogs";
import { imgSrc } from "@/components/inbox/message-bubble";

/**
 * The inbox orchestrator — the single client component that owns all shared
 * conversation state (chat list, open chat, messages, selection, drafts, and
 * every dialog's open flag) and wires it to the WhatsApp `/api/*` backend.
 *
 * This file is now purely state + handlers + effects + wiring — it renders no
 * markup of its own. Every visual piece is its own presentational component:
 *   • <ChatSidebar>        — search, unread filter, chat list, account menu
 *   • <ConversationHeader> — contact identity / AI toggle / chat menu / select toolbar
 *   • <MessageList>        — day-grouped bubbles, load-earlier, typing indicator
 *   • <Composer>           — reply bar, "/" templates, image attach, input, send
 *   • <*Dialog> ×14        — one component each, under ./dialogs
 *
 * Message rendering lives in ./message-bubble, shared shapes in ./types, pure
 * formatters in @/lib/format, and the local cache in @/lib/chat-cache.
 */
export function Inbox() {
  const router = useRouter();
  // branding fetched at runtime (configurable from Settings, no rebuild)
  const [brand, setBrand] = React.useState({ appName: "WhatFree", businessNumber: "" });
  // true when WhatsApp/Cloudinary aren't configured yet → show the setup banner
  const [needsSetup, setNeedsSetup] = React.useState(false);
  const [setupDismissed, setSetupDismissed] = React.useState(false);
  // generic confirm prompt for destructive actions (template delete, campaign cancel)
  const [confirm, setConfirm] = React.useState<{
    title: string;
    message: string;
    confirmLabel?: string;
    destructive?: boolean;
    onConfirm: () => void;
  } | null>(null);
  // current user + role (drives what the menu shows)
  const [me, setMe] = React.useState({ username: "", name: "", role: "agent" });
  const isEditor = me.role === "editor" || me.role === "admin";
  const isAdmin = me.role === "admin";
  // Start empty so server and client render the same first paint (no hydration
  // mismatch); the cached list is loaded right after mount in the effect below.
  const [chats, setChats] = React.useState<Chat[]>([]);
  const [chatsLoaded, setChatsLoaded] = React.useState(false);
  const [active, setActive] = React.useState<string | null>(null);
  const [messages, setMessages] = React.useState<Msg[]>([]);
  const [msgsLoading, setMsgsLoading] = React.useState(false);
  const [hasMore, setHasMore] = React.useState(false);
  const [loadingOlder, setLoadingOlder] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [filter, setFilter] = React.useState<ChatFilter>("all");
  const [hits, setHits] = React.useState<Hit[]>([]);
  const [searching, setSearching] = React.useState(false);
  const [draft, setDraft] = React.useState("");
  // Synchronous draft mirror prevents same-frame double-Enter / double-click sends.
  const draftRef = React.useRef("");
  const updateDraft = React.useCallback((next: string | ((prev: string) => string)) => {
    setDraft((prev) => {
      const resolved = typeof next === "function" ? next(prev) : next;
      draftRef.current = resolved;
      return resolved;
    });
  }, []);
  const [sending] = React.useState(false);
  // Per-phone optimistic outbox: lets you hit Send (bubble pops in with spinner
  // at 0ms), press Back, and reply to another customer while delivery finishes.
  const [outbox, setOutbox] = React.useState<Record<string, OutboxItem[]>>({});
  const outboxRef = React.useRef<Record<string, OutboxItem[]>>({});
  React.useEffect(() => {
    outboxRef.current = outbox;
  }, [outbox]);
  const [preview, setPreview] = React.useState<string | null>(null);
  const [aiEnabled, setAiEnabled] = React.useState(true);
  // Global master switch (Admin → Overview / Features). False forces AI off across every chat.
  const [aiGlobalOn, setAiGlobalOn] = React.useState(true);
  // WhatsApp Cloud API charge warning guard (Admin → Overview / Features).
  const [chargeGuardOn, setChargeGuardOn] = React.useState(true);
  const [serviceQuota, setServiceQuota] = React.useState({ count: 0, billableSeen: false });
  const [activeLastInbound, setActiveLastInbound] = React.useState("");
  const [activeAdEntry, setActiveAdEntry] = React.useState("");
  const [windowNowMs, setWindowNowMs] = React.useState(0);
  const [chargeWarn, setChargeWarn] = React.useState<ChargeWarningState | null>(null);
  // Service E composer flags — the AI menu only renders when Admin → AI provider
  // has actually turned one of these on (and a key is set); off by default so a
  // fresh install shows nothing extra.
  const [copilotEnabled, setCopilotEnabled] = React.useState(false);
  // Commerce module switch (Admin → Features) — hides products/orders entirely.
  const [commerceOn, setCommerceOn] = React.useState(false);
  // True only when booking is on AND has a service to offer (#50).
  const [bookingOn, setBookingOn] = React.useState(false);
  const [translateEnabled, setTranslateEnabled] = React.useState(false);
  const [translateLanguage, setTranslateLanguage] = React.useState("");
  const [aiMenuBusy, setAiMenuBusy] = React.useState(false);
  const [aiBusy, setAiBusy] = React.useState(false);
  // Commerce (#43): product picker for the "+" attach menu.
  const [productPickerOpen, setProductPickerOpen] = React.useState(false);
  const [productSending, setProductSending] = React.useState(false);
  // Scheduled single messages (#40) — badge count for the open chat + the dialog toggle.
  const [scheduleOpen, setScheduleOpen] = React.useState(false);
  const [scheduledCount, setScheduledCount] = React.useState(0);
  const refreshScheduledCount = React.useCallback((phone: string) => {
    fetch(`/api/chats/${encodeURIComponent(phone)}/schedule`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        // Guard against a slow response landing after the user switched chats —
        // otherwise chat A's count could flash on chat B's clock badge.
        if (activeRef.current !== phone) return;
        setScheduledCount(Array.isArray(d?.scheduled) ? d.scheduled.length : 0);
      })
      .catch(() => {});
  }, []);
  const [blocked, setBlocked] = React.useState(false);
  const [pendingImg, setPendingImg] = React.useState<{
    file?: File;
    url: string;
    templateId?: string;
  } | null>(null);
  const [imgCaption, setImgCaption] = React.useState("");
  const [templates, setTemplates] = React.useState<Tpl[]>([]);
  const [tplOpen, setTplOpen] = React.useState(false);
  const [logoutOpen, setLogoutOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [notify, setNotify] = React.useState(false);
  const [notifyOpen, setNotifyOpen] = React.useState(false);
  const [soundOn, setSoundOn] = React.useState(true);
  const notifyRef = React.useRef(false);
  notifyRef.current = notify;
  const seenInboundRef = React.useRef<Set<string>>(new Set());
  // message actions
  const [replyTo, setReplyTo] = React.useState<Msg | null>(null);
  const [msgMenu, setMsgMenu] = React.useState<Msg | null>(null);
  const [forwardMsgs, setForwardMsgs] = React.useState<Msg[]>([]);
  const [fwdSearch, setFwdSearch] = React.useState("");
  const [fwdPhone, setFwdPhone] = React.useState("");
  const [fwdSending, setFwdSending] = React.useState(false);
  const [deletingIds, setDeletingIds] = React.useState<Set<string>>(new Set());
  // multi-select (like real WhatsApp: long-press -> Select -> tap more)
  const [selectMode, setSelectMode] = React.useState(false);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  // theme: owned by src/lib/theme (never touch the `dark` class directly here).
  const [themeMode, applyTheme] = useThemeMode();
  // chat tools (search-in-chat, media & links, edit name, mute)
  const [muted, setMuted] = React.useState(false);
  // team workflow (Service A): assignment / status / snooze for the open chat,
  // the assignable teammate pool, live viewers, and the composer note mode
  const [convAssigned, setConvAssigned] = React.useState("");
  const [convStatus, setConvStatus] = React.useState<ChatStatus>("open");
  const [convSnooze, setConvSnooze] = React.useState("");
  const [teammates, setTeammates] = React.useState<Teammate[]>([]);
  const [viewers, setViewers] = React.useState<Viewer[]>([]);
  const [noteMode, setNoteMode] = React.useState(false);
  const lastTypedRef = React.useRef(0); // for the presence "typing" flag
  // labels (#11): custom filter chips — shared (team) + private (per user)
  const [labelsList, setLabelsList] = React.useState<Label[]>([]);
  const [labelsInfo, setLabelsInfo] = React.useState<LabelsInfo>({
    colors: [],
    privateLimit: 5,
    canPublic: false,
  });
  const [manageLabelsOpen, setManageLabelsOpen] = React.useState(false);
  const [chatLabelsOpen, setChatLabelsOpen] = React.useState(false);
  // Which label chips are hidden from the sidebar (display preference, per device).
  const [hiddenLabels, setHiddenLabels] = React.useState<Set<string>>(new Set());
  // contact profile drawer (#9) for the open chat
  const [profileOpen, setProfileOpen] = React.useState(false);
  const [chatSearchOpen, setChatSearchOpen] = React.useState(false);
  const [chatSearchQ, setChatSearchQ] = React.useState("");
  const [chatSearchIdx, setChatSearchIdx] = React.useState(0); // position in the hit list (0 = newest)
  const [chatHitsTotal, setChatHitsTotal] = React.useState(0); // TOTAL matches in the DB (hits load 50/page)
  const [flashId, setFlashId] = React.useState<string | null>(null); // message being highlighted
  const [jumpLoading, setJumpLoading] = React.useState(false);
  const jumpBusyRef = React.useRef(false);
  const flashTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const messagesRef = React.useRef<Msg[]>([]);
  const [chatHits, setChatHits] = React.useState<Hit[]>([]);
  const [chatSearching, setChatSearching] = React.useState(false);
  const [mediaOpen, setMediaOpen] = React.useState(false);
  const [nameOpen, setNameOpen] = React.useState(false);
  const [nameDraft, setNameDraft] = React.useState("");
  // fingerprint toggle
  // broadcast campaigns
  const [bcOpen, setBcOpen] = React.useState(false);
  const [tpls, setTpls] = React.useState<MetaTpl[] | null>(null);
  const [tplErr, setTplErr] = React.useState("");
  const [selTpl, setSelTpl] = React.useState<MetaTpl | null>(null);
  const [varMode, setVarMode] = React.useState<"none" | "name" | "custom" | "attribute">("name");
  const [varText, setVarText] = React.useState("");
  const [recMode, setRecMode] = React.useState<"all" | "custom" | "label">("all");
  const [recText, setRecText] = React.useState("");
  const [recLabel, setRecLabel] = React.useState("");
  // scheduled broadcasts (#19)
  const [schedOn, setSchedOn] = React.useState(false);
  const [schedDay, setSchedDay] = React.useState<Date | undefined>(undefined);
  const [schedTime, setSchedTime] = React.useState("09:00");
  const [bcSending, setBcSending] = React.useState(false);
  const [campaigns, setCampaigns] = React.useState<Campaign[]>([]);
  // business tools + stats
  const [toolsOpen, setToolsOpen] = React.useState(false);
  const [biz, setBiz] = React.useState<Biz | null>(null);
  const [bizSaving, setBizSaving] = React.useState(false);
  // AI integration (n8n / custom webhook / off)
  const [aiOpen, setAiOpen] = React.useState(false);
  const [ai, setAi] = React.useState<AiCfg | null>(null);
  const [aiSaving, setAiSaving] = React.useState(false);
  const [aiTesting, setAiTesting] = React.useState(false);
  const [statsOpen, setStatsOpen] = React.useState(false);
  const [stats, setStats] = React.useState<Stats | null>(null);
  // new chat
  const [newChatOpen, setNewChatOpen] = React.useState(false);
  const [ncPhone, setNcPhone] = React.useState("");
  const [ncText, setNcText] = React.useState("");
  const [ncSending, setNcSending] = React.useState(false);
  // template form (also used for editing — tEditId set = edit mode)
  const [tShort, setTShort] = React.useState("");
  const [tTitle, setTTitle] = React.useState("");
  const [tText, setTText] = React.useState("");
  const [tFile, setTFile] = React.useState<File | null>(null);
  const [tSaving, setTSaving] = React.useState(false);
  const [tEditId, setTEditId] = React.useState<string | null>(null);

  const activeRef = React.useRef<string | null>(null);
  activeRef.current = active;
  // Messages present when a chat opens (or paged in) must NOT replay the
  // entrance animation — only genuinely new messages animate.
  const initialIdsRef = React.useRef<Set<string>>(new Set());
  // true when the open chat painted from cache (silent refresh, no skeleton)
  const hadCacheRef = React.useRef(false);

  const loadChats = React.useCallback(async () => {
    try {
      const res = await fetch("/api/chats");
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      const data = await res.json();
      // (notifications arrive via web push — see enableNotify — even when the app is closed)
      const next: Chat[] = data.chats || [];
      setChats(next);
      setWindowNowMs(Date.now());
      saveChatsCache(next);
    } catch {
      /* transient */
    } finally {
      setChatsLoaded(true);
    }
  }, [router]);

  // Loads only the latest page; polling merges any new messages by id (so the
  // whole history is never re-fetched, and older messages you scrolled to stay).
  const loadMessages = React.useCallback(async (phone: string, fresh = false) => {
    // skeleton only when there's nothing cached to show — cached chats refresh silently
    if (fresh && !hadCacheRef.current) setMsgsLoading(true);
    try {
      // typing=1 tells presence "this agent typed in the last few seconds"
      const typing = Date.now() - lastTypedRef.current < 5000 ? "1" : "0";
      const res = await fetch(`/api/chats/${encodeURIComponent(phone)}?typing=${typing}`);
      const data = await res.json();
      if (activeRef.current !== phone) return;
      setHasMore(!!data.hasMore);
      setViewers(Array.isArray(data.viewers) ? data.viewers : []);
      if (typeof data.lastInboundAt === "string") setActiveLastInbound(data.lastInboundAt);
      if (typeof data.adEntryAt === "string") setActiveAdEntry(data.adEntryAt);
      setWindowNowMs(Date.now());
      const incoming: Msg[] = data.messages || [];
      // Reconcile any optimistic outbox bubbles that have now landed on the server;
      // mark their real ids as already-seen so they never replay the entrance animation.
      setOutbox((prev) => {
        const phoneOutbox = prev[phone];
        if (!phoneOutbox || phoneOutbox.length === 0) return prev;
        const { remaining, pruned, matchedServerIds } = pruneReconciledOutbox(
          phoneOutbox,
          incoming,
        );
        if (pruned.length === 0) return prev;
        for (const id of matchedServerIds) initialIdsRef.current.add(id);
        for (const p of pruned) {
          if (p.serverId) initialIdsRef.current.add(p.serverId);
          if (p.localBlobUrl) URL.revokeObjectURL(p.localBlobUrl);
        }
        const next = { ...prev };
        if (remaining.length === 0) delete next[phone];
        else next[phone] = remaining;
        outboxRef.current = next;
        return next;
      });
      // when refreshing over a cache, keep the cached id-set so messages that
      // arrived while away still animate in (only new ids animate)
      if (fresh && !hadCacheRef.current) initialIdsRef.current = new Set(incoming.map((m) => m.id));
      setMessages((prev) => {
        if (fresh) return incoming;
        // Refresh fields of messages we already show (delivery ticks change after
        // send: sent -> delivered -> read), then append anything new.
        const byId = new Map(incoming.map((m) => [m.id, m]));
        const merged = prev.map((p) => (byId.has(p.id) ? { ...p, ...byId.get(p.id)! } : p));
        const have = new Set(prev.map((m) => m.id));
        for (const m of incoming) if (!have.has(m.id)) merged.push(m);
        return merged;
      });
    } catch {
      /* transient */
    } finally {
      if (fresh) setMsgsLoading(false);
    }
  }, []);

  // Paint cached messages BEFORE the first frame (stale-while-revalidate, like
  // real WhatsApp): cached chats open instantly, the network refresh is silent.
  React.useLayoutEffect(() => {
    if (!active) return;
    const cached = loadMsgsCache<Msg>(active);
    if (cached && cached.messages.length > 0) {
      hadCacheRef.current = true;
      initialIdsRef.current = new Set(cached.messages.map((m) => m.id));
      setMessages(cached.messages);
      setHasMore(!!cached.hasMore);
      setMsgsLoading(false);
    } else {
      hadCacheRef.current = false;
      setMessages([]);
    }
  }, [active]);

  // Write-through: whatever is on screen is cached (top 30 chats, LRU).
  React.useEffect(() => {
    if (!active || messages.length === 0) return;
    saveMsgsCache(active, messages, hasMore);
  }, [messages, hasMore, active]);

  const loadOlder = React.useCallback(async () => {
    if (!active || loadingOlder || messages.length === 0) return;
    setLoadingOlder(true);
    try {
      const before = messages[0].createdAt;
      const res = await fetch(
        `/api/chats/${encodeURIComponent(active)}?before=${encodeURIComponent(before)}`,
      );
      const data = await res.json();
      if (activeRef.current !== active) return;
      const ids = new Set(messages.map((m) => m.id));
      const older = (data.messages || []).filter((m: Msg) => !ids.has(m.id));
      older.forEach((m: Msg) => initialIdsRef.current.add(m.id));
      setHasMore(!!data.hasMore);
      setMessages((prev) => [...older, ...prev]);
    } catch {
      /* transient */
    } finally {
      setLoadingOlder(false);
    }
  }, [active, loadingOlder, messages]);

  const loadTemplates = React.useCallback(async () => {
    try {
      const d = await (await fetch("/api/templates")).json();
      setTemplates(d.items || []);
    } catch {
      /* ignore */
    }
  }, []);

  React.useEffect(() => {
    // Paint the cached sidebar immediately after mount (client-only — avoids the
    // server/client hydration mismatch that reading localStorage during render caused).
    const cached = loadChatsCache<Chat>();
    if (cached && cached.length) {
      setChats(cached);
      setChatsLoaded(true);
    }
    // Deep link from /contacts: /?chat=<phone> opens that conversation directly.
    const deepLink = new URLSearchParams(window.location.search).get("chat");
    if (deepLink) {
      setActive(deepLink.replace(/[^\d]/g, ""));
      window.history.replaceState({ inChat: true }, "", "/");
    }
    loadChats();
    loadTemplates();
    // teammate pool for the assignment dropdown (any role can assign)
    fetch("/api/users/assignable")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.users) setTeammates(d.users);
      })
      .catch(() => {});
    loadLabels();
    fetch("/api/app-info")
      .then((r) => r.json())
      .then((d) => {
        if (d.appName) {
          setBrand({ appName: d.appName, businessNumber: d.businessNumber || "" });
          document.title = d.appName;
        }
        setNeedsSetup(d?.coreConfigured === false);
        setAiGlobalOn(d?.aiAutoReplyOn !== false);
        setChargeGuardOn(d?.chargeGuardOn !== false);
        setServiceQuota({
          count: typeof d?.monthlyServiceCount === "number" ? d.monthlyServiceCount : 0,
          billableSeen: !!d?.billableServiceSeenThisMonth,
        });
        setCopilotEnabled(!!d.aiCopilotOn);
        setCommerceOn(!!d.commerceOn);
        setBookingOn(!!d.bookingOn);
        setTranslateEnabled(!!d.aiTranslateOn);
        setTranslateLanguage(d.aiTranslateLanguage || "");
      })
      .catch(() => {});
    fetch("/api/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.role) setMe({ username: d.username, name: d.name || "", role: d.role });
      })
      .catch(() => {});
    // Sync push subscription (repairs stale keys after VAPID rotation) + sound pref.
    syncDevicePush()
      .then((on) => {
        setNotify(on);
        setSoundOn(isSoundEnabled());
      })
      .catch(() => {});
    const stopAudioUnlock = unlockNotificationAudio();

    // Service worker -> open tab bridge: push arrives or user taps an OS notification.
    const onSwMessage = (ev: MessageEvent) => {
      const data = ev.data as { type?: string; phone?: string } | null;
      if (!data?.type) return;
      if (data.type === "wa-push") {
        loadChats();
        if (data.phone && activeRef.current === data.phone) loadMessages(data.phone);
      } else if (data.type === "open-chat" && data.phone) {
        if (!activeRef.current) window.history.pushState({ inChat: true }, "");
        setActive(data.phone);
        setSearch("");
        setHits([]);
      }
    };
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", onSwMessage);
    }

    // Real-time SSE stream for instant inbound messages (<10ms same-instance, <=1.5s multi-instance).
    let es: EventSource | null = null;
    if (typeof EventSource !== "undefined") {
      es = new EventSource("/api/events");
      es.addEventListener("inbound", (ev) => {
        try {
          const msg = JSON.parse((ev as MessageEvent).data) as {
            id?: string;
            phone?: string;
            name?: string;
            text?: string;
            muted?: boolean;
          };
          if (!msg.phone) return;
          loadChats();
          if (activeRef.current === msg.phone) loadMessages(msg.phone);

          if (msg.id) {
            if (seenInboundRef.current.has(msg.id)) return;
            seenInboundRef.current.add(msg.id);
            if (seenInboundRef.current.size > 100) {
              const first = seenInboundRef.current.values().next().value;
              if (first) seenInboundRef.current.delete(first);
            }
          }
          if (msg.muted) return;

          playNotificationSound();
          const phone = msg.phone;
          const sender = msg.name || "+" + phone;
          const previewText = (msg.text || "New message").slice(0, 120);
          if (phone !== activeRef.current || document.hidden) {
            toast(sender, {
              description: previewText,
              action: {
                label: "Open",
                onClick: () => {
                  if (!activeRef.current) window.history.pushState({ inChat: true }, "");
                  setActive(phone);
                  setSearch("");
                  setHits([]);
                },
              },
            });
          }
          if (document.hidden && !notifyRef.current) {
            showLocalNotification(sender, previewText, phone).catch(() => {});
          }
        } catch {
          /* ignore malformed event */
        }
      });
    }

    const t = setInterval(loadChats, 5000);
    return () => {
      clearInterval(t);
      stopAudioUnlock();
      es?.close();
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", onSwMessage);
      }
    };
  }, [loadChats, loadMessages, loadTemplates]);

  // Hardware/browser back closes the open chat instead of leaving the app.
  React.useEffect(() => {
    const onPop = () => {
      if (activeRef.current) setActive(null);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  React.useEffect(() => {
    if (!active) return;
    setReplyTo(null);
    setSelectMode(false);
    setSelected(new Set());
    setNoteMode(false);
    setViewers([]);
    const cachedChat = chats.find((c) => c.phone === active);
    setActiveLastInbound(cachedChat?.lastInboundAt || "");
    setActiveAdEntry(cachedChat?.adEntryAt || "");
    // In-chat search is per-conversation — never carry it into the next chat.
    setChatSearchOpen(false);
    setChatSearchQ("");
    setChatHits([]);
    setChatHitsTotal(0);
    setFlashId(null);
    const phone = active;
    loadMessages(phone, true);
    fetch(`/api/chats/${encodeURIComponent(phone)}/ai`)
      .then((r) => r.json())
      .then((d) => {
        if (activeRef.current !== phone) return;
        setAiEnabled(d.aiEnabled !== false);
      })
      .catch(() => {});
    fetch(`/api/chats/${encodeURIComponent(phone)}/meta`)
      .then((r) => r.json())
      .then((d) => {
        if (activeRef.current !== phone) return;
        setMuted(!!d.muted);
        setConvAssigned(d.assignedTo || "");
        setConvStatus(d.status === "pending" || d.status === "resolved" ? d.status : "open");
        setConvSnooze(d.snoozeUntil || "");
      })
      .catch(() => {});
    fetch(`/api/chats/${encodeURIComponent(phone)}/block`)
      .then((r) => r.json())
      .then((d) => {
        if (activeRef.current !== phone) return;
        setBlocked(!!d.blocked);
      })
      .catch(() => {});
    refreshScheduledCount(phone);
    fetch(`/api/chats/${encodeURIComponent(phone)}/read`, { method: "POST" })
      .then(() => loadChats())
      .catch(() => {});
    const t = setInterval(() => loadMessages(phone), 4000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, loadMessages]);

  // (Auto-scroll lives inside MessageList now: it opens pinned to the last
  // message with no sweep, and stays pinned while images/audio load.)
  React.useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // ---- In-chat search navigation (WhatsApp-style) ---------------------------
  // Scroll a loaded message into view (centered) and flash-highlight it.
  const scrollFlash = React.useCallback((id: string): boolean => {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return false;
    el.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
    setFlashId(id);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => setFlashId(null), 1600);
    return true;
  }, []);

  // Jump to any message in the open chat. Messages outside the loaded window
  // pull older pages (capped) until the target is present, then scroll to it.
  // Used by in-chat search AND the Media & links dialog.
  const jumpToMessage = React.useCallback(
    async (id: string, createdAt: string) => {
      if (!active || jumpBusyRef.current) return;
      if (scrollFlash(id)) return;

      jumpBusyRef.current = true;
      setJumpLoading(true);
      try {
        let oldest = messagesRef.current[0]?.createdAt;
        for (let page = 0; page < 20 && oldest && oldest > createdAt; page++) {
          const res = await fetch(
            `/api/chats/${encodeURIComponent(active)}?before=${encodeURIComponent(oldest)}`,
          );
          const data = await res.json();
          if (activeRef.current !== active) return;
          const older: Msg[] = data.messages || [];
          if (older.length === 0) break;
          older.forEach((m) => initialIdsRef.current.add(m.id)); // no entry animation for history
          setMessages((prev) => {
            const have = new Set(prev.map((m) => m.id));
            return [...older.filter((m) => !have.has(m.id)), ...prev];
          });
          setHasMore(!!data.hasMore);
          oldest = older[0]?.createdAt;
          if (!data.hasMore) break;
        }
      } catch {
        /* transient */
      } finally {
        jumpBusyRef.current = false;
        setJumpLoading(false);
      }
      // let the prepended history paint, then land on the target
      requestAnimationFrame(() => requestAnimationFrame(() => scrollFlash(id)));
    },
    [active, scrollFlash],
  );

  // Navigate to the idx-th match; matches beyond the loaded 50 pull further
  // hit pages from the server first (production-safe for huge histories).
  const jumpToHit = React.useCallback(
    async (idx: number) => {
      let hits = chatHits;
      if (idx >= hits.length && hits.length < chatHitsTotal && active) {
        setJumpLoading(true);
        try {
          while (idx >= hits.length && hits.length < chatHitsTotal) {
            const page = Math.floor(hits.length / 50);
            const d = await (
              await fetch(
                `/api/search?q=${encodeURIComponent(chatSearchQ.trim())}&phone=${encodeURIComponent(active)}&page=${page}`,
              )
            ).json();
            const fresh: Hit[] = d.hits || [];
            if (fresh.length === 0) break;
            const have = new Set(hits.map((h) => h.id));
            hits = [...hits, ...fresh.filter((h) => !have.has(h.id))];
          }
          setChatHits(hits);
        } catch {
          /* transient */
        } finally {
          setJumpLoading(false);
        }
      }
      const hit = hits[idx];
      if (!hit) return;
      setChatSearchIdx(idx);
      jumpToMessage(hit.id, hit.createdAt);
    },
    [chatHits, chatHitsTotal, chatSearchQ, active, jumpToMessage],
  );

  // Fresh results: start at the newest match, like WhatsApp.
  React.useEffect(() => {
    if (chatSearchOpen && chatHits.length > 0) jumpToHit(0);
    else setChatSearchIdx(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatHits]);

  const closeChatSearch = () => {
    setChatSearchOpen(false);
    setChatSearchQ("");
    setChatHits([]);
    setChatHitsTotal(0);
    setFlashId(null);
  };
  // ---------------------------------------------------------------------------

  // Search inside the open conversation (debounced; queries the FULL history in Mongo).
  React.useEffect(() => {
    if (!chatSearchOpen || !active || chatSearchQ.trim().length < 2) {
      setChatHits([]);
      setChatHitsTotal(0);
      return;
    }
    setChatSearching(true);
    const t = setTimeout(async () => {
      try {
        const d = await (
          await fetch(
            `/api/search?q=${encodeURIComponent(chatSearchQ.trim())}&phone=${encodeURIComponent(active)}`,
          )
        ).json();
        setChatHits(d.hits || []);
        setChatHitsTotal(d.total ?? (d.hits || []).length);
      } catch {
        /* ignore */
      } finally {
        setChatSearching(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [chatSearchQ, chatSearchOpen, active]);

  React.useEffect(() => {
    if (search.trim().length < 2) {
      setHits([]);
      return;
    }
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const d = await (await fetch(`/api/search?q=${encodeURIComponent(search.trim())}`)).json();
        setHits(d.hits || []);
      } catch {
        /* ignore */
      } finally {
        setSearching(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const openChat = (phone: string) => {
    if (!activeRef.current) window.history.pushState({ inChat: true }, "");
    setActive(phone);
    setSearch("");
    setHits([]);
  };
  const closeChat = () => {
    if (window.history.state?.inChat) window.history.back();
    else setActive(null);
  };

  // Real web push: works even when the app/browser is closed (Android + iOS PWA).
  const enableNotify = async () => {
    const res = await subscribeDevicePush();
    if (res.ok) {
      setNotify(true);
      toast.success("🔔 Instant notifications on — even when the app is closed");
    } else {
      toast.error(res.error || "Could not enable notifications");
    }
  };

  const disableNotify = async () => {
    const res = await unsubscribeDevicePush();
    if (res.ok) {
      setNotify(false);
      toast.success("🔕 Push notifications off for this device");
    } else {
      toast.error(res.error || "Could not turn off notifications");
    }
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
    if (next) playNotificationSound();
    toast.success(next ? "🔊 Notification sound on" : "🔇 Notification sound muted");
  };

  const toggleAi = async () => {
    if (!active || aiBusy) return;
    const next = !aiEnabled;
    setAiBusy(true);
    const res = await fetch(`/api/chats/${encodeURIComponent(active)}/ai`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ aiEnabled: next }),
    });
    setAiBusy(false);
    if (res.ok) {
      setAiEnabled(next);
      toast.success(next ? "🤖 AI replies ON" : "🙋 AI off — reply manually");
    } else toast.error("Could not update");
  };

  const toggleBlock = async () => {
    if (!active) return;
    const next = !blocked;
    const res = await fetch(`/api/chats/${encodeURIComponent(active)}/block`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ blocked: next }),
    });
    if (res.ok) {
      setBlocked(next);
      toast.success(next ? "🚫 Contact blocked" : "✅ Contact unblocked");
    } else toast.error("Could not update");
  };

  // Central Cloud API cost guard: returns `true` when sending is safe (caller
  // proceeds immediately — NEVER calls `onForceSend` here!), or opens the
  // warning modal and returns `false` (invoking `onForceSend` ONLY if the user
  // explicitly clicks "Force send").
  const guardCharge = (
    opts: {
      kind: SendKind;
      phone?: string;
      prefillText?: string;
      templateCategory?: string;
      recipientCount?: number;
      actionLabel?: string;
      nowMs?: number;
    },
    onForceSend: () => void,
  ): boolean => {
    if (!chargeGuardOn) return true;
    const targetPhone = opts.phone ? opts.phone.replace(/[^\d]/g, "") : "";
    const chatMatch = targetPhone ? chats.find((c) => c.phone === targetPhone) : undefined;
    const isActiveTarget = !!targetPhone && targetPhone === active;
    const lastInboundAt =
      (isActiveTarget ? activeLastInbound : "") || chatMatch?.lastInboundAt || "";
    const adEntryAt = (isActiveTarget ? activeAdEntry : "") || chatMatch?.adEntryAt || "";

    const risk = evaluateWhatsAppChargeRisk({
      kind: opts.kind,
      lastInboundAt,
      adEntryAt,
      monthlyServiceCount: serviceQuota.count,
      billableServiceSeenThisMonth: serviceQuota.billableSeen,
      templateCategory: opts.templateCategory,
      recipientCount: opts.recipientCount,
      nowMs: opts.nowMs,
    });
    if (!risk.risky) return true;
    setChargeWarn({
      risk,
      phone: targetPhone || undefined,
      prefillText: opts.prefillText,
      actionLabel: opts.actionLabel,
      onForceSend,
    });
    return false;
  };

  // ---- Per-phone optimistic outbox mutations --------------------------------
  const enqueueOutbox = (phone: string, item: OutboxItem, bumpSidebar = true) => {
    setOutbox((prev) => {
      const next = { ...prev, [phone]: [...(prev[phone] || []), item] };
      outboxRef.current = next;
      return next;
    });
    if (bumpSidebar) {
      setChats((prev) =>
        bumpChatPreview(prev, phone, {
          lastText: item.msg.text || (item.msg.type === "image" ? "📷 Photo" : "Message"),
          lastAt: item.msg.createdAt,
        }),
      );
    }
  };

  const markOutboxSent = (
    phone: string,
    clientId: string,
    server: {
      id?: string;
      wamid?: string;
      createdAt?: string;
      imageUrl?: string;
      mediaId?: string;
    },
  ) => {
    if (server.id) initialIdsRef.current.add(server.id);
    const existing = (outboxRef.current[phone] || []).find((it) => it.clientId === clientId);
    const confirmed: Msg | null = existing
      ? {
          ...existing.msg,
          id: server.id || existing.msg.id,
          status: "sent",
          statusError: "",
          wamid: server.wamid || existing.msg.wamid,
          createdAt: server.createdAt || existing.msg.createdAt,
          imageUrl: server.imageUrl || existing.msg.imageUrl,
          mediaId: server.mediaId || existing.msg.mediaId,
        }
      : null;

    setOutbox((prev) => {
      const list = prev[phone];
      if (!list) return prev;
      const next = {
        ...prev,
        [phone]: list.map((it) => {
          if (it.clientId !== clientId) return it;
          const updated: Msg = {
            ...it.msg,
            status: "sent",
            statusError: "",
            wamid: server.wamid || it.msg.wamid,
            createdAt: server.createdAt || it.msg.createdAt,
            imageUrl: server.imageUrl || it.msg.imageUrl,
            mediaId: server.mediaId || it.msg.mediaId,
          };
          return { ...it, serverId: server.id || it.serverId, msg: updated, retry: undefined };
        }),
      };
      outboxRef.current = next;
      return next;
    });
    // Keep cache fresh even if the agent already switched to another customer.
    if (confirmed && phone !== activeRef.current) {
      const cached = loadMsgsCache<Msg>(phone);
      if (cached) {
        const nextMsgs = cached.messages.some((m) => m.id === confirmed.id)
          ? cached.messages
          : [...cached.messages, confirmed];
        saveMsgsCache(phone, nextMsgs, cached.hasMore);
      }
    }
    if (activeRef.current === phone) loadMessages(phone);
    loadChats();
  };

  const markOutboxFailed = (phone: string, clientId: string, errorMsg: string) => {
    setOutbox((prev) => {
      const list = prev[phone];
      if (!list) return prev;
      const next = {
        ...prev,
        [phone]: list.map((it) =>
          it.clientId === clientId
            ? { ...it, msg: { ...it.msg, status: "failed", statusError: errorMsg } }
            : it,
        ),
      };
      outboxRef.current = next;
      return next;
    });
    const who = chats.find((c) => c.phone === phone)?.name || "+" + phone;
    toast.error(activeRef.current === phone ? errorMsg : `Failed to send to ${who}: ${errorMsg}`);
  };

  const dismissOutbox = (phone: string, clientId: string) => {
    const existing = (outboxRef.current[phone] || []).find((it) => it.clientId === clientId);
    if (existing?.localBlobUrl) URL.revokeObjectURL(existing.localBlobUrl);
    setOutbox((prev) => {
      const rest = (prev[phone] || []).filter((it) => it.clientId !== clientId);
      const next = { ...prev };
      if (rest.length === 0) delete next[phone];
      else next[phone] = rest;
      outboxRef.current = next;
      return next;
    });
  };

  const retryOutbox = (phone: string, clientId: string) => {
    const existing = (outboxRef.current[phone] || []).find((it) => it.clientId === clientId);
    if (!existing?.retry) return;
    const fn = existing.retry;
    dismissOutbox(phone, clientId);
    fn();
  };
  // ---------------------------------------------------------------------------

  const sendText = async (
    textArg?: string,
    force = false,
    targetPhoneArg?: string,
    replySnapArg?: Msg | null,
    clearDraft = true,
  ) => {
    const phone = targetPhoneArg || active;
    const fromComposer = textArg === undefined;
    const text = (fromComposer ? draftRef.current : textArg).trim();
    if (!text || !phone) return;
    const replySnapshot = replySnapArg !== undefined ? replySnapArg : replyTo;
    if (
      !force &&
      !guardCharge(
        { kind: "freeform", phone, prefillText: text, actionLabel: "Force send" },
        () => void sendText(text, true, phone, replySnapshot, true),
      )
    ) {
      return;
    }
    const replyPreview = replySnapshot ? (replySnapshot.text || "📷 Photo").slice(0, 120) : "";

    // Instant optimistic UX: clear input synchronously so rapid double-clicks/Enter
    // within the same frame cannot enqueue a duplicate send.
    if (clearDraft && phone === activeRef.current) {
      draftRef.current = "";
      setDraft("");
      setReplyTo(null);
    }

    const clientId = nextClientId();
    const optimistic = createOptimisticMsg({ type: "text", text, replyPreview }, clientId);
    enqueueOutbox(phone, {
      clientId,
      phone,
      msg: optimistic,
      retry: () => void sendText(text, true, phone, replySnapshot, false),
    });

    try {
      const res = await fetch(`/api/chats/${encodeURIComponent(phone)}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          ...(replySnapshot
            ? { replyToWamid: replySnapshot.wamid || undefined, replyPreview }
            : {}),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        markOutboxSent(phone, clientId, { id: d.id, wamid: d.wamid, createdAt: d.createdAt });
      } else {
        markOutboxFailed(phone, clientId, d.error || "Send failed");
      }
    } catch {
      markOutboxFailed(phone, clientId, "Network error — tap Retry");
    }
  };

  const exitSelect = () => {
    setSelectMode(false);
    setSelected(new Set());
  };

  const toggleSelect = React.useCallback((m: Msg) => {
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(m.id)) n.delete(m.id);
      else n.add(m.id);
      if (n.size === 0) setSelectMode(false);
      return n;
    });
  }, []);

  const handleMsgAction = React.useCallback((a: MsgAction, m: Msg) => {
    if (a === "reply") setReplyTo(m);
    else if (a === "forward") {
      setForwardMsgs([m]);
      setFwdPhone("");
      setFwdSearch("");
    } else setMsgMenu(m);
  }, []);

  const copyMessages = async (msgs: Msg[]) => {
    const text = msgs
      .map((m) => m.text)
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      toast.success(msgs.length > 1 ? `${msgs.length} messages copied` : "Copied");
    } catch {
      toast.error("Copy failed");
    }
    setMsgMenu(null);
  };

  // Copy an image message to the clipboard as an actual image (Chrome/Edge/Safari).
  const copyImage = async (m: Msg) => {
    setMsgMenu(null);
    const url = imgSrc(m);
    if (!url) return;
    try {
      const blob = await (await fetch(url)).blob();
      // Clipboard needs png; canvas-convert anything that isn't already png.
      let out = blob;
      if (blob.type !== "image/png") {
        out = await new Promise<Blob>((resolve, reject) => {
          const im = new Image();
          im.crossOrigin = "anonymous";
          im.onload = () => {
            const c = document.createElement("canvas");
            c.width = im.naturalWidth;
            c.height = im.naturalHeight;
            c.getContext("2d")!.drawImage(im, 0, 0);
            c.toBlob((b) => (b ? resolve(b) : reject(new Error("convert failed"))), "image/png");
          };
          im.onerror = reject;
          im.src = URL.createObjectURL(blob);
        });
      }
      await navigator.clipboard.write([new ClipboardItem({ "image/png": out })]);
      toast.success("Image copied");
    } catch {
      toast.error("Couldn't copy the image — try Download instead");
    }
  };

  // Download an image message via Cloudinary's fl_attachment flag.
  const downloadImage = (m: Msg) => {
    setMsgMenu(null);
    const url = imgSrc(m);
    if (!url) return;
    const dl = url.includes("/upload/") ? url.replace("/upload/", "/upload/fl_attachment/") : url;
    const a = document.createElement("a");
    a.href = dl;
    a.target = "_blank";
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  // Optimistic: bubbles fade out immediately; the server call runs behind it.
  const deleteMessages = async (msgs: Msg[]) => {
    if (!active || msgs.length === 0) return;
    setMsgMenu(null);
    exitSelect();
    const ids = new Set(msgs.map((m) => m.id));
    setDeletingIds((prev) => new Set([...prev, ...ids]));
    setTimeout(() => {
      setMessages((prev) => prev.filter((x) => !ids.has(x.id)));
      setDeletingIds((prev) => {
        const n = new Set(prev);
        ids.forEach((i) => n.delete(i));
        return n;
      });
    }, 200);
    const res = await fetch(
      `/api/chats/${encodeURIComponent(active)}/message?id=${[...ids].join(",")}`,
      { method: "DELETE" },
    );
    if (res.ok) {
      toast.success(msgs.length > 1 ? `${msgs.length} messages deleted` : "Message deleted");
      loadChats();
    } else {
      toast.error("Delete failed");
      loadMessages(active, true);
    }
  };

  const doForward = async (to: string, force = false) => {
    if (forwardMsgs.length === 0 || fwdSending) return;
    if (!force) {
      const prefill = forwardMsgs
        .map((m) => (m.text && m.text !== "📷 Photo" ? m.text : ""))
        .filter(Boolean)
        .join("\n");
      if (
        !guardCharge(
          { kind: "freeform", phone: to, prefillText: prefill, actionLabel: "Force forward" },
          () => void doForward(to, true),
        )
      ) {
        return;
      }
    }
    setFwdSending(true);
    let failed = "";
    for (const fm of forwardMsgs) {
      const body: Record<string, unknown> = { to, forwarded: true };
      if (fm.type === "image") {
        body.imageUrl = fm.imageUrl || undefined;
        body.mediaId = fm.mediaId || undefined;
        if (fm.text && fm.text !== "📷 Photo") body.text = fm.text;
      } else body.text = fm.text;
      const res = await fetch("/api/send-to", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        failed = (await res.json().catch(() => ({})))?.error || "Forward failed";
        break;
      }
    }
    setFwdSending(false);
    if (!failed) {
      toast.success(
        forwardMsgs.length > 1 ? `${forwardMsgs.length} messages forwarded ✓` : "Forwarded ✓",
      );
      setForwardMsgs([]);
      setFwdPhone("");
      setFwdSearch("");
      exitSelect();
      loadChats();
      if (to.replace(/[^\d]/g, "") === active && active) loadMessages(active);
    } else toast.error(failed);
  };

  const toggleMute = async () => {
    if (!active) return;
    const next = !muted;
    const res = await fetch(`/api/chats/${encodeURIComponent(active)}/meta`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ muted: next }),
    });
    if (res.ok) {
      setMuted(next);
      toast.success(next ? "🔕 Notifications muted for this chat" : "🔔 Notifications unmuted");
      loadChats();
    } else toast.error("Could not update");
  };

  // ---- Team workflow (Service A) --------------------------------------------
  // One helper for assignment / status / snooze: optimistic UI, server
  // validation, sidebar refresh, revert-by-refetch on failure.
  const updateWorkflow = async (
    patch: { assignedTo?: string; status?: ChatStatus; snoozeUntil?: string },
    okMsg: string,
  ) => {
    if (!active) return;
    const prev = { assignedTo: convAssigned, status: convStatus, snoozeUntil: convSnooze };
    if (patch.assignedTo !== undefined) setConvAssigned(patch.assignedTo);
    if (patch.status !== undefined) setConvStatus(patch.status);
    if (patch.snoozeUntil !== undefined) setConvSnooze(patch.snoozeUntil);
    const res = await fetch(`/api/chats/${encodeURIComponent(active)}/meta`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      toast.success(okMsg);
      loadChats();
    } else {
      setConvAssigned(prev.assignedTo);
      setConvStatus(prev.status);
      setConvSnooze(prev.snoozeUntil);
      const d = await res.json().catch(() => ({}));
      toast.error(d.error || "Could not update");
    }
  };

  const assignChat = (username: string) => {
    const who = username ? teammates.find((t) => t.username === username)?.name || username : "";
    updateWorkflow(
      { assignedTo: username },
      username
        ? username === me.username
          ? "✅ Assigned to you"
          : `✅ Assigned to ${who}`
        : "Unassigned",
    );
  };

  const setChatStatus = (status: ChatStatus) =>
    updateWorkflow(
      // Leaving resolved/pending clears any leftover snooze so the chat resurfaces.
      status === "open" ? { status, snoozeUntil: "" } : { status },
      status === "resolved"
        ? "✅ Marked resolved"
        : status === "pending"
          ? "⏳ Marked pending"
          : "Re-opened",
    );

  const snoozeChat = (hours: number | null) => {
    if (hours === null) return updateWorkflow({ snoozeUntil: "" }, "Snooze removed");
    snoozeChatUntil(new Date(Date.now() + hours * 3600_000).toISOString());
  };

  // Custom snooze (#8): any exact date & time from the picker dialog.
  const snoozeChatUntil = (iso: string) => {
    const until = new Date(iso);
    if (Number.isNaN(until.getTime()) || until.getTime() <= Date.now()) {
      toast.error("Pick a time in the future");
      return;
    }
    updateWorkflow(
      { snoozeUntil: until.toISOString() },
      `😴 Snoozed until ${until.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}`,
    );
  };

  // Sidebar visibility per label — persisted so the choice survives reloads.
  React.useEffect(() => {
    try {
      const raw = localStorage.getItem("hidden-label-chips");
      if (raw) setHiddenLabels(new Set(JSON.parse(raw) as string[]));
    } catch {
      /* ignore */
    }
  }, []);
  const toggleLabelVisibility = (id: string) => {
    setHiddenLabels((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        localStorage.setItem("hidden-label-chips", JSON.stringify([...next]));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  // Labels (#11): shared team chips + up to 5 private per user.
  const loadLabels = React.useCallback(async () => {
    try {
      const d = await (await fetch("/api/labels")).json();
      if (Array.isArray(d.labels)) setLabelsList(d.labels);
      setLabelsInfo({
        colors: Array.isArray(d.colors) ? d.colors : [],
        privateLimit: d.privateLimit || 5,
        canPublic: !!d.canPublic,
      });
    } catch {
      /* transient */
    }
  }, []);

  // Optimistic label toggle on the open chat (the dialog already saved it).
  const onChatLabelToggled = (labelId: string, on: boolean) => {
    if (!active) return;
    setChats((prev) =>
      prev.map((c) => {
        if (c.phone !== active) return c;
        const labels = on
          ? [...new Set([...(c.labels || []), labelId])]
          : (c.labels || []).filter((id) => id !== labelId);
        return { ...c, labels };
      }),
    );
  };

  // If the active filter is a label that no longer exists (or was hidden from
  // the sidebar), fall back to All.
  React.useEffect(() => {
    if (!filter.startsWith("label:")) return;
    const id = filter.slice(6);
    if (!labelsList.some((l) => l.id === id) || hiddenLabels.has(id)) setFilter("all");
  }, [labelsList, filter, hiddenLabels]);

  // Send a document or audio file — optimistic uploading bubble appears immediately
  // and continues in the background even if you switch to another chat.
  const sendFile = async (
    file: File,
    kind: "document" | "audio",
    force = false,
    targetPhoneArg?: string,
  ) => {
    const phone = targetPhoneArg || active;
    if (!phone) return;
    if (
      !force &&
      !guardCharge(
        { kind: "freeform", phone, actionLabel: "Force send" },
        () => void sendFile(file, kind, true, phone),
      )
    ) {
      return;
    }
    const clientId = nextClientId();
    const optimistic = createOptimisticMsg(
      {
        type: kind,
        filename: file.name,
        fileSize: file.size,
        text: kind === "audio" ? "🎵 Audio" : `📄 ${file.name}`,
      },
      clientId,
    );
    enqueueOutbox(phone, {
      clientId,
      phone,
      msg: optimistic,
      retry: () => void sendFile(file, kind, true, phone),
    });

    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("kind", kind);
      const res = await fetch(`/api/chats/${encodeURIComponent(phone)}/send-file`, {
        method: "POST",
        body: fd,
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        markOutboxSent(phone, clientId, {
          id: d.id,
          wamid: d.wamid,
          mediaId: d.mediaId,
          createdAt: d.createdAt,
        });
      } else {
        markOutboxFailed(phone, clientId, d.error || "Send failed");
      }
    } catch {
      markOutboxFailed(phone, clientId, "Network error — tap Retry");
    }
  };

  // Copilot (#34): drafts a reply for the agent to review — fills the
  // composer, never sends anything by itself.
  const suggestReply = async () => {
    if (!active || aiMenuBusy) return;
    setAiMenuBusy(true);
    try {
      const res = await fetch(`/api/chats/${encodeURIComponent(active)}/suggest`, {
        method: "POST",
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.suggestion) updateDraft(d.suggestion);
      else toast.error(d.error || "Could not generate a suggestion");
    } catch {
      toast.error("Could not generate a suggestion");
    } finally {
      setAiMenuBusy(false);
    }
  };

  // Rewrite / translate (#36): replaces the current draft with the AI's version.
  const rewriteDraft = async (
    action: "translate_en" | "translate_local" | "formal" | "casual" | "fix",
  ) => {
    if (!draft.trim() || aiMenuBusy) return;
    setAiMenuBusy(true);
    try {
      const res = await fetch("/api/ai/rewrite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: draft, action }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.text) updateDraft(d.text);
      else toast.error(d.error || "Rewrite failed");
    } catch {
      toast.error("Rewrite failed");
    } finally {
      setAiMenuBusy(false);
    }
  };

  // Commerce (#43): send a product card into the open chat.
  const sendProduct = async (product: ProductRow, force = false) => {
    if (!active || productSending) return;
    if (
      !force &&
      !guardCharge(
        {
          kind: "freeform",
          phone: active,
          prefillText: product.name,
          actionLabel: "Force send",
        },
        () => void sendProduct(product, true),
      )
    ) {
      return;
    }
    setProductSending(true);
    const res = await fetch(`/api/chats/${encodeURIComponent(active)}/send-product`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: product.id }),
    });
    setProductSending(false);
    if (res.ok) {
      toast.success(`📦 Sent "${product.name}"`);
      setProductPickerOpen(false);
      loadMessages(active);
    } else {
      toast.error((await res.json().catch(() => ({}))).error || "Send failed");
    }
  };

  /**
   * Booking (#50): push the service menu into this chat. Normally the customer
   * starts booking by typing the trigger word — this lets an agent offer it
   * mid-conversation instead ("let me send you our times").
   */
  const sendBooking = async (force = false) => {
    if (!active) return;
    if (
      !force &&
      !guardCharge(
        { kind: "freeform", phone: active, actionLabel: "Force send" },
        () => void sendBooking(true),
      )
    ) {
      return;
    }
    const res = await fetch(`/api/chats/${encodeURIComponent(active)}/send-booking`, {
      method: "POST",
    });
    if (res.ok) {
      toast.success("📅 Booking options sent");
      loadMessages(active);
    } else {
      toast.error((await res.json().catch(() => ({}))).error || "Could not send booking options");
    }
  };

  // Private note (#4): optimistic yellow card in timeline, never sent to WhatsApp.
  const sendNote = async (textArg?: string, targetPhoneArg?: string) => {
    const phone = targetPhoneArg || active;
    const fromComposer = textArg === undefined;
    const text = (fromComposer ? draftRef.current : textArg).trim();
    if (!phone || !text) return;
    if (fromComposer) {
      draftRef.current = "";
      setDraft("");
    }

    const clientId = nextClientId();
    const optimistic = createOptimisticMsg(
      { type: "note", text, author: me.name || me.username || "You" },
      clientId,
    );
    enqueueOutbox(
      phone,
      { clientId, phone, msg: optimistic, retry: () => void sendNote(text, phone) },
      false,
    );
    try {
      const res = await fetch(`/api/chats/${encodeURIComponent(phone)}/note`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        markOutboxSent(phone, clientId, { id: d.id, createdAt: d.createdAt });
      } else {
        markOutboxFailed(phone, clientId, d.error || "Could not save note");
      }
    } catch {
      markOutboxFailed(phone, clientId, "Could not save note");
    }
  };
  // ---------------------------------------------------------------------------

  const saveName = async () => {
    if (!active) return;
    const res = await fetch(`/api/chats/${encodeURIComponent(active)}/meta`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customName: nameDraft.trim() }),
    });
    if (res.ok) {
      toast.success(nameDraft.trim() ? "Name saved" : "Name reset to WhatsApp profile");
      setNameOpen(false);
      loadChats();
    } else toast.error("Could not save");
  };

  // Media & links dialog fetches + paginates itself — just open it.
  const openMedia = () => {
    if (active) setMediaOpen(true);
  };

  const openTools = async () => {
    setToolsOpen(true);
    try {
      setBiz(await (await fetch("/api/business-settings")).json());
    } catch {
      toast.error("Could not load settings");
    }
  };

  const saveBiz = async () => {
    if (!biz || bizSaving) return;
    setBizSaving(true);
    const res = await fetch("/api/business-settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(biz),
    });
    setBizSaving(false);
    if (res.ok) {
      toast.success("Business tools saved");
      setToolsOpen(false);
    } else toast.error("Save failed");
  };

  const openAi = async () => {
    setAiOpen(true);
    setAi(null);
    try {
      const d = await (await fetch("/api/ai-config")).json();
      setAi(d.config);
    } catch {
      toast.error("Could not load AI settings");
    }
  };
  const saveAi = async () => {
    if (!ai || aiSaving) return;
    setAiSaving(true);
    const res = await fetch("/api/ai-config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(ai),
    });
    setAiSaving(false);
    if (res.ok) {
      toast.success("AI integration saved");
      setAiOpen(false);
    } else toast.error("Save failed");
  };
  const testAi = async () => {
    if (!ai || aiTesting) return;
    setAiTesting(true);
    const res = await fetch("/api/ai-config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...ai, test: true }),
    });
    setAiTesting(false);
    const d = await res.json().catch(() => ({}));
    if (d.ok) toast.success(`✓ Reply received: "${String(d.reply).slice(0, 80)}"`);
    else toast.error(d.error || "Test failed");
  };

  const openStats = async () => {
    setStats(null);
    setStatsOpen(true);
    try {
      setStats(await (await fetch("/api/stats")).json());
    } catch {
      toast.error("Could not load stats");
    }
  };

  const startNewChat = async (force = false) => {
    const phone = ncPhone.replace(/[^\d]/g, "");
    if (phone.length < 8 || !ncText.trim() || ncSending) return;
    if (
      !force &&
      !guardCharge(
        {
          kind: "freeform",
          phone,
          prefillText: ncText.trim(),
          actionLabel: "Force send",
        },
        () => void startNewChat(true),
      )
    ) {
      return;
    }
    setNcSending(true);
    const res = await fetch("/api/send-to", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to: phone, text: ncText.trim() }),
    });
    setNcSending(false);
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      toast.success("Message sent ✓");
      setNewChatOpen(false);
      setNcPhone("");
      setNcText("");
      loadChats();
      openChat(phone);
    } else toast.error(d.error || "Send failed");
  };

  // WhatsApp Business-style "/" quick-reply insertion: never auto-sends.
  // Text templates replace the "/shortcut" token in the composer so the agent
  // can customize names/prices before sending; image templates open the preview
  // modal with an editable caption prefilled.
  const insertTemplate = (t: Tpl) => {
    if (t.type === "image" && t.imageUrl) {
      updateDraft((d) => d.replace(/(?:^|\s)\/[^/\s]*$/, "").trimEnd());
      setImgCaption(t.text || "");
      setPendingImg({ url: t.imageUrl, templateId: t.id });
      return;
    }
    const body = t.text || "";
    updateDraft((d) =>
      /(?:^|\s)\/[^/\s]*$/.test(d)
        ? d.replace(/(^|\s)\/[^/\s]*$/, (_, lead: string) => `${lead}${body}`)
        : d
          ? `${d} ${body}`
          : body,
    );
  };

  const pickImage = (file: File) => {
    setImgCaption("");
    setPendingImg({ file, url: URL.createObjectURL(file) });
  };
  const confirmSendImage = async (
    force = false,
    retryPayload?: {
      phone: string;
      file?: File;
      url?: string;
      templateId?: string;
      caption: string;
      fromModal?: boolean;
    },
  ) => {
    const phone = retryPayload?.phone || active;
    const file = retryPayload ? retryPayload.file : pendingImg?.file;
    const templateId = retryPayload ? retryPayload.templateId : pendingImg?.templateId;
    const templateUrl = retryPayload ? retryPayload.url : pendingImg?.url;
    const caption = retryPayload ? retryPayload.caption : imgCaption.trim();
    if (!phone || (!file && !templateId)) return;
    if (
      !force &&
      !guardCharge(
        { kind: "freeform", phone, prefillText: caption, actionLabel: "Force send" },
        () =>
          void confirmSendImage(true, {
            phone,
            file,
            url: templateUrl,
            templateId,
            caption,
            fromModal: true,
          }),
      )
    ) {
      return;
    }

    // Close preview immediately (both direct send and Force send from modal) and
    // show optimistic image bubble with upload/send spinner.
    const closingModal = !retryPayload || !!retryPayload.fromModal;
    const localBlobUrl = file
      ? closingModal && pendingImg?.file === file
        ? pendingImg.url
        : URL.createObjectURL(file)
      : undefined;
    const previewUrl = localBlobUrl || templateUrl || "";
    if (closingModal) {
      setPendingImg(null);
      setImgCaption("");
    }

    const clientId = nextClientId();
    const optimistic = createOptimisticMsg(
      { type: "image", imageUrl: previewUrl, text: caption || "📷 Photo" },
      clientId,
    );
    enqueueOutbox(phone, {
      clientId,
      phone,
      msg: optimistic,
      localBlobUrl,
      retry: () =>
        void confirmSendImage(true, {
          phone,
          file,
          url: templateUrl,
          templateId,
          caption,
          fromModal: false,
        }),
    });

    try {
      let res: Response;
      if (file) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("caption", caption);
        res = await fetch(`/api/chats/${encodeURIComponent(phone)}/send-image`, {
          method: "POST",
          body: fd,
        });
      } else {
        res = await fetch(`/api/chats/${encodeURIComponent(phone)}/send-template`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ templateId, text: caption }),
        });
      }
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        markOutboxSent(phone, clientId, {
          id: d.id,
          wamid: d.wamid,
          imageUrl: d.imageUrl || templateUrl,
          createdAt: d.createdAt,
        });
      } else {
        markOutboxFailed(phone, clientId, d.error || "Image send failed");
      }
    } catch {
      markOutboxFailed(phone, clientId, "Image upload failed — tap Retry");
    }
  };

  const resetTemplateForm = () => {
    setTShort("");
    setTTitle("");
    setTText("");
    setTFile(null);
    setTEditId(null);
  };
  const startEditTemplate = (t: Tpl) => {
    setTEditId(t.id);
    setTShort(t.shortcut);
    setTTitle(t.title === t.shortcut ? "" : t.title);
    setTText(t.text);
    setTFile(null);
  };
  const saveTemplate = async () => {
    const editing = !!tEditId;
    // On create you need a shortcut + (text or image). On edit the image may already
    // exist, so text/image aren't both required again.
    if (!tShort.trim() || (!editing && !tText.trim() && !tFile))
      return toast.error("Add a shortcut and text or image");
    setTSaving(true);
    const fd = new FormData();
    if (editing) fd.append("id", tEditId!);
    fd.append("shortcut", tShort.trim());
    fd.append("title", tTitle.trim());
    fd.append("text", tText.trim());
    if (tFile) fd.append("file", tFile); // no file on edit = keep the existing Cloudinary image (no re-upload)
    const res = await fetch("/api/templates", { method: editing ? "PATCH" : "POST", body: fd });
    setTSaving(false);
    if (res.ok) {
      resetTemplateForm();
      loadTemplates();
      toast.success(editing ? "Template updated" : "Template saved");
    } else {
      const d = await res.json().catch(() => ({}));
      toast.error(d.error || "Save failed");
    }
  };
  const toggleTemplate = async (t: Tpl) => {
    const fd = new FormData();
    fd.append("id", t.id);
    fd.append("enabled", t.enabled ? "false" : "true");
    const res = await fetch("/api/templates", { method: "PATCH", body: fd });
    if (res.ok) {
      loadTemplates();
      toast.success(t.enabled ? "Template disabled" : "Template enabled");
    } else toast.error("Couldn't update the template");
  };
  const delTemplate = async (id: string) => {
    if (tEditId === id) resetTemplateForm();
    await fetch(`/api/templates?id=${id}`, { method: "DELETE" });
    loadTemplates();
  };

  const doLogout = async () => {
    // wipe cached conversations — chat data must not survive logout on a shared device
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith("wa-cache-"))
        .forEach((k) => localStorage.removeItem(k));
    } catch {
      /* ignore */
    }
    const { signOut } = await import("next-auth/react");
    await signOut({ callbackUrl: "/login" });
  };

  // ---- broadcast campaigns ----
  const loadCampaigns = React.useCallback(async () => {
    try {
      const d = await (await fetch("/api/campaigns")).json();
      setCampaigns(d.campaigns || []);
    } catch {
      /* ignore */
    }
  }, []);

  const openBroadcast = async () => {
    setBcOpen(true);
    loadCampaigns();
    if (tpls === null) {
      try {
        const d = await (await fetch("/api/templates-meta")).json();
        if (d.error === "missing_waba") setTplErr("missing_waba");
        else if (d.error) setTplErr(String(d.error));
        else {
          setTpls(d.items || []);
          if (d.items?.length) {
            setSelTpl(d.items[0]);
            setVarMode(d.items[0].varCount > 0 ? "name" : "none");
          }
        }
      } catch {
        setTplErr("Could not load templates");
      }
    }
  };

  // live-refresh progress while the dialog is open and a campaign is running
  React.useEffect(() => {
    if (!bcOpen) return;
    const t = setInterval(loadCampaigns, 2500);
    return () => clearInterval(t);
  }, [bcOpen, loadCampaigns]);

  const sendBroadcast = async (force = false) => {
    if (!selTpl || bcSending) return;
    if (!force) {
      const customNums = recMode === "custom" ? recText.split(/[\s,;]+/).filter(Boolean) : [];
      const recipientCount =
        recMode === "all"
          ? Math.max(1, chats.length)
          : recMode === "label"
            ? Math.max(1, chats.filter((c) => (c.labels || []).includes(recLabel)).length)
            : Math.max(1, customNums.length);
      if (
        !guardCharge(
          {
            kind: "meta-template",
            phone: customNums.length === 1 ? customNums[0] : undefined,
            prefillText: selTpl.body,
            templateCategory: selTpl.category,
            recipientCount,
            actionLabel: "Force send campaign",
          },
          () => void sendBroadcast(true),
        )
      ) {
        return;
      }
    }
    setBcSending(true);
    // schedule (#19): combine the picked day + time client-side
    const schedAt =
      schedOn && schedDay
        ? new Date(
            new Date(schedDay).setHours(
              parseInt(schedTime.split(":")[0] || "9", 10),
              parseInt(schedTime.split(":")[1] || "0", 10),
              0,
              0,
            ),
          ).toISOString()
        : undefined;
    const res = await fetch("/api/campaigns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        templateName: selTpl.name,
        language: selTpl.language,
        varMode: selTpl.varCount > 0 ? varMode : "none",
        varText,
        recipients:
          recMode === "all"
            ? "all"
            : recMode === "label"
              ? `label:${recLabel}`
              : recText.split(/[\s,;]+/).filter(Boolean),
        ...(schedAt ? { scheduledAt: schedAt } : {}),
      }),
    });
    setBcSending(false);
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      toast.success(
        schedAt
          ? `⏰ Campaign scheduled — ${d.total} recipients`
          : `📢 Campaign started — ${d.total} recipients`,
      );
      setRecText("");
      setSchedOn(false);
      loadCampaigns();
    } else toast.error(d.error || "Could not start campaign");
  };

  // Reschedule a parked campaign — or fire it right now (#19).
  const rescheduleCampaign = async (id: string, iso: string) => {
    const res = await fetch(`/api/campaigns/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scheduledAt: iso }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      toast.success(
        d.result === "sent-now"
          ? "📢 Sending now"
          : `⏰ Rescheduled to ${new Date(iso).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}`,
      );
      loadCampaigns();
    } else toast.error(d.error || "Could not reschedule");
  };

  // Retry failed sends / resume a paused campaign (#22, #23).
  const retryCampaign = async (id: string) => {
    const res = await fetch(`/api/campaigns/${id}`, { method: "POST" });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      toast.success(`🔄 Retrying ${d.retried || ""} recipient${d.retried === 1 ? "" : "s"}`);
      loadCampaigns();
    } else toast.error(d.error || "Could not retry");
  };

  const cancelCampaign = async (id: string) => {
    const res = await fetch(`/api/campaigns?id=${id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Campaign canceled");
      loadCampaigns();
    }
  };

  const deleteConversation = async () => {
    if (!active) return;
    const res = await fetch(`/api/chats/${encodeURIComponent(active)}`, {
      method: "DELETE",
    });
    setDeleteOpen(false);
    if (res.ok) {
      toast.success("Conversation deleted");
      setActive(null);
      loadChats();
    } else toast.error("Delete failed");
  };

  const searching2 = search.trim().length >= 2;
  // Workflow-aware sidebar filter. "Active" chats = not resolved and not
  // currently snoozed; snoozes that already expired resurface automatically.
  const nowIso = new Date().toISOString();
  const isSnoozed = (c: Chat) => !!c.snoozeUntil && c.snoozeUntil > nowIso;
  const filtered = chats.filter((c) => {
    const matchesText =
      c.phone.includes(search) || c.name.toLowerCase().includes(search.toLowerCase());
    if (!matchesText) return false;
    // label chips filter on the label id, regardless of workflow state
    if (filter.startsWith("label:")) return (c.labels || []).includes(filter.slice(6));
    switch (filter) {
      case "unread":
        return c.unread > 0 && c.status !== "resolved" && !isSnoozed(c);
      case "mine":
        return c.assignedTo === me.username && c.status !== "resolved" && !isSnoozed(c);
      case "unassigned":
        return !c.assignedTo && c.status !== "resolved" && !isSnoozed(c);
      case "pending":
        return c.status === "pending" && !isSnoozed(c);
      case "resolved":
        return c.status === "resolved";
      case "snoozed":
        return isSnoozed(c);
      default:
        return c.status !== "resolved" && !isSnoozed(c); // "all" = the working list
    }
  });
  const activeChat = chats.find((c) => c.phone === active);
  const displayedMessages = React.useMemo(
    () => (active ? mergeWithOutbox(messages, outbox[active] || []) : messages),
    [active, messages, outbox],
  );
  const sendingPhones = React.useMemo(() => {
    const s = new Set<string>();
    for (const [p, list] of Object.entries(outbox)) {
      if (list.some((it) => it.msg.status === "sending")) s.add(p);
    }
    return s;
  }, [outbox]);
  const totalUnread = chats.reduce((a, c) => a + c.unread, 0);
  const activeChargeRisk =
    chargeGuardOn && active && windowNowMs > 0
      ? evaluateWhatsAppChargeRisk({
          kind: "freeform",
          lastInboundAt: activeLastInbound || activeChat?.lastInboundAt || "",
          adEntryAt: activeAdEntry || activeChat?.adEntryAt || "",
          monthlyServiceCount: serviceQuota.count,
          billableServiceSeenThisMonth: serviceQuota.billableSeen,
          nowMs: windowNowMs,
        })
      : null;

  // Live tab title + OS app icon badge count whenever unread changes.
  React.useEffect(() => {
    document.title = totalUnread > 0 ? `(${totalUnread}) ${brand.appName}` : brand.appName;
    updateAppBadge(totalUnread);
  }, [totalUnread, brand.appName]);
  // chip counters (computed over ALL chats, not the filtered view)
  const filterCounts = {
    mine: chats.filter(
      (c) => c.assignedTo === me.username && c.status !== "resolved" && !isSnoozed(c),
    ).length,
    unassigned: chats.filter((c) => !c.assignedTo && c.status !== "resolved" && !isSnoozed(c))
      .length,
  };

  // "/" template shortcut picker — triggers at the start OR after a space
  // ("hello /pay"), so it works mid-message. Slashes inside words/URLs
  // (https://…) never trigger it.
  const slashMatch = draft.match(/(?:^|\s)\/([^/\s]*)$/);
  const slashQuery = slashMatch ? slashMatch[1].toLowerCase() : null;
  const slashMatches =
    slashQuery !== null
      ? templates.filter(
          (t) =>
            t.enabled && // disabled templates never show while chatting
            (t.shortcut.includes(slashQuery) || t.title.toLowerCase().includes(slashQuery)),
        )
      : [];

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[#f0f2f5] text-[15px] dark:bg-[#0b141a]">
      {/* First-run setup nudge — only for editors/admins, until WhatsApp + image hosting are configured */}
      {needsSetup && !setupDismissed && isEditor && (
        <div className="flex shrink-0 items-center gap-2 bg-amber-500 px-3 py-2 text-sm text-white dark:bg-amber-600">
          <Settings2 className="h-4 w-4 shrink-0" />
          <button
            onClick={() => router.push("/admin")}
            className="flex min-w-0 flex-1 items-center gap-1 text-left font-medium hover:underline"
          >
            <span className="truncate">Finish setup — connect WhatsApp &amp; image hosting</span>
            <ArrowRight className="h-4 w-4 shrink-0" />
          </button>
          <button
            onClick={() => setSetupDismissed(true)}
            aria-label="Dismiss"
            className="rounded-full p-1 text-white/80 transition hover:bg-white/20 hover:text-white"
          >
            ✕
          </button>
        </div>
      )}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* ============ Sidebar ============ */}
        <ChatSidebar
          appName={brand.appName}
          businessNumber={brand.businessNumber}
          totalUnread={totalUnread}
          me={me}
          isEditor={isEditor}
          isAdmin={isAdmin}
          commerceOn={commerceOn}
          search={search}
          onSearch={setSearch}
          filter={filter}
          onFilter={setFilter}
          filterCounts={filterCounts}
          labels={labelsList.filter((l) => !hiddenLabels.has(l.id))}
          onManageLabels={() => setManageLabelsOpen(true)}
          showingSearch={searching2}
          searching={searching}
          hits={hits}
          chats={filtered}
          chatsLoaded={chatsLoaded}
          active={active}
          sendingPhones={sendingPhones}
          onOpenChat={openChat}
          notify={notify}
          onToggleNotify={notify ? disableNotify : enableNotify}
          onOpenNotifyCenter={() => setNotifyOpen(true)}
          soundOn={soundOn}
          onToggleSound={toggleSound}
          themeMode={themeMode}
          onTheme={applyTheme}
          onNewChat={() => setNewChatOpen(true)}
          onNavigate={(p) => router.push(p)}
          onOpenTemplates={() => setTplOpen(true)}
          onOpenBroadcast={openBroadcast}
          onOpenAi={openAi}
          onOpenTools={openTools}
          onOpenStats={openStats}
          onLogout={() => setLogoutOpen(true)}
        />

        {/* ============ Conversation ============ */}
        <main
          key={active || "empty"}
          className={`${active ? "chat-in flex" : "hidden md:flex"} min-w-0 flex-1 flex-col`}
        >
          {!active ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 text-muted-foreground">
              <div className="text-7xl">💬</div>
              <p className="text-lg font-medium">{brand.appName}</p>
              <p className="text-sm">Select a conversation — it updates live.</p>
            </div>
          ) : (
            <>
              <ConversationHeader
                selectMode={selectMode}
                selectedCount={selected.size}
                onExitSelect={exitSelect}
                onCopySelected={() => copyMessages(messages.filter((m) => selected.has(m.id)))}
                // only text/images can be re-sent by the forward pipeline (never notes/files)
                onForwardSelected={() => {
                  setForwardMsgs(
                    messages.filter(
                      (m) =>
                        selected.has(m.id) &&
                        (m.type === "text" || m.type === "image" || m.type === "other"),
                    ),
                  );
                  setFwdPhone("");
                  setFwdSearch("");
                }}
                onDeleteSelected={() => deleteMessages(messages.filter((m) => selected.has(m.id)))}
                onBack={closeChat}
                name={activeChat?.name || ""}
                phone={active || ""}
                blocked={blocked}
                messageCount={displayedMessages.length}
                assignedTo={convAssigned}
                status={convStatus}
                snoozeUntil={convSnooze}
                teammates={teammates}
                meUsername={me.username}
                viewers={viewers}
                onAssign={assignChat}
                onStatus={setChatStatus}
                onSnooze={snoozeChat}
                onSnoozeUntil={snoozeChatUntil}
                onOpenLabels={() => setChatLabelsOpen(true)}
                onOpenProfile={() => setProfileOpen(true)}
                aiEnabled={aiEnabled}
                aiGlobalOff={!aiGlobalOn}
                aiBusy={aiBusy}
                onToggleAi={toggleAi}
                searchOpen={chatSearchOpen}
                searchQ={chatSearchQ}
                onSearchQ={setChatSearchQ}
                searchBusy={chatSearching || jumpLoading}
                matchCount={chatHitsTotal}
                matchIndex={chatSearchIdx}
                onNavPrev={() => jumpToHit(Math.min(chatSearchIdx + 1, chatHitsTotal - 1))}
                onNavNext={() => jumpToHit(Math.max(chatSearchIdx - 1, 0))}
                onCloseSearch={closeChatSearch}
                onOpenSearch={() => {
                  setChatSearchQ("");
                  setChatHits([]);
                  setChatSearchOpen(true);
                }}
                onOpenMedia={openMedia}
                onEditName={() => {
                  setNameDraft(activeChat?.name || "");
                  setNameOpen(true);
                }}
                muted={muted}
                onToggleMute={toggleMute}
                onExport={() => {
                  if (active)
                    window.open(`/api/chats/${encodeURIComponent(active)}/export`, "_blank");
                }}
                onToggleBlock={toggleBlock}
                onClearChat={() => setDeleteOpen(true)}
                canClearChat={isEditor}
              />

              {blocked && (
                <div className="flex shrink-0 items-center justify-center gap-2 bg-red-50 py-1.5 text-xs text-red-600 dark:bg-red-950/40">
                  <Ban className="h-3.5 w-3.5" /> This contact is blocked — the AI won&apos;t reply.
                  Their messages are still logged.
                </div>
              )}

              {!blocked && activeChargeRisk?.risky && (
                <div className="flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-amber-400/30 bg-amber-50 px-3 py-1.5 text-xs text-amber-900 dark:bg-amber-950/35 dark:text-amber-200">
                  <span className="flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span>{activeChargeRisk.summary}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => openWhatsAppBusiness(active || "", draft)}
                    className="inline-flex items-center gap-1 font-semibold text-[#008069] hover:underline dark:text-[#25d366]"
                  >
                    Open in WhatsApp Business (Free) <ExternalLink className="h-3 w-3" />
                  </button>
                </div>
              )}

              <MessageList
                messages={displayedMessages}
                msgsLoading={msgsLoading}
                hasMore={hasMore}
                loadingOlder={loadingOlder}
                onLoadOlder={loadOlder}
                senderName={activeChat?.name || "Customer"}
                onMsgAction={handleMsgAction}
                onPreview={setPreview}
                deletingIds={deletingIds}
                selectMode={selectMode}
                selected={selected}
                onToggleSelect={toggleSelect}
                initialIds={initialIdsRef.current}
                aiEnabled={aiGlobalOn && aiEnabled}
                blocked={blocked}
                chatKey={active || ""}
                flashId={flashId}
                onRetryMsg={(m) => active && retryOutbox(active, m.id)}
                onDismissMsg={(m) => active && dismissOutbox(active, m.id)}
              />

              <Composer
                draft={draft}
                onDraft={updateDraft}
                onSend={() => sendText()}
                sending={sending}
                blocked={blocked}
                aiEnabled={aiGlobalOn && aiEnabled}
                noteMode={noteMode}
                onToggleNoteMode={() => setNoteMode((v) => !v)}
                onSendNote={() => sendNote()}
                onTyped={() => {
                  lastTypedRef.current = Date.now();
                }}
                replyTo={replyTo}
                onCancelReply={() => setReplyTo(null)}
                slashActive={slashQuery !== null}
                slashMatches={slashMatches}
                onPickTemplate={(t) => insertTemplate(t)}
                onPickImage={pickImage}
                onPickDocument={(f) => sendFile(f, "document")}
                onPickAudio={(f) => sendFile(f, "audio")}
                scheduledCount={scheduledCount}
                onOpenSchedule={() => setScheduleOpen(true)}
                onOpenProducts={commerceOn ? () => setProductPickerOpen(true) : undefined}
                onSendBooking={bookingOn ? () => sendBooking() : undefined}
                copilotEnabled={copilotEnabled}
                translateEnabled={translateEnabled}
                translateLanguage={translateLanguage}
                aiBusy={aiMenuBusy}
                onSuggest={suggestReply}
                onRewrite={rewriteDraft}
              />
            </>
          )}
        </main>
      </div>

      {/* Image confirm */}
      <ImageConfirmDialog
        pending={pendingImg}
        caption={imgCaption}
        onCaption={setImgCaption}
        sending={sending}
        chatName={activeChat?.name || "+" + active}
        onCancel={() => {
          if (pendingImg?.url.startsWith("blob:")) URL.revokeObjectURL(pendingImg.url);
          setPendingImg(null);
        }}
        onSend={() => confirmSendImage()}
      />

      {/* Logout + delete-conversation confirms */}
      <LogoutDialog open={logoutOpen} onOpenChange={setLogoutOpen} onConfirm={doLogout} />
      <DeleteChatDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        chatName={activeChat?.name || "+" + active}
        onConfirm={deleteConversation}
      />
      <ConfirmDialog
        state={confirm}
        onOpenChange={(o) => {
          if (!o) setConfirm(null);
        }}
      />
      <ChargeWarningDialog
        state={chargeWarn}
        onOpenChange={(o) => {
          if (!o) setChargeWarn(null);
        }}
      />

      {/* Templates manager */}
      <TemplatesDialog
        open={tplOpen}
        onOpenChange={(o) => {
          setTplOpen(o);
          if (!o) resetTemplateForm();
        }}
        shortcut={tShort}
        onShortcut={setTShort}
        title={tTitle}
        onTitle={setTTitle}
        text={tText}
        onText={setTText}
        file={tFile}
        onFile={setTFile}
        saving={tSaving}
        onSave={saveTemplate}
        editingId={tEditId}
        onEdit={startEditTemplate}
        onCancelEdit={resetTemplateForm}
        onToggle={toggleTemplate}
        templates={templates}
        onDelete={(id) =>
          setConfirm({
            title: "Delete template?",
            message: "This quick-reply will be permanently removed.",
            confirmLabel: "Delete",
            destructive: true,
            onConfirm: () => delTemplate(id),
          })
        }
      />

      {/* Search in chat */}
      {/* (In-chat search is now the WhatsApp-style header bar — no dialog.) */}

      {/* Media, links and docs */}
      <MediaLinksDialog
        open={mediaOpen}
        onOpenChange={setMediaOpen}
        phone={active}
        onPreview={setPreview}
        onJump={(id, createdAt) => {
          setMediaOpen(false);
          jumpToMessage(id, createdAt);
        }}
      />

      {/* Edit contact name */}
      <EditNameDialog
        open={nameOpen}
        onOpenChange={setNameOpen}
        value={nameDraft}
        onChange={setNameDraft}
        onSave={saveName}
      />

      {/* Broadcast campaigns */}
      <BroadcastDialog
        open={bcOpen}
        onOpenChange={setBcOpen}
        tplErr={tplErr}
        tpls={tpls}
        selTpl={selTpl}
        onPickTemplate={(name) => {
          const t = tpls?.find((x) => x.name === name) || null;
          setSelTpl(t);
          setVarMode(t && t.varCount > 0 ? "name" : "none");
        }}
        varMode={varMode}
        onVarMode={setVarMode}
        varText={varText}
        onVarText={setVarText}
        recMode={recMode}
        onRecMode={setRecMode}
        recText={recText}
        onRecText={setRecText}
        recLabel={recLabel}
        onRecLabel={setRecLabel}
        labels={labelsList}
        schedOn={schedOn}
        onSchedOn={setSchedOn}
        schedDay={schedDay}
        onSchedDay={setSchedDay}
        schedTime={schedTime}
        onSchedTime={setSchedTime}
        contactCount={chats.length}
        sending={bcSending}
        onSend={() => sendBroadcast()}
        campaigns={campaigns}
        onCancelCampaign={(id) =>
          setConfirm({
            title: "Cancel this campaign?",
            message:
              "Remaining messages won't be sent. Already-delivered messages aren't affected.",
            confirmLabel: "Cancel campaign",
            destructive: true,
            onConfirm: () => cancelCampaign(id),
          })
        }
        onRetryCampaign={retryCampaign}
        onReschedule={rescheduleCampaign}
      />

      {/* AI integration: off / n8n / custom webhook */}
      <AiDialog
        open={aiOpen}
        onOpenChange={setAiOpen}
        ai={ai}
        aiGlobalOff={!aiGlobalOn}
        onChange={setAi}
        testing={aiTesting}
        onTest={testAi}
        saving={aiSaving}
        onSave={saveAi}
      />

      {/* Business tools: greeting + away message */}
      <BusinessToolsDialog
        open={toolsOpen}
        onOpenChange={setToolsOpen}
        biz={biz}
        onChange={setBiz}
        saving={bizSaving}
        onSave={saveBiz}
      />

      {/* Stats — last 7 days */}
      <StatsDialog open={statsOpen} onOpenChange={setStatsOpen} stats={stats} />

      {/* Message actions (long-press / right-click) */}
      <MessageActionsDialog
        msg={msgMenu}
        onClose={() => setMsgMenu(null)}
        onReply={() => {
          if (msgMenu) setReplyTo(msgMenu);
          setMsgMenu(null);
        }}
        onCopy={() => {
          if (msgMenu) copyMessages([msgMenu]);
        }}
        onForward={() => {
          if (msgMenu) {
            setForwardMsgs([msgMenu]);
            setFwdPhone("");
            setFwdSearch("");
          }
          setMsgMenu(null);
        }}
        onSelectMore={() => {
          if (msgMenu) {
            setSelectMode(true);
            setSelected(new Set([msgMenu.id]));
          }
          setMsgMenu(null);
        }}
        onDelete={() => {
          if (msgMenu) deleteMessages([msgMenu]);
        }}
        onCopyImage={() => {
          if (msgMenu) copyImage(msgMenu);
        }}
        onDownloadImage={() => {
          if (msgMenu) downloadImage(msgMenu);
        }}
      />

      {/* Forward picker */}
      <ForwardDialog
        msgs={forwardMsgs}
        onClose={() => {
          setForwardMsgs([]);
          setFwdPhone("");
          setFwdSearch("");
        }}
        phone={fwdPhone}
        onPhone={setFwdPhone}
        search={fwdSearch}
        onSearch={setFwdSearch}
        sending={fwdSending}
        onForward={(to) => doForward(to)}
        chats={chats}
      />

      {/* New chat — send to any number */}
      <NewChatDialog
        open={newChatOpen}
        onOpenChange={setNewChatOpen}
        phone={ncPhone}
        onPhone={setNcPhone}
        text={ncText}
        onText={setNcText}
        sending={ncSending}
        onSend={() => startNewChat()}
      />

      {/* Labels: manage (create/edit/delete) + toggle on the open chat */}
      <ManageLabelsDialog
        open={manageLabelsOpen}
        onClose={() => setManageLabelsOpen(false)}
        labels={labelsList}
        info={labelsInfo}
        meUsername={me.username}
        hiddenIds={hiddenLabels}
        onToggleVisible={toggleLabelVisibility}
        onChanged={() => {
          loadLabels();
          loadChats();
        }}
      />
      <ChatLabelsDialog
        open={chatLabelsOpen}
        onClose={() => setChatLabelsOpen(false)}
        phone={active}
        chatLabels={activeChat?.labels || []}
        labels={labelsList}
        onToggled={onChatLabelToggled}
      />

      {/* Contact profile drawer (#9/#10) for the open chat */}
      <ContactDrawer
        phone={active}
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        labels={labelsList}
        onChanged={loadChats}
      />

      {/* Product picker (#43) — send a catalog product into the open chat */}
      <ProductPickerDialog
        open={productPickerOpen}
        onClose={() => setProductPickerOpen(false)}
        onPick={(p) => sendProduct(p)}
        sending={productSending}
      />

      {/* Scheduled single messages (#40) for the open chat */}
      <ScheduleDialog
        open={scheduleOpen}
        onClose={() => setScheduleOpen(false)}
        phone={active}
        onChanged={() => active && refreshScheduledCount(active)}
        onGuardSchedule={(whenMs, prefillText, proceed) =>
          guardCharge(
            {
              kind: "freeform",
              phone: active || undefined,
              prefillText,
              nowMs: whenMs,
              actionLabel: "Force schedule",
            },
            proceed,
          )
        }
      />

      {/* Per-user Notification Center (lock-screen test, scope, quiet hours, devices) */}
      <NotificationCenterDialog
        open={notifyOpen}
        onOpenChange={setNotifyOpen}
        notify={notify}
        onToggleNotify={notify ? disableNotify : enableNotify}
        onCurrentDeviceRevoked={() => setNotify(false)}
        soundOn={soundOn}
        onToggleSound={toggleSound}
      />

      {/* Fullscreen preview */}
      <ImagePreviewOverlay src={preview} onClose={() => setPreview(null)} />
    </div>
  );
}
