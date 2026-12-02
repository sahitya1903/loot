// Loot's service worker: browser push notifications only (no offline caching).
// The API sends { title, body, url, tag } through Web Push (apps/api/src/modules/alerts/webPush.js);
// registered by src/lib/web-push.js.

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    // not JSON: show the generic notification
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Loot', {
      body: data.body || 'Something new is happening near you.',
      icon: '/icon.png',
      // One notification per alert: a repeat replaces it instead of stacking.
      tag: data.tag,
      data: { url: data.url || '/notifications' },
    })
  )
})

// Opens the loot (or the inbox): focuses a Loot tab already on that page, or opens a new one.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/notifications', self.location.origin)
  if (url.origin !== self.location.origin) return
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => w.url === url.href)
      return open ? open.focus() : self.clients.openWindow(url.href)
    })
  )
})
