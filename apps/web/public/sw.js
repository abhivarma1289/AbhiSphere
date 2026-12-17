/* 🔔 AuraOrbit service worker — shows reminder notifications even when the app is closed.
 * It only handles push + notification taps (no offline caching), so it never serves stale app code. */

const API = new URL(self.location.href).searchParams.get("api") || "";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let p = {};
  try {
    p = event.data ? event.data.json() : {};
  } catch {
    p = { title: "AuraOrbit", body: event.data ? event.data.text() : "" };
  }
  // 📞 a reminder CALL: Answer opens the call screen; it rings (vibrates) like a call and stays
  const actions = p.call
    ? [
        { action: "answer", title: "📞 Answer" },
        ...(p.token ? [{ action: "snooze", title: p.snoozeLabel || "Snooze" }] : []),
      ]
    : p.token
      ? [
          { action: "done", title: "✓ Done" },
          { action: "snooze", title: p.snoozeLabel || "Snooze" },
        ]
      : [];
  event.waitUntil(
    self.registration.showNotification(p.title || "AuraOrbit", {
      body: p.body || "",
      icon: "/icon-192.png",
      badge: "/badge-96.png", // status-bar icon: white logo on transparent (Android draws only the shape)
      tag: p.tag,
      renotify: !!p.tag, // a repeat of the same reminder still buzzes
      requireInteraction: !!p.token || !!p.call, // reminders stay until you act on them
      vibrate: p.call ? [800, 400, 800, 400, 800, 400, 800, 400, 800] : undefined,
      data: { url: p.url || "/dashboard", token: p.token },
      actions,
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  const n = event.notification;
  const { url, token } = n.data || {};
  n.close();
  // ✓ Done / Snooze → straight to the server with the signed token (no need to open the app)
  if ((event.action === "done" || event.action === "snooze") && token && API) {
    event.waitUntil(
      fetch(`${API}/reminders/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, action: event.action }),
      }).catch(() => {}),
    );
    return;
  }
  // tap → open (or focus) the app on that page
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = all.find((c) => new URL(c.url).origin === self.location.origin);
      if (open) {
        await open.focus();
        if ("navigate" in open) await open.navigate(url).catch(() => {});
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
