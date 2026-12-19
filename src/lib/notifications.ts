"use client";

// Browser-side instant notification helpers:
//   - Web Push enrollment with automatic VAPID key-mismatch recovery
//   - Web Audio API two-tone alert chime (zero external audio files)
//   - Background-tab fallback Notification API + OS app badge sync

const PUSH_OPT_OUT_KEY = "wa-push-disabled";
const SOUND_OPT_OUT_KEY = "wa-sound-off";

export function urlBase64ToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64Url.length % 4)) % 4);
  const raw = atob((base64Url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** True when a browser PushSubscription's public key matches the server's current VAPID key. */
export function subscriptionKeyMatches(sub: PushSubscription, expectedKey: string): boolean {
  const existing = sub.options?.applicationServerKey;
  if (!existing || !expectedKey) return false;
  try {
    const a = new Uint8Array(existing);
    const b = urlBase64ToUint8Array(expectedKey);
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  } catch {
    return false;
  }
}

export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof Notification !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  );
}

export type LockScreenReadiness = {
  https: boolean;
  supported: boolean;
  permission: NotificationPermission | "unsupported";
  swActive: boolean;
  standalone: boolean;
  isIOS: boolean;
  isAndroid: boolean;
};

/** Inspect browser/PWA conditions that govern locked-screen Web Push delivery. */
export async function getLockScreenReadiness(): Promise<LockScreenReadiness> {
  if (typeof window === "undefined") {
    return {
      https: true,
      supported: true,
      permission: "default",
      swActive: false,
      standalone: false,
      isIOS: false,
      isAndroid: false,
    };
  }
  const ua = navigator.userAgent || "";
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  const https =
    window.isSecureContext ||
    window.location.protocol === "https:" ||
    window.location.hostname === "localhost";
  const supported = isPushSupported();
  const permission: NotificationPermission | "unsupported" =
    typeof Notification !== "undefined" ? Notification.permission : "unsupported";
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  let swActive = false;
  if ("serviceWorker" in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      swActive = !!reg?.active;
    } catch {
      swActive = false;
    }
  }
  return { https, supported, permission, swActive, standalone, isIOS, isAndroid };
}

/** Current browser's PushSubscription endpoint URL, or "" if not subscribed. */
export async function getCurrentPushEndpoint(): Promise<string> {
  if (!isPushSupported()) return "";
  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = await reg?.pushManager.getSubscription();
    return sub?.endpoint || "";
  } catch {
    return "";
  }
}

/** Revoke any enrolled push device by endpoint (also unsubscribes locally if it is this device). */
export async function revokePushDevice(endpoint: string): Promise<boolean> {
  const res = await fetch("/api/push/subscribe", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint }),
  });
  if (!res.ok) return false;
  try {
    const localEndpoint = await getCurrentPushEndpoint();
    if (localEndpoint && localEndpoint === endpoint) {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      await sub?.unsubscribe().catch(() => {});
    }
  } catch {
    /* ignore */
  }
  return true;
}

async function ensureActiveSub(serverKey: string): Promise<PushSubscription> {
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  // If the server rotated VAPID keys, drop the stale browser subscription so
  // FCM/APNs doesn't reject every push with 401/403.
  if (sub && !subscriptionKeyMatches(sub, serverKey)) {
    await sub.unsubscribe().catch(() => {});
    sub = null;
  }
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(serverKey),
    });
  }
  return sub;
}

export async function subscribeDevicePush(): Promise<{ ok: boolean; error?: string }> {
  if (!isPushSupported()) {
    return {
      ok: false,
      error: "Push not supported in this browser (on iPhone/iPad, Add to Home Screen first).",
    };
  }
  try {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") {
      return { ok: false, error: "Notifications are blocked in your browser site settings." };
    }
    const keyRes = await fetch("/api/push/subscribe", { cache: "no-store" });
    const { key } = (await keyRes.json().catch(() => ({}))) as { key?: string };
    if (!key) return { ok: false, error: "Push keys could not be loaded from the server." };

    const sub = await ensureActiveSub(key);
    const saveRes = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sub.toJSON()),
    });
    if (!saveRes.ok) return { ok: false, error: "Could not save push subscription on the server." };

    try {
      localStorage.removeItem(PUSH_OPT_OUT_KEY);
    } catch {
      /* ignore */
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      error:
        "Could not enable push. Brave users: enable 'Use Google services for push messaging' in Brave settings, or use Chrome.",
    };
  }
}

