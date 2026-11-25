'use client'

// A branch's fields (name, address, optionally hours and phone) and its pin: the browser's location
// or a preset area. Used by business setup and the Branches page; checkBranchForm checks them.

import { useState } from 'react'
import { LocateFixed, Loader2 } from 'lucide-react'
import { PRESET_AREAS } from '@loot/shared/geo'
import { useGeoStore } from '@/hooks/use-geo'
import { Chip, ChipGroup, Field, inputClass } from '@/components/pro/form'

/** Where the feed looks, so a branch added on site starts pinned there. */
export function startingSpot() {
  const { area, gps } = useGeoStore.getState()
  if (area) return { ...area, source: 'area' }
  if (gps) return { latitude: gps.lat, longitude: gps.lng, source: 'gps' }
  return null
}

/**
 * @param {{ value: ReturnType<import('@loot/shared/schemas').emptyBranchForm>,
 *   onChange: (next: object) => void, errors: Record<string, string>, withContact?: boolean }} props
 *   `errors` is keyed by branch field (name, address, latitude, hours, phone).
 */
export function BranchFields({ value, onChange, errors, withContact = false }) {
  const [locating, setLocating] = useState(false)
  const [pinProblem, setPinProblem] = useState(null)
  const set = (key) => (e) => onChange({ ...value, [key]: e.target.value })
  const { spot } = value

  const pinHere = async () => {
    setPinProblem(null)
    setLocating(true)
    await useGeoStore.getState().request()
    setLocating(false)
    const { status, gps } = useGeoStore.getState()
    if (status === 'granted' && gps) {
      onChange({ ...value, spot: { latitude: gps.lat, longitude: gps.lng, source: 'gps' } })
    } else {
      setPinProblem("Couldn't get your location. Pick the nearest area instead.")
    }
  }

  return (
    <>
      <Field id="branchName" label="Branch name" error={errors.name}>
        <input
          id="branchName"
          value={value.name}
          onChange={set('name')}
          maxLength={80}
          placeholder="Indiranagar"
          className={inputClass}
        />
      </Field>

      <Field id="branchAddress" label="Address" error={errors.address}>
        <input
          id="branchAddress"
          value={value.address}
          onChange={set('address')}
          maxLength={200}
          placeholder="100 Feet Rd, Indiranagar"
          className={inputClass}
        />
      </Field>

      {withContact && (
        <div className="grid grid-cols-2 gap-3">
          <Field id="branchHours" label="Hours (optional)" error={errors.hours}>
            <input
              id="branchHours"
              value={value.hours}
              onChange={set('hours')}
              maxLength={100}
              placeholder="9 am – 11 pm"
              className={inputClass}
            />
          </Field>
          <Field id="branchPhone" label="Phone (optional)" error={errors.phone}>
            <input
              id="branchPhone"
              type="tel"
              value={value.phone}
              onChange={set('phone')}
              maxLength={20}
              className={inputClass}
            />
          </Field>
        </div>
      )}

      <ChipGroup
        label="Pin on the map"
        error={pinProblem ?? (errors.latitude && 'Choose where this branch is')}
      >
        <Chip
          label={
            <>
              {locating ? (
                <Loader2 size={14} className="animate-spin" aria-hidden />
              ) : (
                <LocateFixed size={14} aria-hidden />
              )}
              Where I am now
            </>
          }
          selected={spot?.source === 'gps'}
          disabled={locating}
          onClick={pinHere}
        />
        {PRESET_AREAS.map((a) => (
          <Chip
            key={a.label}
            label={a.label}
            selected={spot?.source === 'area' && spot.label === a.label}
            onClick={() => onChange({ ...value, spot: { ...a, source: 'area' } })}
          />
        ))}
      </ChipGroup>
      <p className="-mt-3 text-sm text-white/55">
        {spot
          ? `Pinned at ${spot.latitude.toFixed(4)}, ${spot.longitude.toFixed(4)}`
          : 'Not pinned yet'}
      </p>
    </>
  )
}
