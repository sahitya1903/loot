import { PRODUCT_IDS, findProduct } from '@loot/shared'
import { Schema, model } from 'mongoose'

// One row per checkout. `created` until Razorpay confirms the payment (Checkout's signed result or the
// order.paid webhook, whichever comes first); the flip to `paid` is what applies the purchase, once.
const paymentSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    productId: { type: String, enum: PRODUCT_IDS, required: true },
    lootId: { type: Schema.Types.ObjectId, ref: 'Loot' },
    amountPaise: { type: Number, required: true },
    currency: { type: String, required: true },
    status: { type: String, enum: ['created', 'paid'], default: 'created', required: true },
    razorpayOrderId: { type: String, unique: true, sparse: true },
    razorpayPaymentId: { type: String },
    paidAt: { type: Date },
  },
  { collection: 'payments', timestamps: true },
)
// Billing page: a business's payments, newest first.
paymentSchema.index({ businessId: 1, status: 1, _id: -1 })

export const Payment = model('Payment', paymentSchema)

/** Payment document → the shared `Payment` shape. */
export function toPayment(payment) {
  const product = findProduct(payment.productId)
  return {
    paymentId: payment._id.toString(),
    productId: payment.productId,
    label: product?.kind === 'boost' ? `Boost for ${product.label}` : (product?.label ?? payment.productId),
    amountPaise: payment.amountPaise,
    status: payment.status,
    lootId: payment.lootId?.toString() ?? null,
    createdAt: payment.createdAt.toISOString(),
    paidAt: payment.paidAt?.toISOString() ?? null,
  }
}