export async function unsubscribeDevicePush(): Promise<{ ok: boolean; error?: string }> {
  try {
    const reg =
      "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration("/") : undefined;
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: sub.endpoint }),
      }).catch(() => {});
      await sub.unsubscribe().catch(() => {});
    }
    try {
      localStorage.setItem(PUSH_OPT_OUT_KEY, "1");
    } catch {
      /* ignore */
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "Could not turn off notifications." };
  }
}

/**
 * Silent mount-time sync: if this browser already granted notification
 * permission and the user didn't opt out, keep the subscription aligned with
 * the server's current VAPID key and database record.
 */
export async function syncDevicePush(): Promise<boolean> {
  if (!isPushSupported()) return false;
  try {
    if (localStorage.getItem(PUSH_OPT_OUT_KEY) === "1") return false;
  } catch {
    /* ignore */
  }
  if (Notification.permission !== "granted") {
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      return !!(await reg?.pushManager.getSubscription());
    } catch {
      return false;
    }
  }
  try {
    const keyRes = await fetch("/api/push/subscribe", { cache: "no-store" });
    if (!keyRes.ok) return false;
    const { key } = (await keyRes.json().catch(() => ({}))) as { key?: string };
    if (!key) return false;
    const sub = await ensureActiveSub(key);
    const saveRes = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sub.toJSON()),
    });
    return saveRes.ok;
  } catch {
    return false;
  }
}

// ---- In-app sound alert (Web Audio API — zero audio assets) ----------------

let audioCtx: AudioContext | null = null;

export function isSoundEnabled(): boolean {
  try {
    return localStorage.getItem(SOUND_OPT_OUT_KEY) !== "1";
  } catch {
    return true;
  }
}

export function setSoundEnabled(on: boolean): void {
  try {
    if (on) localStorage.removeItem(SOUND_OPT_OUT_KEY);
    else localStorage.setItem(SOUND_OPT_OUT_KEY, "1");
  } catch {
    /* ignore */
  }
}

/** Unlock Web Audio on the first user tap/keypress so chimes play reliably. */
export function unlockNotificationAudio(): () => void {
  if (typeof window === "undefined") return () => {};
  const unlock = () => {
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    } catch {
      /* ignore */
    }
  };
  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("keydown", unlock, { passive: true });
  return () => {
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
}

/** Crisp two-tone message chime. Safe no-op when muted or blocked by autoplay policy. */
export function playNotificationSound(): void {
  if (typeof window === "undefined" || !isSoundEnabled()) return;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
      return;
    }
    const now = audioCtx.currentTime;
    const playTone = (freq: number, start: number, dur: number) => {
      const osc = audioCtx!.createOscillator();
      const gain = audioCtx!.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(gain);
      gain.connect(audioCtx!.destination);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    };
    playTone(784, now, 0.11); // G5
    playTone(1046.5, now + 0.09, 0.16); // C6
  } catch {
    /* ignore audio errors */
  }
}

/** Fallback OS notification when a tab is hidden and Web Push isn't active yet. */
export async function showLocalNotification(
  title: string,
  body: string,
  phone: string,
): Promise<void> {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const opts: NotificationOptions = {
    body: body.slice(0, 140),
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: phone ? `wa-${phone}` : "wa-msg",
    data: { url: phone ? `/?chat=${encodeURIComponent(phone)}` : "/", phone },
  };
  try {
    const reg =
      "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration("/") : undefined;
    if (reg) {
      await reg.showNotification(title, opts);
      return;
    }
    const n = new Notification(title, opts);
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    /* ignore */
  }
}

/** Sync the OS app-icon / taskbar badge count when the browser supports it. */
export function updateAppBadge(count: number): void {
  if (typeof navigator === "undefined") return;
  const nav = navigator as Navigator & {
    setAppBadge?: (n: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (count > 0) nav.setAppBadge?.(count).catch(() => {});
    else nav.clearAppBadge?.().catch(() => {});
  } catch {
    /* ignore */
  }
}
