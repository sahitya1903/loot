'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { NEARBY_ALERT_RADII_KM, haversineKm } from '@loot/shared'
import {
  listLootAlerts,
  markAlertRead,
  markAllAlertsRead,
  queryKeys,
  setNearbyAlerts,
  turnOffNearbyAlerts,
} from '@loot/shared/api'
import { Chip } from '@/components/pro/form'
import { useGeo } from '@/hooks/use-geo'
import {
  currentSubscription,
  turnOffWebPush,
  turnOnWebPush,
  webPushPermission,
} from '@/lib/web-push'
import { useAuthStore } from '@/stores/auth'
import { Bell } from 'lucide-react'

const ROW = 'space-y-3 p-4'
const BUTTON =
  'rounded-full px-4 py-1.5 text-sm font-semibold disabled:opacity-50 bg-white/10 text-white hover:bg-white/15'
const PRIMARY =
  'rounded-full px-4 py-1.5 text-sm font-semibold disabled:opacity-50 bg-[var(--accent,_#ff4d6d)] text-black hover:brightness-110'

/** "New loot near you": the area is the feed's location when turned on; moved only when asked. */
function NearbyAlertsSetting({ profile }) {
  const setProfile = useAuthStore((s) => s.setProfile)
  const { coords, label } = useGeo()
  const area = profile.nearbyAlerts
  const [radiusKm, setRadiusKm] = useState(area?.radiusKm ?? 2)
  const save = useMutation({
    mutationFn: (request) => request(),
    onSuccess: ({ user }) => setProfile(user),
  })
  const saveArea = (at, km) => save.mutate(() => setNearbyAlerts({ ...at, radiusKm: km }))
  const here = coords ? { latitude: coords.lat, longitude: coords.lng } : null
  const hereLabel = label === 'Current location' ? 'my current location' : label
  const moved =
    area && here && haversineKm(area.latitude, area.longitude, here.latitude, here.longitude) > 0.3

  const chooseRadius = (km) => {
    setRadiusKm(km)
    if (area) saveArea(area, km)
  }

  return (
    <div className={ROW}>
      <div>
        <h2 className="text-sm font-semibold text-white">New loot near you</h2>
        <p className="mt-0.5 text-sm text-white/60">
          {area
            ? `On: a ping when a business drops loot within ${area.radiusKm} km of the area you set.`
            : `A ping when a business drops loot within ${radiusKm} km of ${hereLabel ?? 'your location'}.`}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Distance">
        {NEARBY_ALERT_RADII_KM.map((km) => (
          <Chip
            key={km}
            label={`${km} km`}
            selected={(area?.radiusKm ?? radiusKm) === km}
            disabled={save.isPending}
            onClick={() => chooseRadius(km)}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {area ? (
          <>
            {moved && (
              <button
                type="button"
                className={BUTTON}
                disabled={save.isPending}
                onClick={() => saveArea(here, area.radiusKm)}
              >
                Move to {hereLabel}
              </button>
            )}
            <button
              type="button"
              className={BUTTON}
              disabled={save.isPending}
              onClick={() => save.mutate(turnOffNearbyAlerts)}
            >
              Turn off
            </button>
          </>
        ) : here ? (
          <button
            type="button"
            className={PRIMARY}
            disabled={save.isPending}
            onClick={() => saveArea(here, radiusKm)}
          >
            Turn on
          </button>
        ) : (
          <Link href="/location" className={BUTTON}>
            Set your location first
          </Link>
        )}
      </div>
      {save.isError && (
        <p role="alert" className="text-sm text-red-300">
          Couldn&apos;t save that. Try again.
        </p>
      )}
    </div>
  )
}

/** Push notifications in this browser. Hidden where the browser (or the site's settings) can't. */
function BrowserPushSetting() {
  // unsupported | denied | off | on; null while reading the browser's state
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    const read = (subscription) => {
      if (!live) return
      const permission = webPushPermission()
      setStatus(
        permission === 'unsupported' || permission === 'denied'
          ? permission
          : subscription && permission === 'granted'
            ? 'on'
            : 'off'
      )
    }
    currentSubscription().then(read, () => read(null))
    return () => {
      live = false
    }
  }, [])

  if (status === null || status === 'unsupported') return null

  const change = async (turnOn) => {
    setBusy(true)
    setFailed(false)
    try {
      if (turnOn)
        setStatus(
          (await turnOnWebPush()) ? 'on' : webPushPermission() === 'denied' ? 'denied' : 'off'
        )
      else {
        await turnOffWebPush()
        setStatus('off')
      }
    } catch {
      // e.g. a private window, where browsers turn push off
      setFailed(true)
      setStatus(webPushPermission() === 'denied' ? 'denied' : 'off')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={ROW}>
      <div>
        <h2 className="text-sm font-semibold text-white">Notifications in this browser</h2>
        <p className="mt-0.5 text-sm text-white/60">
          {status === 'on'
            ? 'On: alerts pop up here even when Loot is closed.'
            : status === 'denied'
              ? 'Blocked. Allow notifications for this site in your browser settings, then reload.'
              : 'Get your alerts here even when Loot is closed.'}
        </p>
      </div>
      {status !== 'denied' && (
        <button
          type="button"
          className={status === 'on' ? BUTTON : PRIMARY}
          disabled={busy}
          onClick={() => change(status !== 'on')}
        >
          {status === 'on' ? 'Turn off' : 'Turn on'}
        </button>
      )}
      {failed && (
        <p role="alert" className="text-sm text-red-300">
          This browser couldn&apos;t turn on notifications. Private windows can&apos;t get them.
        </p>
      )}
    </div>
  )
}

export default function NotificationsPage() {
  const profile = useAuthStore((s) => s.profile)
  const queryClient = useQueryClient()
  const { data, error, refetch } = useQuery({
    queryKey: queryKeys.alerts(),
    enabled: !!profile,
    queryFn: () => listLootAlerts({ limit: 50 }),
    // Poll while the page is open; pushes go to the phone app and to browsers that turned them on.
    refetchInterval: (query) => (query.state.error ? false : 30_000),
  })
  const alerts = data?.items ?? null
  const unreadCount = data?.unreadCount ?? 0

  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.alerts() })
  const readAll = useMutation({ mutationFn: markAllAlertsRead, onSuccess: refresh })
  const open = (alert) => {
    if (!alert.readAt) markAlertRead(alert.alertId).then(refresh, () => {})
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-white">Notifications</h1>
        {unreadCount > 0 ? (
          <button
            type="button"
            disabled={readAll.isPending}
            onClick={() => readAll.mutate()}
            className="rounded-full bg-white/10 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            Mark all read
          </button>
        ) : null}
      </header>

      {profile?.accountType === 'personal' && (
        <section
          aria-label="Alert settings"
          className="divide-y divide-white/5 rounded-2xl bg-[var(--surface,_#161618)] ring-1 ring-white/5"
        >
          <NearbyAlertsSetting profile={profile} />
          <BrowserPushSetting />
        </section>
      )}

      {error ? (
        <div className="flex min-h-[40vh] flex-col items-center justify-center px-6 text-center text-white/55">
          <Bell className="mb-2 h-8 w-8" aria-hidden />
          <p className="text-sm">Couldn&apos;t load notifications.</p>
          <button
            type="button"
            onClick={() => refetch()}
            className="mt-4 rounded-full bg-white/10 px-5 py-2 text-sm font-semibold text-white"
          >
            Try again
          </button>
        </div>
      ) : alerts === null ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl bg-zinc-800/60" />
          ))}
        </div>
      ) : alerts.length === 0 ? (
        <div className="flex min-h-[40vh] flex-col items-center justify-center px-6 text-center text-white/55">
          <Bell className="mb-2 h-8 w-8" aria-hidden />
          <p className="text-sm font-semibold text-white">All quiet</p>
          <p className="mt-1 max-w-sm text-sm">
            We&apos;ll ping you when businesses you follow drop loot, new loot lands near you, or
            loot you saved is about to end.
          </p>
          <Link
            href="/feed"
            className="mt-4 rounded-full bg-[var(--accent,_#ff4d6d)] px-5 py-2 text-sm font-semibold text-black"
          >
            Browse the feed
          </Link>
        </div>
      ) : (
        <ul className="space-y-2">
          {alerts.map((a) => (
            <li key={a.alertId}>
              <Link
                onClick={() => open(a)}
                href={
                  a.lootId ? `/loot/${a.lootId}` : a.businessId ? `/business/${a.businessId}` : '#'
                }
                className={`flex items-start gap-3 rounded-xl p-3 ring-1 ring-white/5 transition hover:bg-white/5 ${a.readAt ? 'bg-[var(--surface,_#161618)]' : 'bg-[var(--accent,_#ff4d6d)]/10'}`}
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10">
                  <Bell size={16} className="text-white/70" aria-hidden />
                </div>
                <div className="flex-1">
                  <div className="text-sm font-semibold text-white">{a.title}</div>
                  <div className="text-xs text-white/65">{a.body}</div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
