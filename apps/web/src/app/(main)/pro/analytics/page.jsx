'use client'

// A business's analytics: totals for the last 7, 30 or 90 days, one metric per day, and the loot
// that did best. Same numbers as the app's Analytics screen (GET /v1/businesses/me/analytics),
// grouped by calendar day in this browser's time zone.

import { useState } from 'react'
import Link from 'next/link'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { getBusinessAnalytics, queryKeys } from '@loot/shared/api'
import {
  ANALYTICS_RANGES,
  axisTicks,
  compactNumber,
  dayLabel,
  ratePercent,
  statusLabel,
} from '@loot/shared/models'
import { useBilling } from '@/hooks/use-billing'
import { useAuthStore } from '@/stores/auth'
import { Chip, SetUpBusinessPrompt } from '@/components/pro/form'

const METRICS = [
  { key: 'views', label: 'Views', noun: 'views' },
  { key: 'saves', label: 'Saves', noun: 'saves' },
  { key: 'claims', label: 'Claims', noun: 'claims' },
  { key: 'redemptions', label: 'Redeemed', noun: 'redeemed' },
  { key: 'shares', label: 'Shares', noun: 'shares' },
]

const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || undefined

export default function AnalyticsPage() {
  const businessId = useAuthStore((s) => s.profile?.businessId)
  const [days, setDays] = useState(ANALYTICS_RANGES[0])
  const [metric, setMetric] = useState('claims')
  const [timeZone] = useState(browserTimeZone)
  // Longer ranges are Pro; until the plan loads, every range shows (the API checks anyway).
  const maxDays = useBilling(!!businessId).data?.limits.analyticsDays ?? Infinity

  const query = useQuery({
    queryKey: queryKeys.business.analytics(days, timeZone),
    queryFn: () => getBusinessAnalytics({ days, timeZone }),
    enabled: !!businessId,
    // A new range keeps the old numbers on screen (dimmed) until it loads.
    placeholderData: keepPreviousData,
  })
  const data = query.data?.analytics

  if (!businessId) return <SetUpBusinessPrompt title="Analytics" />

  return (
    <div className="max-w-3xl space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-white">Analytics</h1>
        <p className="text-sm text-white/55">
          How people nearby found, saved and claimed your loot.
        </p>
      </header>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Period">
        {ANALYTICS_RANGES.map((range) =>
          range > maxDays ? (
            <Link
              key={range}
              href="/pro/plans"
              className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-3 py-1.5 text-sm text-white/55 ring-1 ring-white/10 hover:bg-white/10"
            >
              Last {range} days
              <span className="rounded-full bg-[var(--accent-2,_#c4ff3b)] px-1.5 text-[10px] font-bold text-black">
                PRO
              </span>
            </Link>
          ) : (
            <Chip
              key={range}
              label={`Last ${range} days`}
              selected={days === range}
              onClick={() => setDays(range)}
            />
          )
        )}
      </div>

      {query.isError ? (
        <p className="rounded-xl bg-red-500/10 p-3 text-sm text-red-300">
          Analytics didn&apos;t load. {query.error.message}
        </p>
      ) : !data ? (
        <div className="space-y-3" aria-hidden>
          <div className="h-24 animate-pulse rounded-2xl bg-zinc-800/60" />
          <div className="h-64 animate-pulse rounded-2xl bg-zinc-800/60" />
        </div>
      ) : (
        <div
          className={clsx('space-y-5 transition-opacity', query.isPlaceholderData && 'opacity-50')}
        >
          <Totals totals={data.totals} />
          <section className="space-y-3 rounded-2xl bg-[var(--surface,_#161618)] p-4 ring-1 ring-white/5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">
                {METRICS.find((m) => m.key === metric).label} per day
              </h2>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show per day">
                {METRICS.map((m) => (
                  <Chip
                    key={m.key}
                    label={m.label}
                    selected={metric === m.key}
                    onClick={() => setMetric(m.key)}
                  />
                ))}
              </div>
            </div>
            <DailyColumns daily={data.daily} metric={METRICS.find((m) => m.key === metric)} />
            <DailyTable daily={data.daily} />
          </section>
          <TopLoot loot={data.topLoot} />
          <p className="text-xs text-white/45">
            All time: {compactNumber(data.lifetime.views)} views ·{' '}
            {compactNumber(data.lifetime.claims)} claims ·{' '}
            {compactNumber(data.lifetime.redemptions)} redeemed · {data.lifetime.liveLoot} live now.
            Days follow your time zone ({data.timeZone}).
          </p>
        </div>
      )}
    </div>
  )
}

/** Stat tiles for the period, with the two rates a business acts on. */
function Totals({ totals }) {
  const tiles = [
    { label: 'Views', value: totals.views },
    { label: 'Saves', value: totals.saves },
    {
      label: 'Claims',
      value: totals.claims,
      rate: ratePercent(totals.claims, totals.views),
      of: 'of views',
    },
    {
      label: 'Redeemed',
      value: totals.redemptions,
      rate: ratePercent(totals.redemptions, totals.claims),
      of: 'of claims',
    },
    { label: 'Shares', value: totals.shares },
  ]
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {tiles.map((tile) => (
        <div
          key={tile.label}
          className="rounded-2xl bg-[var(--surface,_#161618)] p-3 ring-1 ring-white/5"
        >
          <dt className="text-xs text-white/55">{tile.label}</dt>
          <dd className="mt-1 text-2xl font-semibold text-white">{compactNumber(tile.value)}</dd>
          {tile.rate && (
            <dd className="text-xs text-white/55">
              {tile.rate} {tile.of}
            </dd>
          )}
        </div>
      ))}
    </dl>
  )
}

