'use client'

// Plans and boosts: the business's plan and usage, Pro (prepaid, paid here with Razorpay) and
// recent payments. The Android app shows the plan but sells nothing (Google Play's payments policy).

import Link from 'next/link'
import { Check, Loader2 } from 'lucide-react'
import clsx from 'clsx'
import { BOOST_PACKS, PLAN_LIMITS, PRO_PLANS, formatRupees } from '@loot/shared/models'
import { SetUpBusinessPrompt } from '@/components/pro/form'
import { useBilling, usePurchase } from '@/hooks/use-billing'
import { useAuthStore } from '@/stores/auth'

const dateLabel = (iso) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

const PRO_PERKS = [
  'No limit on live loot (free: 3 at a time)',
  `Up to ${PLAN_LIMITS.pro.branches} branches (free: 1)`,
  'Analytics for the last 30 and 90 days (free: 7)',
  `${PLAN_LIMITS.pro.boostCreditsPerMonth} boost credits a month (24 hours each)`,
]

const button =
  'inline-flex w-full items-center justify-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-50'

function Usage({ label, used, limit }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className="text-white/60">{label}</span>
      <span className="font-semibold text-white tabular-nums">
        {limit == null ? `${used} (no limit)` : `${used} of ${limit}`}
      </span>
    </div>
  )
}

function CurrentPlan({ billing }) {
  const pro = billing.tier === 'pro'
  return (
    <section
      aria-label="Your plan"
      className="space-y-3 rounded-2xl bg-[var(--surface,_#161618)] p-4 ring-1 ring-white/5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold text-white">{pro ? 'Pro' : 'Free plan'}</h2>
        {pro && <span className="text-sm text-white/60">Until {dateLabel(billing.proUntil)}</span>}
      </div>
      <Usage label="Live loot" used={billing.liveLoot} limit={billing.limits.liveLoot} />
      <Usage label="Branches" used={billing.branches} limit={billing.limits.branches} />
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-white/60">Analytics</span>
        <span className="font-semibold text-white">Last {billing.limits.analyticsDays} days</span>
      </div>
      {pro && (
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <span className="text-white/60">Boost credits</span>
          <span className="font-semibold text-white">
            {billing.boostCredits} left
            {billing.creditsResetAt && (
              <span className="font-normal text-white/55">
                {' '}
                · {PLAN_LIMITS.pro.boostCreditsPerMonth} more on {dateLabel(billing.creditsResetAt)}
              </span>
            )}
          </span>
        </div>
      )}
    </section>
  )
}

function PlanCard({ plan, billing, purchase }) {
  const pro = billing.tier === 'pro'
  const buying = purchase.isPending && purchase.variables?.productId === plan.productId
  const perMonth = plan.months > 1 ? Math.round(plan.pricePaise / plan.months / 100) * 100 : null
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-[var(--surface,_#161618)] p-4 ring-1 ring-white/5">
      <div>
        <h3 className="font-semibold text-white">{plan.label}</h3>
        <p className="mt-1 text-2xl font-bold text-white tabular-nums">
          {formatRupees(plan.pricePaise)}
        </p>
        <p className="text-xs text-white/55">
          {perMonth ? `${formatRupees(perMonth)} a month, paid once` : 'Paid once'}
        </p>
      </div>
      <button
        type="button"
        disabled={!billing.checkout.enabled || purchase.isPending}
        onClick={() => purchase.mutate({ productId: plan.productId })}
        className={clsx(
          button,
          plan.months > 1
            ? 'bg-[var(--accent,_#ff4d6d)] text-black hover:brightness-110'
            : 'bg-white/10 text-white hover:bg-white/15'
        )}
      >
        {buying && <Loader2 size={14} className="animate-spin" aria-hidden />}
        {pro ? `Add ${plan.months > 1 ? 'a year' : 'a month'}` : 'Get Pro'}
      </button>
    </div>
  )
}

export default function PlansPage() {
  const businessId = useAuthStore((s) => s.profile?.businessId)
  const billingQuery = useBilling(!!businessId)
  const purchase = usePurchase()
  const billing = billingQuery.data

  if (!businessId) return <SetUpBusinessPrompt title="Plans and boosts" />

  return (
    <div className="max-w-2xl space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-white">Plans and boosts</h1>
        <p className="text-sm text-white/55">
          Pro is paid once for a month or a year and doesn&apos;t renew on its own.
        </p>
      </header>

      {billingQuery.isError ? (
        <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm text-red-300">
          Your plan didn&apos;t load. {billingQuery.error.message}
        </p>
      ) : !billing ? (
        <div className="h-40 animate-pulse rounded-2xl bg-white/5" aria-hidden />
      ) : (
        <>
          {purchase.data && (
            <p
              role="status"
              className="rounded-xl bg-[var(--accent-2,_#c4ff3b)]/10 p-3 text-sm text-white"
            >
              Payment received.{' '}
              {purchase.data.tier === 'pro' &&
                `Pro is on until ${dateLabel(purchase.data.proUntil)}.`}
            </p>
          )}
          {purchase.isError && (
            <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm text-red-300">
              {purchase.error.message}
            </p>
          )}

          <CurrentPlan billing={billing} />

          <section aria-labelledby="pro-heading" className="space-y-3">
            <h2
              id="pro-heading"
              className="text-sm font-semibold tracking-wide text-white/55 uppercase"
            >
              Pro
            </h2>
            <ul className="space-y-1.5">
              {PRO_PERKS.map((perk) => (
                <li key={perk} className="flex items-start gap-2 text-sm text-white/80">
                  <Check
                    size={16}
                    className="mt-0.5 shrink-0 text-[var(--accent-2,_#c4ff3b)]"
                    aria-hidden
                  />
                  {perk}
                </li>
              ))}
            </ul>
            <div className="grid gap-3 sm:grid-cols-2">
              {PRO_PLANS.map((plan) => (
                <PlanCard key={plan.productId} plan={plan} billing={billing} purchase={purchase} />
              ))}
            </div>
            {!billing.checkout.enabled && (
              <p className="text-sm text-white/55">Payments aren&apos;t set up yet.</p>
            )}
          </section>

          <section aria-labelledby="boost-heading" className="space-y-2">
            <h2
              id="boost-heading"
              className="text-sm font-semibold tracking-wide text-white/55 uppercase"
            >
              Boosts
            </h2>
            <p className="text-sm text-white/70">
              A boost moves one live loot up in nearby feeds and marks it as Promoted:{' '}
              {BOOST_PACKS.map((p) => `${p.label} for ${formatRupees(p.pricePaise)}`).join(', ')}.
              It ends when the loot does. Boost from{' '}
              <Link href="/pro/dashboard" className="font-semibold text-white underline">
                My loot
              </Link>
              .
            </p>
          </section>

          {billing.payments.length > 0 && (
            <section aria-labelledby="payments-heading" className="space-y-2">
              <h2
                id="payments-heading"
                className="text-sm font-semibold tracking-wide text-white/55 uppercase"
              >
                Payments
              </h2>
              <ul className="divide-y divide-white/5 rounded-2xl bg-[var(--surface,_#161618)] ring-1 ring-white/5">
                {billing.payments.map((p) => (
                  <li
                    key={p.paymentId}
                    className="flex items-baseline justify-between gap-3 p-3 text-sm"
                  >
                    <span className="text-white">{p.label}</span>
                    <span className="text-white/60 tabular-nums">
                      {formatRupees(p.amountPaise)} · {dateLabel(p.paidAt)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  )
}
