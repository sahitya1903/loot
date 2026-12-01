import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useParams: () => ({ section: ['subscription'] }) }))

import { useAuthStore } from '@/stores/auth'
import ProPage from './page'

const signInAs = (profile) => useAuthStore.setState({ profile })

beforeEach(() => useAuthStore.getState().reset())

describe('ProPage', () => {
  it('sends an account without a business to set one up', () => {
    signInAs({ userId: 'u1', accountType: 'personal', businessId: null })
    render(<ProPage />)
    expect(screen.getByRole('heading', { name: 'Pro plans' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Set up your business' })).toHaveAttribute(
      'href',
      '/pro/setup'
    )
  })

  it('links a business owner back to their loot', () => {
    signInAs({ userId: 'u1', accountType: 'professional', businessId: 'b1' })
    render(<ProPage />)
    expect(screen.getByRole('link', { name: 'My loot' })).toHaveAttribute('href', '/pro/dashboard')
  })
})
