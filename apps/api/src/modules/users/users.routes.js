import { AccountTypeBody, UpdateProfileBody } from '@loot/shared'
import { Router } from 'express'
import { conflict, unauthorized } from '../../lib/errors.js'
import { getAuth } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import { LootAlert } from '../alerts/alert.model.js'
import { PushToken } from '../alerts/pushToken.model.js'
import { OtpCode } from '../auth/otp.model.js'
import { RefreshToken } from '../auth/refreshToken.model.js'
import { Business } from '../businesses/business.model.js'
import { Follow } from '../businesses/follow.model.js'
import { Claim } from '../engagement/claim.model.js'
import { Save } from '../engagement/save.model.js'
import { Loot } from '../loot/loot.model.js'
import { Report } from '../reports/report.model.js'
import { Review, refreshRating } from '../reviews/review.model.js'
import { User, toPublicUser } from './user.model.js'

async function updateMe(req, changes) {
  try {
    const user = await User.findByIdAndUpdate(getAuth(req).userId, changes, {
      returnDocument: 'after',
      runValidators: true,
    })
    if (!user) throw unauthorized('user_not_found', 'Account no longer exists')
    return user
  } catch (err) {
    if (err.code === 11000 && err.keyPattern?.username) throw conflict('username_taken', 'That username is taken')
    throw err
  }
}

/**
 * Deletes an account and everything tied to it. Rows are deleted before the counters they
 * feed are lowered, so a retry after a failure can't lower a counter twice. The user row
 * goes last: until then, the same request can be sent again to finish the job.
 */
async function deleteAccount(userId) {
  const user = await User.findById(userId)
  if (!user) return

  // Their business: its loot is archived (other people's claims still point at it).
  const business = await Business.findOne({ ownerUserId: userId })
  if (business) {
    await Loot.updateMany(
      { businessId: business._id, status: { $ne: 'archived' } },
      { status: 'archived', archivedAt: new Date() },
    )
    const followers = await Follow.find({ businessId: business._id }).select('userId').lean()
    await Follow.deleteMany({ businessId: business._id })
    await User.updateMany({ _id: { $in: followers.map((f) => f.userId) } }, { $inc: { followingCount: -1 } })
    await Review.deleteMany({ businessId: business._id })
    await business.deleteOne()
  }

  const follows = await Follow.find({ userId }).select('businessId').lean()
  await Follow.deleteMany({ userId })
  await Business.updateMany({ _id: { $in: follows.map((f) => f.businessId) } }, { $inc: { followersCount: -1 } })

  const reviews = await Review.find({ userId }).select('businessId').lean()
  await Review.deleteMany({ userId })
  await Promise.all(reviews.map((r) => refreshRating(r.businessId)))

  const saves = await Save.find({ userId }).select('lootId').lean()
  await Save.deleteMany({ userId })
  await Loot.updateMany({ _id: { $in: saves.map((s) => s.lootId) } }, { $inc: { saveCount: -1 } })

  // Unredeemed claims give their unit back; redeemed ones stay counted on the loot.
  const issued = await Claim.find({ userId, status: 'issued' }).select('lootId').lean()
  await Claim.deleteMany({ userId })
  await Loot.updateMany({ _id: { $in: issued.map((c) => c.lootId) } }, { $inc: { claimCount: -1 } })

  await Promise.all([
    LootAlert.deleteMany({ userId }),
    PushToken.deleteMany({ userId }),
    RefreshToken.deleteMany({ userId }),
    OtpCode.deleteMany({ phoneNumber: user.phoneNumber }),
    Report.deleteMany({ reporterId: userId }),
  ])
  await user.deleteOne()
}

export function createUsersRouter(requireAuth) {
  const router = Router()

  router.get('/me', requireAuth, async (req, res) => {
    const user = await User.findById(getAuth(req).userId)
    if (!user) throw unauthorized('user_not_found', 'Account no longer exists')
    res.json({ user: toPublicUser(user) })
  })

  router.patch('/me', requireAuth, validateBody(UpdateProfileBody), async (req, res) => {
    // null removes the profile picture (stored as '').
    const changes = { ...req.body }
    if (changes.profilePicture === null) changes.profilePicture = ''
    res.json({ user: toPublicUser(await updateMe(req, changes)) })
  })

  // First onboarding step. Choosing `professional` here only records intent: creating loot
  // still needs a business profile (POST /v1/businesses), which also sets this.
  router.put('/me/account-type', requireAuth, validateBody(AccountTypeBody), async (req, res) => {
    res.json({ user: toPublicUser(await updateMe(req, { accountType: req.body.accountType })) })
  })

  // Permanent. Store policies require in-app account deletion.
  router.delete('/me', requireAuth, async (req, res) => {
    await deleteAccount(getAuth(req).userId)
    res.status(204).end()
  })

  return router
}
