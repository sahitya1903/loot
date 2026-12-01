import { describe, expect, it } from 'vitest'
import { axisTicks, compactNumber, dayLabel, ratePercent } from './models.js'
import { AnalyticsQuery } from './schemas.js'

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
