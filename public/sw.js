/* Service worker: instant Web Push notifications (even when the app is closed)
   plus zero-latency sync with any open inbox tabs. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { body: e.data ? e.data.text() : "" };
  }

  const title = d.title || "New WhatsApp message";
  const body = d.body || "";
  const phone = d.phone || "";
  const url = d.url || (phone ? "/?chat=" + encodeURIComponent(phone) : "/");

  e.waitUntil(
    Promise.all([
      self.registration.showNotification(title, {
        body,
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        tag: d.tag || (phone ? "wa-" + phone : "wa-msg"),
        renotify: true,
        vibrate: [200, 100, 200],
        timestamp: d.ts || Date.now(),
        data: { url, phone },
      }),
      // Wake any open inbox tabs immediately so the message appears without waiting for a poll.
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
        for (const c of list) {
          try {
            c.postMessage({ type: "wa-push", phone, title, body });
          } catch {
            /* ignore closed client */
          }
        }
      }),
    ]),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const targetUrl = e.notification.data?.url || "/";
  const phone = e.notification.data?.phone || "";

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
          body: JSON.stringify(sub.toJSON()),
        }),
      )
      .catch(() => {}),
  );
});
