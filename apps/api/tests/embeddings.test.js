import { affinityOf, scoreLoot } from '@loot/shared'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLogger } from '../src/lib/logger.js'
import { scoreExpression } from '../src/modules/feed/score.js'
import {
  EMBEDDING_DIMENSIONS,
  EMBEDDING_MODEL,
  embedPendingLoot,
  lootText,
  unitVector,
  voyageFromEnv,
} from '../src/modules/loot/embeddings.js'
import { Loot } from '../src/modules/loot/loot.model.js'
import { ORIGIN, createLoot, north, signIn, signInBusiness, startTestServer, testEnv } from './helpers.js'

let server
const logger = createLogger(testEnv)

beforeAll(async () => {
  server = await startTestServer()
})
beforeEach(() => server.reset())
afterAll(() => server.stop())

/** A made-up embedding: weights on the first few of EMBEDDING_DIMENSIONS axes ("topics"). */
function vector(...weights) {
  const v = new Array(EMBEDDING_DIMENSIONS).fill(0)
  weights.forEach((w, i) => (v[i] = w))
  return unitVector(v)
}
const COFFEE = vector(1, 0, 0)
const SPA = vector(0, 1, 0)
const COFFEE_AND_CAKE = vector(0.9, 0, 0.3)

const setEmbedding = (lootId, embedding) => Loot.updateOne({ _id: lootId }, { embedding })
const embeddingOf = async (lootId) => (await Loot.findById(lootId).select('+embedding').lean()).embedding
const ids = (res) => res.body.items.map((item) => item.id)

describe('Voyage client', () => {
  it('is off without a key', () => {
    expect(voyageFromEnv({})).toBeNull()
  })

  it('asks for small document embeddings and returns them in input order', async () => {
    const fetch = vi.fn(async () =>
      Response.json({
        data: [
          { embedding: [0, 1], index: 1 },
          { embedding: [1, 0], index: 0 },
        ],
      }),
    )
    const voyage = voyageFromEnv({ VOYAGE_API_KEY: 'pa-test' }, fetch)
    expect(await voyage.embed(['a', 'b'])).toEqual([
      [1, 0],
      [0, 1],
    ])
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('https://api.voyageai.com/v1/embeddings')
    expect(init.headers.Authorization).toBe('Bearer pa-test')
    expect(JSON.parse(init.body)).toEqual({
      input: ['a', 'b'],
      model: EMBEDDING_MODEL,
      input_type: 'document',
      output_dimension: EMBEDDING_DIMENSIONS,
    })
  })

  it('throws with Voyage’s message on an error', async () => {
    const fetch = async () => Response.json({ detail: 'Invalid API key' }, { status: 401 })
    await expect(voyageFromEnv({ VOYAGE_API_KEY: 'x' }, fetch).embed(['a'])).rejects.toThrow(/401.*Invalid API key/)
  })
})

describe('embedding loot', () => {
  it('describes loot by its offer, not its business', () => {
    const text = lootText({
      title: 'Iced latte',
      offerText: '50% off',
      category: 'food_drink',
      tags: ['coffee', 'cold'],
      description: 'Half price till 6.',
    })
    expect(text).toBe('Iced latte\n50% off\nFood & drink\ncoffee, cold\nHalf price till 6.')
  })

  it('embeds live loot without an embedding, once, at length 1', async () => {
    const biz = await signInBusiness(server)
    const live = await createLoot(server, biz, { title: 'Iced latte' })
    const draft = await createLoot(server, biz, { status: 'draft' })
    const embed = vi.fn(async (texts) => texts.map(() => [3, 4]))

    expect(await embedPendingLoot({ voyage: { embed }, logger })).toEqual({ embedded: 1 })
    expect(embed.mock.calls[0][0][0]).toMatch(/^Iced latte\n/)
    expect(await embeddingOf(live.id)).toEqual([0.6, 0.8])
    expect(await embeddingOf(draft.id)).toBeUndefined()
    expect(await embedPendingLoot({ voyage: { embed }, logger })).toEqual({ embedded: 0 })
    expect(embed).toHaveBeenCalledOnce()
  })

  it('drops an embedding made from text that was edited meanwhile', async () => {
    const biz = await signInBusiness(server)
    const loot = await createLoot(server, biz)
    const embed = async (texts) => {
      await Loot.updateOne({ _id: loot.id }, { title: 'Edited while embedding' })
      return texts.map(() => [1, 0])
    }
    await embedPendingLoot({ voyage: { embed }, logger })
    expect(await embeddingOf(loot.id)).toBeUndefined()
  })

  it('clears the embedding when the text changes, and only then', async () => {
    const biz = await signInBusiness(server)
    const loot = await createLoot(server, biz)
    await setEmbedding(loot.id, COFFEE)
    const patch = (body) =>
      request(server.app)
        .patch(`/v1/loot/${loot.id}`)
        .set(...biz.auth)
        .send(body)
        .expect(200)

    const res = await patch({ totalQuantity: 50 })
    expect(res.body.loot.embedding).toBeUndefined()
    expect(await embeddingOf(loot.id)).toEqual(COFFEE)
    await patch({ description: 'Now with cake' })
    expect(await embeddingOf(loot.id)).toBeUndefined()
  })
})

