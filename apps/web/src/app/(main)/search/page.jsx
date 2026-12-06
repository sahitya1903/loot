'use client'

import { useEffect, useState } from 'react'
import { Search, MapPin, X } from 'lucide-react'
import { LOOT_CATEGORIES, SEARCH_MIN_LENGTH, categoryLabel } from '@loot/shared/models'
import { useGeo } from '@/hooks/use-geo'
import { useLootSearch, useNearbyFeed } from '@/hooks/use-feeds'
import { FeedList } from '@/components/feed/FeedList'
import { LocationBar, NeedsLocation } from '@/components/feed/LocationBar'
import clsx from 'clsx'

const RADIUS_KM = 20

export default function SearchPage() {
  const { coords, label, needsArea } = useGeo()
  const [category, setCategory] = useState(undefined)
  const [text, setText] = useState('')
  // Search once typing pauses.
  const [query, setQuery] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), 300)
    return () => clearTimeout(timer)
  }, [text])
  const searching = query.length >= SEARCH_MIN_LENGTH

  const q = useNearbyFeed({
    coords,
    category,
    radiusKm: RADIUS_KM,
    enabled: !!category && !searching,
  })
  const items = q.data?.pages.flatMap((p) => p.items) ?? []
  const results = useLootSearch({ text: query, coords, radiusKm: RADIUS_KM })

  if (needsArea) return <NeedsLocation />

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-white">Discover</h1>
        <p className="text-sm text-white/55">Search live loot near you, or browse by category.</p>
      </header>

      <form role="search" onSubmit={(e) => e.preventDefault()}>
        <label className="flex items-center gap-2 rounded-full bg-white/5 px-4 py-3 text-sm ring-1 ring-white/10 focus-within:ring-white/40">
          <Search size={16} className="text-white/45" aria-hidden />
          <span className="sr-only">Search loot near you</span>
          <input
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Coffee, haircut, 50% off, a shop's name…"
            maxLength={80}
            className="flex-1 bg-transparent text-white outline-none placeholder:text-white/40 [&::-webkit-search-cancel-button]:hidden"
          />
          {text && (
            <button
              type="button"
              onClick={() => setText('')}
              aria-label="Clear search"
              className="rounded-full p-1 text-white/55 hover:bg-white/10 hover:text-white"
            >
              <X size={14} aria-hidden />
            </button>
          )}
        </label>
      </form>

      <LocationBar label={label} radiusKm={RADIUS_KM} />

      {searching ? (
        <section className="space-y-3" aria-labelledby="results-heading">
          <h2 id="results-heading" className="text-sm tracking-wide text-white/50 uppercase">
            Results for “{query}”
          </h2>
          <p className="sr-only" aria-live="polite">
            {results.isFetching ? '' : `${results.data?.items.length ?? 0} results`}
          </p>
          <FeedList
            items={results.data?.items ?? []}
            source="search"
            isLoading={results.isLoading}
            hasMore={false}
            emptyTitle="No live loot matches"
            emptyBody="Try fewer or shorter words, or browse a category."
          />
        </section>
      ) : (
        <CategoryBrowse category={category} setCategory={setCategory} q={q} items={items} />
      )}
    </div>
  )
}

/** The category tiles and, once one is picked, its live loot near you. */
function CategoryBrowse({ category, setCategory, q, items }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {LOOT_CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategory(c === category ? undefined : c)}
            className={clsx(
              'rounded-2xl px-4 py-6 text-left text-sm font-semibold transition',
              category === c
                ? 'bg-[var(--accent,_#ff4d6d)] text-black'
                : 'bg-white/5 text-white hover:bg-white/10'
            )}
          >
            {categoryLabel(c)}
          </button>
        ))}
      </div>

      {category && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-sm tracking-wide text-white/50 uppercase">
            <MapPin size={14} aria-hidden />
            <span>{categoryLabel(category)} near you</span>
          </h2>
          <FeedList
            items={items}
            source="search"
            isLoading={q.isLoading}
            hasMore={q.hasNextPage}
            onLoadMore={() => q.fetchNextPage()}
            emptyTitle="Nothing in this category right now"
            emptyBody="Try another category or expand your radius."
          />
        </section>
      )}
    </>
  )
}
