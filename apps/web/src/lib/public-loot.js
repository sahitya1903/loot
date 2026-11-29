// Reads one loot from the API on the server, without a session: the public loot page, its link
// preview tags and its preview image. A signed-in viewer's own state (saved, claimed) is read in
// the browser by the page's actions.

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'

/**
 * @param {string} lootId
 * @param {RequestInit & { next?: { revalidate?: number } }} [init] fetch caching options
 * @returns {Promise<import('@loot/shared').Loot | null>} null when there's no such loot (or it's a draft)
 */
export async function fetchPublicLoot(lootId, init) {
  const res = await fetch(`${API_URL}/v1/loot/${encodeURIComponent(lootId)}`, {
    headers: { Accept: 'application/json' },
    ...init,
  })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`The API answered ${res.status} for loot ${lootId}`)
  return (await res.json()).loot
}