describe('GET /v1/loot/:id/similar', () => {
  const similar = (lootId, query = {}) => request(server.app).get(`/v1/loot/${lootId}/similar`).query(query)

  it('without embeddings: the nearest live loot of the same category within 5 km', async () => {
    const shown = await createLoot(server, await signInBusiness(server), { category: 'food_drink' })
    const near = await createLoot(server, await signInBusiness(server, { at: north(1) }), { category: 'food_drink' })
    const nearer = await createLoot(server, await signInBusiness(server, { at: north(0.5) }), {
      category: 'food_drink',
    })
    await createLoot(server, await signInBusiness(server, { at: north(0.2) }), { category: 'wellness' })
    await createLoot(server, await signInBusiness(server, { at: north(8) }), { category: 'food_drink' })
    await createLoot(server, await signInBusiness(server, { at: north(0.3) }), {
      category: 'food_drink',
      status: 'draft',
    })

    const res = await similar(shown.id).expect(200)
    expect(ids(res)).toEqual([nearer.id, near.id])
    expect(res.body.items[0].distanceKm).toBeCloseTo(0.5, 2)
  })

  it('with embeddings: the most similar first, and nothing unrelated', async () => {
    const shown = await createLoot(server, await signInBusiness(server), { category: 'food_drink' })
    const cake = await createLoot(server, await signInBusiness(server, { at: north(2) }), { category: 'food_drink' })
    const latte = await createLoot(server, await signInBusiness(server, { at: north(3) }), { category: 'retail' })
    const spa = await createLoot(server, await signInBusiness(server, { at: north(0.5) }), { category: 'food_drink' })
    await setEmbedding(shown.id, COFFEE)
    await setEmbedding(cake.id, COFFEE_AND_CAKE)
    await setEmbedding(latte.id, COFFEE)
    await setEmbedding(spa.id, SPA)

    const res = await similar(shown.id).expect(200)
    expect(ids(res)).toEqual([latte.id, cake.id])
    expect(res.body.items[0].embedding).toBeUndefined()
  })

  it('measures distance from the viewer when asked, and hides drafts from others', async () => {
    const shown = await createLoot(server, await signInBusiness(server), { category: 'food_drink' })
    await createLoot(server, await signInBusiness(server, { at: north(1) }), { category: 'food_drink' })
    const res = await similar(shown.id, north(3)).expect(200)
    expect(res.body.items[0].distanceKm).toBeCloseTo(2, 1)
    await similar(shown.id, { latitude: 12 }).expect(400)

    const owner = await signInBusiness(server, { username: 'drafty' })
    const draft = await createLoot(server, owner, { status: 'draft' })
    await similar(draft.id).expect(404)
    await similar(draft.id)
      .set(...owner.auth)
      .expect(200)
  })
})

describe('taste in Nearby ranking', () => {
  it('scores taste in MongoDB like the shared formula', async () => {
    const now = Date.now()
    const radiusKm = 10
    const vectors = [COFFEE, COFFEE_AND_CAKE, SPA, null]
    for (const [i, embedding] of vectors.entries()) {
      const loot = await createLoot(server, await signInBusiness(server, { at: north(i + 0.5) }))
      if (embedding) await setEmbedding(loot.id, embedding)
    }
    const viewer = { followedBusinessIds: [], categoryShares: {}, taste: vector(1, 0, 0.1) }
    const rows = await Loot.aggregate([
      {
        $geoNear: {
          near: { type: 'Point', coordinates: [ORIGIN.longitude, ORIGIN.latitude] },
          key: 'location',
          distanceField: 'distanceMeters',
          spherical: true,
        },
      },
      { $addFields: { score: scoreExpression({ radiusKm, now, viewer }) } },
    ])
    expect(rows).toHaveLength(4)
    for (const row of rows) {
      const similarity = row.embedding ? row.embedding.reduce((sum, x, i) => sum + x * viewer.taste[i], 0) : null
      const affinity = affinityOf({ followed: false, categoryShare: 0, similarity })
      const expected = scoreLoot(
        { ...row, distanceKm: row.distanceMeters / 1000, radiusKm, createdAt: row.publishedAt, affinity },
        now,
      )
      expect(row.score).toBeCloseTo(expected, 10)
    }
  })

  it('lifts loot like what the viewer saved, only for them', async () => {
    const spa = await createLoot(server, await signInBusiness(server, { at: north(2) }), { category: 'retail' })
    const latte = await createLoot(server, await signInBusiness(server, { at: north(2.1) }), { category: 'retail' })
    const saved = await createLoot(server, await signInBusiness(server, { at: north(40) }), { category: 'wellness' })
    await setEmbedding(spa.id, SPA)
    await setEmbedding(latte.id, COFFEE_AND_CAKE)
    await setEmbedding(saved.id, COFFEE)

    const viewer = await signIn(server)
    const nearby = (session) => {
      const req = request(server.app).get('/v1/feed/nearby').query(ORIGIN)
      return (session ? req.set(...session.auth) : req).expect(200)
    }
    expect(ids(await nearby(viewer))).toEqual([spa.id, latte.id])
    await request(server.app)
      .put(`/v1/loot/${saved.id}/save`)
      .set(...viewer.auth)
      .expect(200)
    const res = await nearby(viewer)
    expect(ids(res)).toEqual([latte.id, spa.id])
    expect(res.body.items[0].embedding).toBeUndefined()
    expect(ids(await nearby())).toEqual([spa.id, latte.id])
  })
})
