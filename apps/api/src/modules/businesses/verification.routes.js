// Business verification: the verified badge.
//   POST /businesses/me/verification          the business asks, with a registration number
//   GET  /admin/verifications                 admins: requests waiting, oldest first
//   POST /admin/verifications/:businessId     admins: approve or reject (with a reason)
// An admin checks the number on the government portal (GST, Udyam, FSSAI or the state's shop licence site).

import { ReviewVerificationBody, VerificationRequestBody } from '@loot/shared'
import { Router } from 'express'
import { conflict, notFound } from '../../lib/errors.js'
import { parseObjectId } from '../../lib/ids.js'
import { getAuth } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import { Business, toOwnBusiness } from './business.model.js'

const QUEUE_LIMIT = 100

const notPending = () => notFound('verification_not_pending', 'This business has no request waiting')

/** @param {{ business: Function[], admin: Function[] }} guards */
export function createVerificationRouter(guards) {
  const router = Router()

  router.post(
    '/businesses/me/verification',
    guards.business,
    validateBody(VerificationRequestBody),
    async (req, res) => {
      const { registrationType, registrationNumber, note } = req.body
      // Conditional, so a request can't replace one an admin is reviewing.
      const business = await Business.findOneAndUpdate(
        { _id: req.business._id, verified: { $ne: true }, 'verification.status': { $ne: 'pending' } },
        {
          verification: {
            status: 'pending',
            registrationType,
            registrationNumber,
            ...(note ? { note } : {}),
            requestedAt: new Date(),
          },
        },
        { returnDocument: 'after' },
      )
      if (!business && req.business.verified) throw conflict('already_verified', 'This business is already verified')
      if (!business) throw conflict('verification_pending', 'Your request is waiting for review')
      res.status(201).json({ business: toOwnBusiness(business) })
    },
  )

  router.get('/admin/verifications', guards.admin, async (_req, res) => {
    const businesses = await Business.find({ 'verification.status': 'pending' })
      .sort({ 'verification.requestedAt': 1 })
      .limit(QUEUE_LIMIT)
      .lean()
    res.json({
      items: businesses.map((b) => ({
        businessId: b._id.toString(),
        businessName: b.businessName,
        username: b.username,
        category: b.category,
        logo: b.logo ?? null,
        addresses: b.branches.map((branch) => branch.address),
        registrationType: b.verification.registrationType,
        registrationNumber: b.verification.registrationNumber,
        note: b.verification.note ?? null,
        requestedAt: b.verification.requestedAt.toISOString(),
        createdAt: b.createdAt.toISOString(),
      })),
    })
  })

  router.post(
    '/admin/verifications/:businessId',
    guards.admin,
    validateBody(ReviewVerificationBody),
    async (req, res) => {
      const businessId = parseObjectId(req.params.businessId, notPending)
      const now = new Date()
      const reviewed = { 'verification.reviewedAt': now, 'verification.reviewedBy': getAuth(req).userId }
      const update =
        req.body.action === 'approve'
          ? { $set: { verified: true, verifiedAt: now, ...reviewed }, $unset: { 'verification.status': 1 } }
          : {
              $set: { 'verification.status': 'rejected', 'verification.rejectReason': req.body.reason, ...reviewed },
            }
      const business = await Business.findOneAndUpdate({ _id: businessId, 'verification.status': 'pending' }, update)
      if (!business) throw notPending()
      res.json({ ok: true })
    },
  )

  return router
}
