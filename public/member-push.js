self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("push", event => {
  const { body, href, tag } = event.data.json();
  if (typeof body !== "string" || typeof href !== "string" || !/^\/(membership[/?]|my#|admin\/notifications\?sample=)/.test(href)) return;
  event.waitUntil(self.registration.showNotification("READ ME", {
    body, icon: "/icon.png", tag, data: href
  }));
});

self.addEventListener("notificationclick", event => {
  const target = new URL(event.notification.data, self.location.origin);
  event.notification.close();
  if (target.origin !== self.location.origin) return;
  event.waitUntil(openNotification(target));
});

async function openNotification(target) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const existing = windows.find(client => client.url === target.href ||
    (target.pathname === "/admin/notifications" && new URL(client.url).pathname === target.pathname));
  if (existing) {
    try {
      const page = target.pathname === "/admin/notifications" ? await existing.navigate(target.href) : existing;
      if (page) return await page.focus();
    } catch {
      // 탭이 닫혔거나 이동할 수 없으면 새 창으로 연다.
    }
  }
  return self.clients.openWindow(target.href);
}
