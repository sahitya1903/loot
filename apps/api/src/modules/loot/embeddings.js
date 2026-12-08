// Text embeddings of live loot, for recommendations: "More like this nearby" and the taste part of a viewer's
// Nearby affinity. Voyage AI makes them (voyage-4-lite, 256 numbers); they're stored on the loot, scaled to length 1
// so a dot product is the cosine similarity.
//
// Why not Atlas Vector Search: every loot query is bounded by distance first ($geoNear: a few hundred live loot at
// most), approximate vector search can't filter by distance, and an exact dot product over that set runs on any
// MongoDB (local, tests). Vector Search, or Atlas's Automated Embedding, is the upgrade for city-wide recommendations.
//
// The `embeddings` lifecycle job (every minute) embeds live loot that has none: just published, or edited, since
// an edit to the text below clears the embedding (loot.routes.js). Off without VOYAGE_API_KEY: "More like this"
// falls back to the same category, and taste adds nothing.

import { LIVE_LOOT_STATUSES, categoryLabel } from '@loot/shared'
import { Loot } from './loot.model.js'

export const EMBEDDING_MODEL = 'voyage-4-lite'
export const EMBEDDING_DIMENSIONS = 256
/** The loot fields an embedding is made from: changing one clears it. */
export const EMBEDDED_FIELDS = ['title', 'offerText', 'category', 'tags', 'description']
/** Loot embedded per run (one Voyage request). */
const BATCH = 100
const VOYAGE_URL = 'https://api.voyageai.com/v1/embeddings'

/**
 * The Voyage client, or null without VOYAGE_API_KEY.
 * @returns {{ embed: (texts: string[]) => Promise<number[][]> } | null}
 */
export function voyageFromEnv(env, fetchImpl = fetch) {
  if (!env.VOYAGE_API_KEY) return null
  return {
    async embed(texts) {
      const res = await fetchImpl(VOYAGE_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.VOYAGE_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: texts,
          model: EMBEDDING_MODEL,
          input_type: 'document',
          output_dimension: EMBEDDING_DIMENSIONS,
        }),
        signal: AbortSignal.timeout(20_000),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(`Voyage embeddings failed (${res.status}): ${json.detail ?? ''}`)
      return [...json.data].sort((a, b) => a.index - b.index).map((d) => d.embedding)
    },
  }
}

/** What a loot is about, as one text. The business name is left out, so similar means similar offers. */
export function lootText(loot) {
  return [loot.title, loot.offerText, categoryLabel(loot.category), (loot.tags ?? []).join(', '), loot.description]
    .filter(Boolean)
    .join('\n')
    .slice(0, 2000)
}

/** The vector scaled to length 1 (null for a zero or missing vector). */
export function unitVector(vector) {
  const length = Math.hypot(...(vector ?? []))
  return length > 0 ? vector.map((x) => x / length) : null
}

/**
 * Embeds up to BATCH live loot that have no embedding.
 * @param {{ voyage: { embed: Function }, logger: import('pino').Logger }} deps
 * @returns {Promise<{ embedded: number }>}
 */
export async function embedPendingLoot({ voyage, logger }) {
  const pending = await Loot.find({
    status: { $in: LIVE_LOOT_STATUSES },
    expiryAt: { $gt: new Date() },
    embedding: { $exists: false },
  })
    .select(EMBEDDED_FIELDS.join(' '))
    .limit(BATCH)
    .lean()
  if (pending.length === 0) return { embedded: 0 }

  const vectors = await voyage.embed(pending.map(lootText))
  await Loot.bulkWrite(
    pending.map((loot, i) => ({
      // Only if it wasn't edited meanwhile: an edit clears the embedding, and the text sent here is stale.
      updateOne: {
        filter: { _id: loot._id, embedding: { $exists: false }, ...textFilter(loot) },
        update: { $set: { embedding: unitVector(vectors[i]) } },
      },
    })),
  )
  logger.debug({ embedded: pending.length }, 'Embedded loot')
  return { embedded: pending.length }
}

/** Matches the loot only while its embedded fields still hold these values. */
function textFilter(loot) {
  return Object.fromEntries(EMBEDDED_FIELDS.map((field) => [field, loot[field] ?? null]))
}

/**
 * MongoDB expression: the dot product of an embedding field and a vector (cosine, as both have length 1), or
 * null when the loot has no embedding of the same size.
 * @param {string} field e.g. '$embedding'
 * @param {number[]} vector
 */
export function similarityExpression(field, vector) {
  return {
    $cond: [
      { $eq: [{ $size: { $ifNull: [field, []] } }, vector.length] },
      {
        $reduce: {
          input: { $zip: { inputs: [field, { $literal: vector }] } },
          initialValue: 0,
          in: { $add: ['$$value', { $multiply: [{ $arrayElemAt: ['$$this', 0] }, { $arrayElemAt: ['$$this', 1] }] }] },
        },
      },
      null,
    ],
  }
}
