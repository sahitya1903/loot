import { describe, expect, it } from 'vitest'
import { axisTicks, compactNumber, dayLabel, findProduct, formatRupees, planTier, ratePercent } from './models.js'
import { AnalyticsQuery, CheckoutBody, VerifyCheckoutBody } from './schemas.js'

describe('analytics helpers', () => {
  it('writes counts compactly without rounding up to the next unit', () => {
    expect([0, 940, 1520, 9999, 12_400, 999_499, 999_999, 3_400_000].map(compactNumber)).toEqual([
      '0',
      '940',
      '1.5K',
      '10K',
      '12K',
      '999K',
      '1M',
      '3.4M',
    ])
  })

  it('gives rates as short percentages, or null with nothing to divide by', () => {
    expect(ratePercent(76, 1520)).toBe('5%')
    expect(ratePercent(3, 40)).toBe('7.5%')
    expect(ratePercent(19, 76)).toBe('25%')
    expect(ratePercent(0, 5)).toBe('0%')
    expect(ratePercent(2, 0)).toBeNull()
  })

  it('labels analytics days', () => {
    expect(dayLabel('2026-12-03')).toBe('3 Dec')
    expect(dayLabel('2027-01-31')).toBe('31 Jan')
  })

  it('picks clean whole-number axis ticks that cover the data', () => {
    expect(axisTicks(0)).toEqual([0, 1, 2, 3, 4])
    expect(axisTicks(7)).toEqual([0, 2, 4, 6, 8])
    expect(axisTicks(97)).toEqual([0, 25, 50, 75, 100])
    expect(axisTicks(1234)).toEqual([0, 500, 1000, 1500, 2000])
    for (const max of [1, 13, 55, 380, 9_999]) {
      const ticks = axisTicks(max)
      expect(ticks.at(-1)).toBeGreaterThanOrEqual(max)
      expect(ticks.every(Number.isInteger)).toBe(true)
    }
  })

  it('accepts the offered ranges and real time zones only', () => {
    expect(AnalyticsQuery.parse({})).toEqual({ days: 7, timeZone: 'Asia/Kolkata' })
    expect(AnalyticsQuery.parse({ days: '90', timeZone: 'Europe/London' })).toEqual({
      days: 90,
      timeZone: 'Europe/London',
    })
    expect(AnalyticsQuery.safeParse({ days: '14' }).success).toBe(false)
    expect(AnalyticsQuery.safeParse({ timeZone: 'Mars/Base' }).success).toBe(false)
  })
})

describe('plans and prices', () => {
  it('writes rupees with Indian digit grouping', () => {
    expect([4_900, 14_950, 499_900, 14_999_900, 100].map(formatRupees)).toEqual([
      '₹49',
      '₹149.50',
      '₹4,999',
      '₹1,49,999',
      '₹1',
    ])
  })

  it('finds products by id and tells plans from boosts', () => {
    expect(findProduct('boost_24h')).toMatchObject({ kind: 'boost', hours: 24, pricePaise: 14_900 })
    expect(findProduct('pro_year')).toMatchObject({ kind: 'pro', months: 12 })
    expect(findProduct('nope')).toBeNull()
  })

  it('is Pro only while proUntil is ahead', () => {
    const now = Date.parse('2026-12-09T10:00:00Z')
    expect(planTier(null, now)).toBe('free')
    expect(planTier('2026-12-09T09:59:59Z', now)).toBe('free')
    expect(planTier('2026-12-10T00:00:00Z', now)).toBe('pro')
  })

  it('checks checkout bodies: a boost needs its loot, a plan takes none', () => {
    const lootId = 'a'.repeat(24)
    expect(CheckoutBody.safeParse({ productId: 'boost_6h', lootId }).success).toBe(true)
    expect(CheckoutBody.safeParse({ productId: 'boost_6h' }).success).toBe(false)
    expect(CheckoutBody.safeParse({ productId: 'pro_month' }).success).toBe(true)
    expect(CheckoutBody.safeParse({ productId: 'pro_month', lootId }).success).toBe(false)
    expect(CheckoutBody.safeParse({ productId: 'free_money' }).success).toBe(false)
    expect(
      VerifyCheckoutBody.safeParse({ orderId: 'order_Ab12', paymentId: 'pay_Cd34', signature: 'f'.repeat(64) }).success,
    ).toBe(true)
    expect(
      VerifyCheckoutBody.safeParse({ orderId: 'order_Ab12', paymentId: 'pay_Cd34', signature: 'nope' }).success,
    ).toBe(false)
  })
})
