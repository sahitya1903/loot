import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@loot/shared/api', async (importOriginal) => ({
  ...(await importOriginal()),
  updateProfile: vi.fn(),
  uploadPhoto: vi.fn(),
}))

import { updateProfile, uploadPhoto } from '@loot/shared/api'
import { useAuthStore } from '@/stores/auth'
import EditProfilePage from './page'

const PHOTO_URL = 'https://media.example.com/avatar/u1/me.jpg'
const profile = { userId: 'u1', name: 'Asha', username: 'asha', profilePicture: '' }

beforeEach(() => {
  vi.clearAllMocks()
  useAuthStore.setState({ profile })
})

describe('EditProfilePage', () => {
  it('uploads and saves a profile picture straight away', async () => {
    uploadPhoto.mockResolvedValue(PHOTO_URL)
    updateProfile.mockResolvedValue({ user: { ...profile, profilePicture: PHOTO_URL } })
    render(<EditProfilePage />)

    const photo = new File(['jpeg'], 'me.jpg', { type: 'image/jpeg' })
    await userEvent.upload(screen.getByLabelText('Add a photo'), photo)
    expect(uploadPhoto).toHaveBeenCalledWith({ purpose: 'avatar', body: photo })
    expect(updateProfile).toHaveBeenCalledWith({ profilePicture: PHOTO_URL })
    expect(useAuthStore.getState().profile.profilePicture).toBe(PHOTO_URL)
    expect(await screen.findByLabelText('Change photo')).toBeInTheDocument()
  })

  it('removes the profile picture', async () => {
    useAuthStore.setState({ profile: { ...profile, profilePicture: PHOTO_URL } })
    updateProfile.mockResolvedValue({ user: profile })
    render(<EditProfilePage />)
    await userEvent.click(screen.getByRole('button', { name: 'Remove photo' }))
    expect(updateProfile).toHaveBeenCalledWith({ profilePicture: null })
    expect(useAuthStore.getState().profile.profilePicture).toBe('')
  })
})
