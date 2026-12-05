// k6 load test for the Loot API. Two scenarios:
//   claim_race   every prepared user claims the same limited-stock loot at the same moment. Exactly
//                `stock` claims may win; the rest must get 409 loot_sold_out. Fails if the loot oversells.
//   nearby_feed  after the race, FEED_RATE Nearby feed requests a second (half signed in) for
//                FEED_DURATION, from points around the prepared area. Fails if p95 latency passes 300 ms.
//
// Prepare the data first (it writes load/.data.json), then run k6 against a running API:
//   npm run load:prepare --workspace=apps/api
//   k6 run apps/api/load/k6.js
//   docker run --rm -v "$PWD/apps/api/load:/load" -e BASE_URL=http://host.docker.internal:4000 grafana/k6 run /load/k6.js
// Settings: BASE_URL (default http://localhost:4000), FEED_RATE (default 50), FEED_DURATION (default 1m).

import { check } from 'k6'
import exec from 'k6/execution'
import http from 'k6/http'
import { Counter } from 'k6/metrics'

const data = JSON.parse(open('./.data.json'))
const BASE_URL = (__ENV.BASE_URL || 'http://localhost:4000').replace(/\/$/, '')
const FEED_RATE = Number(__ENV.FEED_RATE || 50)
const FEED_DURATION = __ENV.FEED_DURATION || '1m'
const winners = Math.min(data.stock, data.tokens.length)

const claimsWon = new Counter('claims_won')
const oversold = new Counter('claims_oversold')

export const options = {
  scenarios: {
    claim_race: {
      executor: 'per-vu-iterations',
      exec: 'claimRace',
      vus: data.tokens.length,
      iterations: 1,
      maxDuration: '1m',
    },
    nearby_feed: {
      executor: 'constant-arrival-rate',
      exec: 'nearbyFeed',
      startTime: '10s',
      rate: FEED_RATE,
      timeUnit: '1s',
      duration: FEED_DURATION,
      preAllocatedVUs: Math.max(10, FEED_RATE),
      maxVUs: Math.max(50, FEED_RATE * 4),
    },
  },
  thresholds: {
    claims_oversold: ['count==0'],
    claims_won: [`count==${winners}`],
    'checks{scenario:claim_race}': ['rate==1'],
    'http_req_duration{scenario:claim_race}': ['p(95)<1000'],
    'checks{scenario:nearby_feed}': ['rate>0.99'],
    'http_req_failed{scenario:nearby_feed}': ['rate<0.01'],
    'http_req_duration{scenario:nearby_feed}': ['p(95)<300'],
  },
}

const auth = (token) => ({ Authorization: `Bearer ${token}` })

export function setup() {
  if (Date.parse(data.tokensExpireAt) < Date.now() + 2 * 60_000) {
    exec.test.abort('The prepared tokens expire within 2 minutes: run load/prepare.js again')
  }
}

export function claimRace() {
  // One iteration per VU, so the scenario's iteration number picks a distinct user.
  const token = data.tokens[exec.scenario.iterationInTest]
  const res = http.post(`${BASE_URL}/v1/loot/${data.raceLootId}/claim`, null, {
    headers: auth(token),
    responseCallback: http.expectedStatuses(201, 409),
    tags: { name: 'claim' },
  })
  if (res.status === 201) claimsWon.add(1)
  check(res, {
    'claim wins or is sold out': (r) =>
      r.status === 201 || (r.status === 409 && r.json('error.code') === 'loot_sold_out'),
  })
}

export function nearbyFeed() {
  // Points up to about 3 km from the centre, so requests cover different geo cells.
  const latitude = data.latitude + (Math.random() - 0.5) * 0.05
  const longitude = data.longitude + (Math.random() - 0.5) * 0.05
  const signedIn = Math.random() < 0.5
  const res = http.get(
    `${BASE_URL}/v1/feed/nearby?latitude=${latitude.toFixed(5)}&longitude=${longitude.toFixed(5)}&radiusKm=5&limit=20`,
    {
      headers: signedIn ? auth(data.tokens[Math.floor(Math.random() * data.tokens.length)]) : {},
      tags: { name: 'nearby' },
    },
  )
  check(res, { 'nearby lists loot': (r) => r.status === 200 && r.json('items').length > 0 })
}

export function teardown() {
  const res = http.get(`${BASE_URL}/v1/loot/${data.raceLootId}`, { tags: { name: 'race loot' } })
  const claimCount = res.json('loot.claimCount')
  if (claimCount > data.stock) oversold.add(claimCount - data.stock)
  console.log(`Race loot: ${claimCount} claimed of ${data.stock} in stock`)
}