const PLOT_HEIGHT = 160
// A slightly deeper coral than var(--accent), which is too light for a data mark on the card
// surface; this one is checked for it.
const COLUMN_COLOR = '#ff4d6d'

/**
 * One column per day for one metric: a single series in coral, columns at most 24px wide
 * with a 4px rounded top, hairline gridlines at clean ticks, and the first and last dates on the
 * axis. Every column shows its date and value on hover or keyboard focus.
 */
function DailyColumns({ daily, metric }) {
  const [active, setActive] = useState(null)
  const values = daily.map((day) => day[metric.key])
  const ticks = axisTicks(Math.max(0, ...values))
  const top = ticks.at(-1)
  const shown = active == null ? null : daily[active]

  return (
    // pt-9 is the tooltip's band, so it never covers the metric chips or the tallest column.
    <figure className="space-y-2 pt-9">
      <div className="flex gap-2">
        <div
          className="relative w-8 shrink-0 text-right text-[10px] text-white/45 tabular-nums"
          style={{ height: PLOT_HEIGHT }}
          aria-hidden
        >
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute right-0"
              style={{ bottom: `${(tick / top) * 100}%`, transform: 'translateY(50%)' }}
            >
              {compactNumber(tick)}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1" style={{ height: PLOT_HEIGHT }}>
          {ticks.map((tick) => (
            <div
              key={tick}
              className="absolute inset-x-0 h-px bg-white/10"
              style={{ bottom: `${(tick / top) * 100}%` }}
              aria-hidden
            />
          ))}
          <div
            className="absolute inset-0 flex items-end gap-[2px]"
            onPointerLeave={() => setActive(null)}
          >
            {daily.map((day, index) => {
              const value = day[metric.key]
              return (
                <button
                  key={day.date}
                  type="button"
                  className="group flex h-full min-w-0 flex-1 items-end justify-center focus:outline-none"
                  aria-label={`${dayLabel(day.date)}: ${value} ${metric.noun}`}
                  onPointerEnter={() => setActive(index)}
                  onFocus={() => setActive(index)}
                  onBlur={() => setActive(null)}
                >
                  <span
                    className={clsx(
                      'block w-full max-w-6 rounded-t-[4px] transition',
                      active === index ? 'brightness-125' : 'group-focus-visible:brightness-125'
                    )}
                    style={{ height: `${(value / top) * 100}%`, background: COLUMN_COLOR }}
                  />
                </button>
              )
            })}
          </div>
          {shown && (
            <div
              aria-hidden
              className="pointer-events-none absolute -top-1 rounded-lg bg-black/90 px-2.5 py-1.5 text-xs whitespace-nowrap shadow-lg ring-1 ring-white/10"
              style={{
                left: `${((active + 0.5) / daily.length) * 100}%`,
                transform: `translate(${active > daily.length / 2 ? '-100%' : '0'}, -100%)`,
              }}
            >
              <span className="font-semibold text-white">{shown[metric.key]}</span>{' '}
              <span className="text-white/60">
                {metric.noun} · {dayLabel(shown.date)}
              </span>
            </div>
          )}
        </div>
      </div>
      <figcaption className="flex justify-between pl-10 text-[10px] text-white/45">
        <span>{dayLabel(daily[0].date)}</span>
        <span>{dayLabel(daily.at(-1).date)} (today)</span>
      </figcaption>
    </figure>
  )
}

/** The table view: every day and every metric, for anyone who'd rather read than hover. */
function DailyTable({ daily }) {
  return (
    <details className="text-sm text-white/70">
      <summary className="cursor-pointer text-xs text-white/55 hover:text-white">
        See the numbers
      </summary>
      <div className="mt-2 max-h-72 overflow-auto">
        <table className="w-full text-right text-xs tabular-nums">
          <thead className="text-white/45">
            <tr>
              <th className="py-1 text-left font-normal">Day</th>
              {METRICS.map((m) => (
                <th key={m.key} className="py-1 font-normal">
                  {m.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...daily].reverse().map((day) => (
              <tr key={day.date} className="border-t border-white/5">
                <td className="py-1 text-left">{dayLabel(day.date)}</td>
                {METRICS.map((m) => (
                  <td key={m.key} className="py-1">
                    {day[m.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

/** The most claimed loot in the period, with how often a view turned into a claim. */
function TopLoot({ loot }) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-white">Top loot</h2>
      {loot.length ? (
        <ol className="divide-y divide-white/5 rounded-2xl bg-[var(--surface,_#161618)] ring-1 ring-white/5">
          {loot.map((item) => (
            <li key={item.lootId} className="flex items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <Link
                  href={`/loot/${item.lootId}`}
                  className="block truncate text-sm font-medium text-white hover:underline"
                >
                  {item.title}
                </Link>
                <p className="text-xs text-white/45">
                  {statusLabel(item.status)} · {compactNumber(item.views)} views ·{' '}
                  {compactNumber(item.saves)} saves
                </p>
              </div>
              <div className="text-right">
                <p className="text-sm font-semibold text-white">
                  {compactNumber(item.claims)} claims
                </p>
                <p className="text-xs text-white/45">
                  {ratePercent(item.claims, item.views) ?? '–'} of views · {item.redemptions}{' '}
                  redeemed
                </p>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-white/55">
          Nothing yet in these days. Views, saves and claims show up here as people find your loot.
        </p>
      )}
    </section>
  )
}
