self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {}
  event.waitUntil(
    (async () => {
      const path = new URL(message.url || "/", self.location.origin).pathname;
      const windows = await self.clients.matchAll({ type: "window" });
      const seen = windows.some(
        (client) =>
          client.focused &&
          client.visibilityState === "visible" &&
          new URL(client.url).pathname === path,
      );
      return self.registration.showNotification(message.title || "taskhold", {
        body: message.body,
        icon: "/icon-192.png",
        badge: "/badge.png",
        tag: message.tag,
        renotify: Boolean(message.renotify && message.tag && !seen),
        silent: seen,
        data: { url: message.url || "/" },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin);
  if (url.origin !== self.location.origin) return;

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows[0];
      if (!open) return self.clients.openWindow(url.href);
      await open.focus();
      return open.navigate(url.href).catch(() => {});
    })(),
  );
});
