'use client'

// A business's public page: profile, live loot and reviews. People who redeemed loot here can review it
// (once; writing again replaces it).

import { useState } from 'react'
import { useParams } from 'next/navigation'
import { useInfiniteQuery, useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  deleteReview,
  followBusiness,
  getBusiness,
  getBusinessLoot,
  getBusinessReviews,
  queryKeys,
  saveReview,
  unfollowBusiness,
} from '@loot/shared/api'
import { REVIEW_MAX_LENGTH, categoryLabel, formatRating } from '@loot/shared/models'
import { LootCard } from '@/components/loot/LootCard'
import { ReportButton } from '@/components/ReportButton'
import { useAuth } from '@/hooks/use-auth'
import { BadgeCheck, Loader2, MapPin, Star, Users } from 'lucide-react'
import clsx from 'clsx'

export default function BusinessProfilePage() {
  const params = useParams()
  const businessId = params?.id ?? ''
  const qc = useQueryClient()
  const { profile } = useAuth()

  const businessQ = useQuery({
    queryKey: queryKeys.business.detail(businessId),
    enabled: !!businessId,
    queryFn: () => getBusiness({ businessId }),
  })

  const lootsQ = useQuery({
    queryKey: queryKeys.business.loots(businessId),
    enabled: !!businessId,
    queryFn: () => getBusinessLoot({ businessId, status: 'all_active', limit: 24 }),
  })

  const follow = useMutation({
    mutationFn: ({ following }) =>
      following ? followBusiness({ businessId }) : unfollowBusiness({ businessId }),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.business.detail(businessId) }),
  })

  if (businessQ.isLoading || !businessQ.data?.business) {
    return <div className="h-40 w-full animate-pulse rounded-2xl bg-zinc-800/60" />
  }

  const b = businessQ.data.business
  const isFollowing = !!businessQ.data.isFollowing

  return (
    <div className="space-y-6">
      <header className="overflow-hidden rounded-2xl bg-[var(--surface,_#161618)] ring-1 ring-white/5">
        {b.banner ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={b.banner} alt="" className="h-32 w-full object-cover" />
        ) : (
          <div className="h-24 w-full bg-gradient-to-br from-[var(--accent,_#ff4d6d)]/30 to-[var(--accent-2,_#c4ff3b)]/20" />
        )}
        <div className="-mt-8 flex items-end gap-3 p-4">
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-white/10 ring-2 ring-[var(--surface,_#161618)]">
            {b.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={b.logo} alt={b.businessName} className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full w-full items-center justify-center text-lg font-semibold text-white/70">
                {b.businessName.slice(0, 2).toUpperCase()}
              </span>
            )}
          </div>
          <div className="flex-1 pb-1">
            <div className="flex items-center gap-1.5">
              <h1 className="text-xl font-bold text-white">{b.businessName}</h1>
              {b.verified && (
                <BadgeCheck
                  size={18}
                  className="text-[var(--accent,_#ff4d6d)]"
                  aria-label="Verified"
                />
              )}
            </div>
            <div className="text-sm text-white/55">@{b.username}</div>
          </div>
          <button
            type="button"
            onClick={() => follow.mutate({ following: !isFollowing })}
            disabled={follow.isPending}
            className={clsx(
              'rounded-full px-4 py-2 text-sm font-semibold transition active:scale-[0.97]',
              isFollowing
                ? 'border border-white/15 bg-transparent text-white hover:bg-white/5'
                : 'bg-[var(--accent,_#ff4d6d)] text-black hover:brightness-110'
            )}
          >
            {isFollowing ? 'Following' : 'Follow'}
          </button>
        </div>

        {b.about && <p className="px-4 pb-3 text-sm text-white/75">{b.about}</p>}

        <div className="flex items-center gap-4 border-t border-white/5 px-4 py-3 text-xs text-white/65">
          <span className="inline-flex items-center gap-1.5">
            <Users size={12} aria-hidden />
            {b.followersCount} following
          </span>
          {b.rating?.count > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <Star size={12} className="fill-amber-300 text-amber-300" aria-hidden />
              {formatRating(b.rating.average)} ({b.rating.count})
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <MapPin size={12} aria-hidden />
            {b.branchLocations.length} {b.branchLocations.length === 1 ? 'location' : 'locations'}
          </span>
          <span className="ml-auto rounded-full bg-white/5 px-2 py-0.5">
            {categoryLabel(b.category)}
          </span>
        </div>
      </header>

      <section>
        <h2 className="mb-3 text-sm font-semibold tracking-wide text-white/50 uppercase">
          Active loot
        </h2>
        {lootsQ.isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="aspect-[4/5] animate-pulse rounded-2xl bg-zinc-800/60" />
            <div className="aspect-[4/5] animate-pulse rounded-2xl bg-zinc-800/60" />
          </div>
        ) : lootsQ.data?.items.length ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {lootsQ.data.items.map((item) => (
              <LootCard key={item.id} item={item} source="business" />
            ))}
          </div>
        ) : (
          <p className="text-sm text-white/55">No active loot from this business right now.</p>
        )}
      </section>

      <Reviews business={b} viewerId={profile?.userId} />

      {profile && profile.businessId !== b.businessId && (
        <ReportButton targetType="business" targetId={b.businessId} />
      )}
    </div>
  )
}

const when = (iso) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

function Stars({ rating }) {
  return (
    <span role="img" aria-label={`${rating} out of 5 stars`} className="text-amber-300">
      {'★'.repeat(rating)}
      <span className="text-white/20">{'★'.repeat(5 - rating)}</span>
    </span>
  )
}

