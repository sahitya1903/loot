'use client'

// Every /pro/* route that isn't built on the web yet (dashboard, create, analytics, branches).
// Without a business it sends people to /pro/setup; a business owner is pointed to the Android
// app until the web tools exist. A real route under pro/ (e.g. pro/dashboard/page.jsx) takes
// precedence over this one.

import Link from 'next/link'
import { useParams } from 'next/navigation'
import { Building2 } from 'lucide-react'
import { useAuthStore } from '@/stores/auth'

const TITLES = {
  dashboard: 'Business dashboard',
  create: 'Create loot',
  analytics: 'Analytics',
  branches: 'Branches',
}

const ANDROID_APP_URL = process.env.NEXT_PUBLIC_ANDROID_APP_URL

const primaryButton =
  'inline-flex w-fit items-center gap-2 rounded-full bg-[var(--accent-2,_#c4ff3b)] px-5 py-2 text-sm font-semibold text-black'
const secondaryButton =
  'inline-flex w-fit rounded-full bg-white/10 px-5 py-2 text-sm font-semibold text-white'

export default function ProPage() {
  const { section } = useParams()
  const profile = useAuthStore((s) => s.profile)
  const title = TITLES[section?.[0]] ?? 'Business tools'

  return (
    <div className="max-w-xl space-y-4">
      <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
        <Building2 size={22} className="text-[var(--accent-2,_#c4ff3b)]" aria-hidden />
        {title}
      </h1>

      {profile?.businessId ? (
        <>
          <p className="text-sm text-white/65">
            Create loot, redeem customers&apos; codes and manage branches in the Loot Android app.
            Business tools on the web are coming soon.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href={`/business/${profile.businessId}`} className={primaryButton}>
              View your business page
            </Link>
            {ANDROID_APP_URL && (
              <a href={ANDROID_APP_URL} className={secondaryButton}>
                Get the Android app
              </a>
            )}
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-white/65">
            Set up your business and its first location to post loot to people nearby.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/pro/setup" className={primaryButton}>
              Set up your business
            </Link>
            <Link href="/feed" className={secondaryButton}>
              Browse the feed
            </Link>
          </div>
        </>
      )}
    </div>
  )
}
