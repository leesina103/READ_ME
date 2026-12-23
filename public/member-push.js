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
  // 이전 버전에서도 수신할 수 있도록 푸시 주소 형식은 유지한다.
  const sample = target.searchParams.get("sample");
  if (target.pathname === "/admin/notifications" && sample && /^[a-z]+$/.test(sample)) {
    target.pathname += "/" + sample;
    target.search = "";
  }
  event.waitUntil(self.clients.openWindow(target.href));
});
