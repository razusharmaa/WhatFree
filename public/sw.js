/* Service worker: lock-screen-reliable Web Push (supports W3C Declarative 8030
   and flat payloads, stacks rapid messages per chat, lock-screen quick actions,
   closed-app icon badge, and instant sync to open inbox tabs). */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let raw = {};
  try {
    raw = e.data ? e.data.json() : {};
  } catch {
    raw = { body: e.data ? e.data.text() : "" };
  }

  // Unwrap W3C Declarative Web Push envelope (`notification`) with flat fallback.
  const n = raw.notification && typeof raw.notification === "object" ? raw.notification : raw;
  const nd = n.data && typeof n.data === "object" ? n.data : {};

  const title = n.title || raw.title || "New WhatsApp message";
  const incomingBody = String(n.body || raw.body || "").trim();
  const phone = String(nd.phone || raw.phone || "");
  const url = String(nd.url || raw.url || (phone ? "/?chat=" + encodeURIComponent(phone) : "/"));
  const tag = String(n.tag || raw.tag || (phone ? "wa-" + phone : "wa-msg"));
  const badge = typeof n.app_badge === "number" ? n.app_badge : typeof raw.badge === "number" ? raw.badge : 0;

  e.waitUntil(
    (async () => {
      // Stack up to 4 recent messages for the same chat so rapid texts never
      // hide earlier lines on a locked phone screen.
      let lines = incomingBody ? [incomingBody] : [];
      if (phone && self.registration.getNotifications) {
        try {
          const existing = await self.registration.getNotifications({ tag });
          const prev = existing[existing.length - 1];
          const prevLines = Array.isArray(prev?.data?.lines)
            ? prev.data.lines
            : prev?.body
              ? [prev.body]
              : [];
          if (incomingBody) lines = [...prevLines, incomingBody].slice(-4);
          else if (prevLines.length) lines = prevLines.slice(-4);
        } catch {
          /* ignore */
        }
      }

      const body = lines.join("\n");
      const baseOpts = {
        body,
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        tag,
        renotify: true,
        silent: false,
        vibrate: [200, 100, 200],
        timestamp: n.timestamp || raw.ts || Date.now(),
        data: { url, phone, lines },
      };

      const fullOpts = phone
        ? {
            ...baseOpts,
            actions: [
              { action: "open", title: "Reply" },
              { action: "read", title: "Mark read" },
            ],
          }
        : baseOpts;

      // Always resolve showNotification (required by Chrome/Safari for userVisibleOnly).
      try {
        await self.registration.showNotification(title, fullOpts);
      } catch {
        await self.registration.showNotification(title, baseOpts);
      }

      // Update home-screen badge even while the app is closed / screen locked.
      try {
        if (badge > 0 && self.navigator && "setAppBadge" in self.navigator) {
          await self.navigator.setAppBadge(badge);
        }
      } catch {
        /* ignore unsupported badge API */
      }

      // Wake any open inbox tabs immediately.
      try {
        const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        for (const c of list) {
          try {
            c.postMessage({ type: "wa-push", phone, title, body: incomingBody });
          } catch {
            /* ignore closed client */
          }
        }
      } catch {
        /* ignore */
      }
    })(),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const targetUrl = e.notification.data?.url || "/";
  const phone = e.notification.data?.phone || "";

  // Lock-screen quick action: mark the chat as read without opening the app.
  if (e.action === "read" && phone) {
    e.waitUntil(
      fetch("/api/chats/" + encodeURIComponent(phone) + "/read", {
        method: "POST",
        credentials: "include",
      })
        .then(async () => {
          const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
          for (const c of list) {
            try {
              c.postMessage({ type: "wa-push", phone });
            } catch {
              /* ignore */
            }
          }
        })
        .catch(() => {}),
    );
    return;
  }

  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (list) => {
      for (const c of list) {
        if ("focus" in c) {
          await c.focus();
          if (phone) {
            try {
              c.postMessage({ type: "open-chat", phone, url: targetUrl });
            } catch {
              /* ignore */
            }
            if ("navigate" in c && !new URL(c.url).pathname.match(/^\/$/)) {
              await c.navigate(targetUrl).catch(() => {});
            }
          }
          return;
        }
      }
      return self.clients.openWindow(targetUrl);
    }),
  );
});

// Keep push working automatically if the browser rotates the push subscription.
self.addEventListener("pushsubscriptionchange", (e) => {
  const oldKey = e.oldSubscription?.options?.applicationServerKey;
  if (!oldKey) return;
  e.waitUntil(
    self.registration.pushManager
      .subscribe({ userVisibleOnly: true, applicationServerKey: oldKey })
      .then((sub) =>
        fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(sub.toJSON()),
        }),
      )
      .catch(() => {}),
  );
});
