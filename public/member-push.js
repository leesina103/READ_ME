self.addEventListener("push", event => {
  const { body, href, tag } = event.data.json();
  if (typeof body !== "string" || typeof href !== "string" || !/^\/(membership[/?]|my#|admin\/notifications\?sample=)/.test(href)) return;
  event.waitUntil(self.registration.showNotification("READ ME", {
    body, icon: "/icon.png", tag, data: href
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(event.notification.data));
});
