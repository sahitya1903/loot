import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useParams: () => ({ section: ['dashboard'] }) }))

import { useAuthStore } from '@/stores/auth'
import ProPage from './page'

const signInAs = (profile) => useAuthStore.setState({ profile })

beforeEach(() => useAuthStore.getState().reset())

describe('ProPage', () => {
  it('sends an account without a business to set one up', () => {
    signInAs({ userId: 'u1', accountType: 'personal', businessId: null })
    render(<ProPage />)
    expect(screen.getByRole('heading', { name: 'Business dashboard' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Set up your business' })).toHaveAttribute(
      'href',
      '/pro/setup'
    )
  })

  it('links a business owner to their business page', () => {
    signInAs({ userId: 'u1', accountType: 'professional', businessId: 'b1' })
    render(<ProPage />)
    expect(screen.getByRole('link', { name: 'View your business page' })).toHaveAttribute(
      'href',
      '/business/b1'
    )
  })
})
