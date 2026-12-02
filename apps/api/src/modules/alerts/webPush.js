// Push delivery to browsers (Web Push). The website's service worker (apps/web/public/sw.js) shows
// what arrives. Each message is encrypted for its subscription's keys and signed with the VAPID
// key pair; the website subscribes with the same public key (NEXT_PUBLIC_VAPID_PUBLIC_KEY).
// https://www.rfc-editor.org/rfc/rfc8030

import { sendNotification } from 'web-push'

/** Requests in flight at once: each message is its own request to the browser's push service. */
const CONCURRENCY = 20
/** Loot is urgent: a push the browser couldn't take within an hour is dropped, not delivered late. */
const TTL_SECONDS = 3600

/**
 * @typedef {object} WebPushMessage
 * @property {string} to the subscription's endpoint
 * @property {{ p256dh: string, auth: string }} keys
 * @property {string} title
 * @property {string} body
 * @property {{ alertId?: string, lootId?: string }} [data]
 */

/**
 * @param {object} deps
 * @param {{ subject: string, publicKey: string, privateKey: string }} deps.vapid VAPID_* settings
 * @param {import('pino').Logger} deps.logger
 * @param {typeof sendNotification} [deps.send]
 */
export function createWebPushSender({ vapid, logger, send = sendNotification }) {
  return {
    /**
     * @param {WebPushMessage[]} messages
     * @returns {Promise<{ deadTokens: string[], sent: number }>} deadTokens: endpoints the browser
     *   dropped (unsubscribed, or permission taken away); delete them
     */
    async send(messages) {
      const deadTokens = []
      let sent = 0
      for (let i = 0; i < messages.length; i += CONCURRENCY) {
        await Promise.all(
          messages.slice(i, i + CONCURRENCY).map(async (message) => {
            const payload = JSON.stringify({
              title: message.title,
              body: message.body,
              // A path on the website; the service worker opens it when the notification is clicked.
              url: message.data?.lootId ? `/loot/${message.data.lootId}` : '/notifications',
              tag: message.data?.alertId,
            })
            try {
              await send({ endpoint: message.to, keys: message.keys }, payload, {
                vapidDetails: vapid,
                TTL: TTL_SECONDS,
                urgency: 'high',
                timeout: 10_000,
              })
              sent += 1
            } catch (err) {
              if (err.statusCode === 404 || err.statusCode === 410) deadTokens.push(message.to)
              // The endpoint is a secret capability URL (and the error carries it): log the
              // status and message only.
              else {
                logger.warn(
                  { statusCode: err.statusCode, reason: err.body || err.message },
                  'Web push was not delivered',
                )
              }
            }
          }),
        )
      }
      return { deadTokens, sent }
    },
  }
}
