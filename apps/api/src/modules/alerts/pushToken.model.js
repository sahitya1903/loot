import { PUSH_PLATFORMS } from '@loot/shared'
import { Schema, model } from 'mongoose'

// One row per device. A token belongs to whoever registered it last, so a shared phone that
// switches accounts stops getting the previous account's pushes. For a browser the token is its
// push subscription's endpoint, and `keys` encrypt what is sent to it.
const pushTokenSchema = new Schema(
  {
    token: { type: String, required: true, unique: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    platform: { type: String, enum: PUSH_PLATFORMS, required: true },
    keys: { type: new Schema({ p256dh: String, auth: String }, { _id: false }) },
  },
  { collection: 'push_tokens', timestamps: true },
)

export const PushToken = model('PushToken', pushTokenSchema)
