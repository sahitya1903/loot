'use client'

// Public account-deletion page. App stores require a web link where people can delete their
// account without the app; signed-in visitors can do it right here.

import { useState } from 'react'
import Link from 'next/link'
import { Loader2, Trash2 } from 'lucide-react'
import { ApiError } from '@loot/shared'
import { useAuth } from '@/hooks/use-auth'
import { deleteMyAccount } from '@/lib/auth'

export default function DeleteAccountPage() {
  const { profile, isInitialized } = useAuth()
  const [busy, setBusy] = useState(false)
  const [deleted, setDeleted] = useState(false)
  const [error, setError] = useState(null)

  const handleDelete = async () => {
    if (!window.confirm('Permanently delete your Loot account? This can’t be undone.')) return
    setBusy(true)
    setError(null)
    try {
      await deleteMyAccount()
      setDeleted(true)
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Could not delete your account, please try again'
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-md flex-col justify-center gap-6 px-6 py-12 text-white">
      <h1 className="text-2xl font-bold">Delete your Loot account</h1>

      <section className="space-y-2 text-sm text-white/70">
        <p>Deleting your account is permanent. We remove:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>your profile and phone number</li>
          <li>your saved loot, claims and redemption codes, follows and alerts</li>
          <li>the devices registered for notifications, and every signed-in session</li>
          <li>
            if you run a business: the business profile and branches. Its loot is taken down and can
            no longer be redeemed.
          </li>
        </ul>
        <p>Signing in again later with the same number starts a new, empty account.</p>
      </section>

      <section className="space-y-3 rounded-2xl bg-white/5 p-4 text-sm ring-1 ring-white/10">
        {deleted ? (
          <p>Your account has been deleted.</p>
        ) : !isInitialized ? (
          <Loader2 className="animate-spin text-white/50" size={18} aria-label="Loading" />
        ) : profile ? (
          <>
            <p className="text-white/70">
              Signed in as <span className="text-white">{profile.phoneNumber}</span>
            </p>
            <button
              type="button"
              onClick={handleDelete}
              disabled={busy}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-red-500 px-4 py-2.5 font-semibold text-white hover:brightness-110 disabled:opacity-60"
            >
              <Trash2 size={16} aria-hidden />
              {busy ? 'Deleting…' : 'Delete my account'}
            </button>
            {error && <p className="text-red-400">{error}</p>}
          </>
        ) : (
          <>
            <p className="text-white/70">
              Sign in with the phone number on your account to delete it. In the Android app, go to
              Profile → Delete account.
            </p>
            <Link
              href="/login?redirect=/delete-account"
              className="inline-flex w-full items-center justify-center rounded-full bg-white px-4 py-2.5 font-semibold text-black hover:brightness-90"
            >
              Sign in to continue
            </Link>
          </>
        )}
      </section>
    </main>
  )
}
