'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { BadgeCheck, ChevronRight, LogOut, Bell, Trash2, CreditCard, Flag } from 'lucide-react'
import { useAuthStore } from '@/stores/auth'
import { signOut } from '@/lib/auth'

export default function SettingsPage() {
  const router = useRouter()
  const profile = useAuthStore((s) => s.profile)
  const [isSigningOut, setIsSigningOut] = useState(false)

  const isPro = profile?.accountType === 'professional'

  const handleSignOut = async () => {
    setIsSigningOut(true)
    try {
      await signOut()
      router.push('/login')
    } finally {
      setIsSigningOut(false)
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-white">Settings</h1>
      </header>

      <section>
        <SectionLabel>Account</SectionLabel>
        <Group>
          <Row href="/profile/edit" label="Edit profile" />
          {isPro ? (
            <Row href="/pro/plans" label="Plans and boosts" icon={<CreditCard size={16} />} />
          ) : (
            <Row href="/pro/setup" label="Set up a business account" accent />
          )}
        </Group>
      </section>

      <section>
        <SectionLabel>Notifications</SectionLabel>
        <Group>
          <Row href="/notifications" label="Notification log" icon={<Bell size={16} />} />
        </Group>
      </section>

      {profile?.isAdmin && (
        <section>
          <SectionLabel>Loot team</SectionLabel>
          <Group>
            <Row href="/admin/reports" label="Reports" icon={<Flag size={16} />} />
            <Row
              href="/admin/verifications"
              label="Verifications"
              icon={<BadgeCheck size={16} />}
            />
          </Group>
        </section>
      )}

      {isPro && (
        <section>
          <SectionLabel>Pro</SectionLabel>
          <Group>
            <Row href="/pro/dashboard" label="My loot" />
            <Row href="/pro/business" label="Business profile" />
            <Row href="/pro/branches" label="Branches" />
            <Row href="/pro/analytics" label="Analytics" />
          </Group>
        </section>
      )}

      <section>
        <SectionLabel>About</SectionLabel>
        <Group>
          <Row href="/privacy" label="Privacy policy" />
          <Row href="/terms" label="Terms of service" />
        </Group>
      </section>

      <section>
        <SectionLabel>Danger zone</SectionLabel>
        <Group>
          <button
            type="button"
            onClick={handleSignOut}
            disabled={isSigningOut}
            className="flex w-full items-center justify-between px-4 py-3 text-left text-sm text-white hover:bg-white/5"
          >
            <span className="inline-flex items-center gap-2">
              <LogOut size={16} aria-hidden />
              {isSigningOut ? 'Signing out…' : 'Sign out'}
            </span>
            <ChevronRight size={14} aria-hidden />
          </button>
          <Link
            href="/delete-account"
            className="flex w-full items-center justify-between px-4 py-3 text-left text-sm text-red-400 hover:bg-white/5"
          >
            <span className="inline-flex items-center gap-2">
              <Trash2 size={16} aria-hidden />
              Delete account
            </span>
            <ChevronRight size={14} aria-hidden />
          </Link>
        </Group>
      </section>
    </div>
  )
}

function SectionLabel({ children }) {
  return (
    <div className="mb-2 px-1 text-[11px] font-semibold tracking-wider text-white/40 uppercase">
      {children}
    </div>
  )
}

function Group({ children }) {
  return (
    <div className="overflow-hidden rounded-2xl bg-[var(--surface,_#161618)] ring-1 ring-white/5 [&>*+*]:border-t [&>*+*]:border-white/5">
      {children}
    </div>
  )
}

function Row({ href, label, icon, accent = false }) {
  return (
    <Link
      href={href}
      className={`flex items-center justify-between px-4 py-3 text-sm transition hover:bg-white/5 ${accent ? 'text-[var(--accent,_#ff4d6d)]' : 'text-white'}`}
    >
      <span className="inline-flex items-center gap-2">
        {icon}
        {label}
      </span>
      <ChevronRight size={14} aria-hidden />
    </Link>
  )
}
