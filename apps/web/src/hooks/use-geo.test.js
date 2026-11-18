import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PRESET_AREAS } from '@loot/shared/geo'
import { useGeo, useGeoStore } from './use-geo'

const initial = useGeoStore.getState()
const [indiranagar] = PRESET_AREAS

function mockGeolocation(result) {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition: vi.fn((ok, fail) =>
        result === 'denied'
          ? fail({ code: 1, PERMISSION_DENIED: 1 })
          : ok({ coords: { latitude: 12.9, longitude: 77.6 } })
      ),
    },
  })
}

beforeEach(() => {
  useGeoStore.setState(initial, true)
  vi.mocked(localStorage.getItem).mockReturnValue(null)
  vi.mocked(localStorage.setItem).mockClear()
})

describe('useGeo', () => {
  it('uses the browser location when allowed', async () => {
    mockGeolocation('granted')
    const { result } = renderHook(() => useGeo())
    await waitFor(() => expect(result.current.coords).toEqual({ lat: 12.9, lng: 77.6 }))
    expect(result.current.label).toBe('Current location')
    expect(result.current.needsArea).toBe(false)
  })

  it('asks for an area when location is denied, and a picked area wins and is remembered', async () => {
    mockGeolocation('denied')
    const { result } = renderHook(() => useGeo())
    await waitFor(() => expect(result.current.needsArea).toBe(true))
    expect(result.current.coords).toBeNull()

    act(() => result.current.chooseArea(indiranagar))
    expect(result.current.coords).toEqual({ lat: indiranagar.latitude, lng: indiranagar.longitude })
    expect(result.current.label).toBe(indiranagar.label)
    expect(result.current.needsArea).toBe(false)
    expect(localStorage.setItem).toHaveBeenLastCalledWith(
      'loot_location',
      JSON.stringify({ area: indiranagar, radiusKm: 10 })
    )
  })

  it('restores a saved area and radius without asking the browser', async () => {
    mockGeolocation('granted')
    vi.mocked(localStorage.getItem).mockReturnValue(
      JSON.stringify({ area: indiranagar, radiusKm: 25 })
    )
    const { result } = renderHook(() => useGeo())
    await waitFor(() => expect(result.current.label).toBe(indiranagar.label))
    expect(result.current.radiusKm).toBe(25)
    expect(navigator.geolocation.getCurrentPosition).not.toHaveBeenCalled()
  })
})
