// Browser push notifications (Web Push). The service worker in public/sw.js shows them; the API
// sends them with the VAPID key pair whose public half is NEXT_PUBLIC_VAPID_PUBLIC_KEY. Without
// that key, push is off on the website (the Notifications page still lists every alert).

import { registerPushToken, unregisterPushToken } from '@loot/shared/api'

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY

/** Whether this browser can get push notifications from Loot. */
export function webPushSupported() {
  return (
    Boolean(PUBLIC_KEY) &&
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}

/** 'granted' | 'denied' | 'default', or 'unsupported'. */
export function webPushPermission() {
  return webPushSupported() ? Notification.permission : 'unsupported'
}

function keyBytes(base64Url) {
  const base64 = (base64Url + '='.repeat((4 - (base64Url.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/')
  return Uint8Array.from(window.atob(base64), (c) => c.charCodeAt(0))
}

function serviceWorker() {
  return navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
}

/** This browser's subscription, or null. */
export async function currentSubscription() {
  if (!webPushSupported()) return null
  const registration = await navigator.serviceWorker.getRegistration('/')
  return (await registration?.pushManager.getSubscription()) ?? null
}

async function subscribe() {
  const registration = await serviceWorker()
  await navigator.serviceWorker.ready
  const existing = await registration.pushManager.getSubscription()
  const subscription =
    existing ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(PUBLIC_KEY),
    }))
  const { endpoint, keys } = subscription.toJSON()
  await registerPushToken({ platform: 'web', token: endpoint, keys })
  return subscription
}

/**
 * Asks for permission (call it from a click) and sends this browser's subscription to the API.
 * @returns {Promise<boolean>} whether push is on
 */
export async function turnOnWebPush() {
  if (!webPushSupported()) return false
  if ((await Notification.requestPermission()) !== 'granted') return false
  await subscribe()
  return true
}

/** Stops pushes to this browser, for this account and any other. */
export async function turnOffWebPush() {
  const subscription = await currentSubscription()
  if (!subscription) return
  await unregisterPushToken({ token: subscription.endpoint }).catch(() => {})
  await subscription.unsubscribe()
}

/**
 * After sign-in: when this browser already allows notifications, sends its subscription again, so
 * it belongs to the account now signed in (and is renewed if the browser replaced it).
 */
export async function syncWebPush() {
  if (webPushPermission() !== 'granted') return
  await subscribe()
}

/** Before sign-out: this browser stops getting the account's pushes. It stays subscribed for the next one. */
export async function forgetWebPush() {
  const subscription = await currentSubscription().catch(() => null)
  if (subscription) await unregisterPushToken({ token: subscription.endpoint }).catch(() => {})
}