function Reviews({ business, viewerId }) {
  const businessId = business.businessId
  const reviews = useInfiniteQuery({
    queryKey: [...queryKeys.business.reviews(businessId), viewerId ?? null],
    queryFn: ({ pageParam }) => getBusinessReviews({ businessId, cursor: pageParam }),
    initialPageParam: undefined,
    getNextPageParam: (last) => last.cursor ?? undefined,
  })
  const first = reviews.data?.pages[0]
  const items = reviews.data?.pages.flatMap((page) => page.items) ?? []
  const mine = first?.mine
  const others = items.filter((r) => r.author.userId !== viewerId)

  return (
    <section aria-labelledby="reviews" className="space-y-4">
      <h2 id="reviews" className="text-sm font-semibold tracking-wide text-white/50 uppercase">
        Reviews
        {business.rating?.count > 0 && (
          <span className="ml-2 tracking-normal normal-case">
            · {formatRating(business.rating.average)} out of 5 from {business.rating.count}
          </span>
        )}
      </h2>

      {(first?.canReview || mine) && <MyReview businessId={businessId} mine={mine} />}

      {reviews.isLoading ? (
        <div className="h-24 animate-pulse rounded-2xl bg-zinc-800/60" />
      ) : others.length === 0 ? (
        <p className="text-sm text-white/55">
          {mine
            ? 'No other reviews yet.'
            : 'No reviews yet. People who redeem loot here can review it.'}
        </p>
      ) : (
        <ul className="space-y-3">
          {others.map((r) => (
            <li
              key={r.reviewId}
              className="space-y-1.5 rounded-2xl bg-[var(--surface,_#161618)] p-4 ring-1 ring-white/5"
            >
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Stars rating={r.rating} />
                <span className="font-medium text-white">
                  {r.author.name || (r.author.username ? `@${r.author.username}` : 'A hunter')}
                </span>
                <span className="text-white/45">{when(r.createdAt)}</span>
              </div>
              {r.text && <p className="text-sm whitespace-pre-line text-white/80">{r.text}</p>}
              {viewerId && <ReportButton targetType="review" targetId={r.reviewId} />}
            </li>
          ))}
        </ul>
      )}
      {reviews.hasNextPage && (
        <button
          type="button"
          onClick={() => reviews.fetchNextPage()}
          disabled={reviews.isFetchingNextPage}
          className="rounded-full border border-white/15 px-4 py-2 text-sm text-white hover:bg-white/5"
        >
          More reviews
        </button>
      )}
    </section>
  )
}

function MyReview({ businessId, mine }) {
  const qc = useQueryClient()
  const [editing, setEditing] = useState(!mine)
  const [rating, setRating] = useState(mine?.rating ?? 0)
  const [text, setText] = useState(mine?.text ?? '')
  const refresh = () => {
    qc.invalidateQueries({ queryKey: queryKeys.business.reviews(businessId) })
    qc.invalidateQueries({ queryKey: queryKeys.business.detail(businessId), exact: true })
  }
  const save = useMutation({
    mutationFn: () => saveReview({ businessId, rating, text: text.trim() }),
    onSuccess: () => {
      setEditing(false)
      refresh()
    },
  })
  const remove = useMutation({
    mutationFn: () => deleteReview({ businessId }),
    onSuccess: () => {
      setRating(0)
      setText('')
      setEditing(true)
      refresh()
    },
  })

  if (mine && !editing) {
    return (
      <div className="space-y-1.5 rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold text-white">Your review</span>
          <Stars rating={mine.rating} />
          {mine.hiddenAt && (
            <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-semibold text-red-200">
              Hidden after reports, under review
            </span>
          )}
        </div>
        {mine.text && <p className="text-sm whitespace-pre-line text-white/80">{mine.text}</p>}
        <div className="flex gap-3 text-sm">
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="text-white/70 underline-offset-2 hover:underline"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => remove.mutate()}
            disabled={remove.isPending}
            className="text-white/70 underline-offset-2 hover:underline"
          >
            Delete
          </button>
        </div>
      </div>
    )
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (rating) save.mutate()
      }}
      className="space-y-3 rounded-2xl bg-white/5 p-4 ring-1 ring-white/10"
    >
      <fieldset>
        <legend className="mb-1 text-sm font-semibold text-white">
          {mine ? 'Edit your review' : 'You redeemed loot here. How was it?'}
        </legend>
        <div role="radiogroup" aria-label="Rating" className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`}
              onClick={() => setRating(n)}
              className="p-1"
            >
              <Star
                size={24}
                aria-hidden
                className={n <= rating ? 'fill-amber-300 text-amber-300' : 'text-white/30'}
              />
            </button>
          ))}
        </div>
      </fieldset>
      <label className="block space-y-1.5">
        <span className="text-xs tracking-wide text-white/45 uppercase">
          Your review (optional)
        </span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={REVIEW_MAX_LENGTH}
          rows={3}
          placeholder="What was good, what wasn't"
          className="w-full rounded-xl bg-white/5 px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-white/30"
        />
      </label>
      {save.error && (
        <p role="alert" className="text-sm text-red-300">
          {save.error.message}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={!rating || save.isPending}
          className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-semibold text-black disabled:opacity-50"
        >
          {save.isPending && <Loader2 size={14} className="animate-spin" aria-hidden />}
          {mine ? 'Save review' : 'Post review'}
        </button>
        {mine && (
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="rounded-full border border-white/15 px-4 py-2 text-sm text-white hover:bg-white/5"
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}
