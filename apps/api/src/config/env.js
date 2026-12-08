import { z } from 'zod'

const optionalString = z
  .string()
  .optional()
  .transform((value) => (value && value.trim() !== '' ? value.trim() : undefined))

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:3000')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      ),

    MONGODB_URI: z.string().min(1),
    REDIS_URL: z.string().min(1),

    JWT_ACCESS_SECRET: z.string().min(32, 'must be at least 32 characters'),
    JWT_ISSUER: z.string().default('loot-api'),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),

    OTP_SECRET: z.string().min(32, 'must be at least 32 characters'),
    OTP_TTL_SECONDS: z.coerce.number().int().positive().default(600),

    WHATSAPP_PHONE_NUMBER_ID: optionalString,
    WHATSAPP_ACCESS_TOKEN: optionalString,
    WHATSAPP_OTP_TEMPLATE: z.string().default('send_otp'),

    // Whether the API process also runs the background jobs (loot lifecycle, alert fan-out). Set false
    // once a separate worker (`node src/worker.js`) runs them; the API then only adds jobs to the queues.
    RUN_JOBS: optionalString.pipe(z.stringbool().default(true)),

    // Only needed if "enhanced push security" is turned on for the Expo project.
    EXPO_ACCESS_TOKEN: optionalString,

    // Web Push (browser notifications). Set all three or none; without them browsers get no push
    // (the inbox still fills). Make a key pair with `npx web-push generate-vapid-keys`; the website
    // needs the same public key as NEXT_PUBLIC_VAPID_PUBLIC_KEY. The subject is a contact the push
    // services can reach: mailto:… or an https URL.
    VAPID_PUBLIC_KEY: optionalString,
    VAPID_PRIVATE_KEY: optionalString,
    VAPID_SUBJECT: optionalString.pipe(
      z
        .string()
        .regex(/^(mailto:|https:\/\/)/, 'must start with mailto: or https://')
        .optional(),
    ),

    // Razorpay (boosts and Pro plans, paid on the website). Set all three or none: without them
    // checkout answers 503 and the website shows plans without a buy button. Test-mode keys from the
    // Razorpay Dashboard work for development; the webhook secret is the one set on the webhook.
    RAZORPAY_KEY_ID: optionalString,
    RAZORPAY_KEY_SECRET: optionalString,
    RAZORPAY_WEBHOOK_SECRET: optionalString,

    // Automatic photo moderation (AWS Rekognition). Set the three keys or none: without them, loot
    // photos are only moderated through reports. Photos with a blocked label at or above the confidence
    // (percent) hide their loot until an admin looks.
    AWS_REGION: optionalString,
    AWS_ACCESS_KEY_ID: optionalString,
    AWS_SECRET_ACCESS_KEY: optionalString,
    MODERATION_MIN_CONFIDENCE: z.coerce.number().min(50).max(100).default(80),

    // Loot video on Cloudflare Stream. Set all three or none: without them video upload answers 503 and the
    // apps hide it. The token needs Stream: Edit; the webhook secret comes back when the webhook URL is set
    // (DEPLOY.md).
    CLOUDFLARE_ACCOUNT_ID: optionalString,
    CLOUDFLARE_STREAM_API_TOKEN: optionalString,
    CLOUDFLARE_STREAM_WEBHOOK_SECRET: optionalString,

    // Recommendation embeddings (Voyage AI, voyage-4-lite). Off when unset: "More like this" uses the category
    // and Nearby's taste signal adds nothing.
    VOYAGE_API_KEY: optionalString,

    // Error reporting. Off when unset (local development, tests).
    SENTRY_DSN: optionalString,

    // Photo storage on Cloudflare R2 (S3-compatible). Set all five or none: without them,
    // development stores uploads on disk and production turns photo upload off.
    R2_ENDPOINT: optionalString.pipe(z.url().optional()),
    R2_BUCKET: optionalString,
    R2_ACCESS_KEY_ID: optionalString,
    R2_SECRET_ACCESS_KEY: optionalString,
    R2_PUBLIC_URL: optionalString.pipe(z.url({ protocol: /^https$/ }).optional()),

    // App-store reviewers can't receive a WhatsApp code: this one number signs in with a fixed code
    // and no message is sent. Set both or neither.
    REVIEW_PHONE_NUMBER: optionalString.pipe(
      z
        .string()
        .regex(/^\+[1-9]\d{7,14}$/, 'must be an international number like +919876543210')
        .optional(),
    ),
    REVIEW_OTP_CODE: optionalString.pipe(
      z
        .string()
        .regex(/^\d{6}$/, 'must be 6 digits')
        .optional(),
    ),
  })
  .superRefine((env, ctx) => {
    if (Boolean(env.REVIEW_PHONE_NUMBER) !== Boolean(env.REVIEW_OTP_CODE)) {
      ctx.addIssue({
        code: 'custom',
        path: [env.REVIEW_PHONE_NUMBER ? 'REVIEW_OTP_CODE' : 'REVIEW_PHONE_NUMBER'],
        message: 'Set REVIEW_PHONE_NUMBER and REVIEW_OTP_CODE together',
      })
    }
    for (const [name, keys] of [
      ['VAPID', ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT']],
      ['Razorpay', ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET']],
      ['AWS', ['AWS_REGION', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY']],
      [
        'Cloudflare Stream',
        ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_STREAM_API_TOKEN', 'CLOUDFLARE_STREAM_WEBHOOK_SECRET'],
      ],
    ]) {
      const missing = keys.filter((key) => !env[key])
      if (missing.length > 0 && missing.length < keys.length) {
        ctx.addIssue({
          code: 'custom',
          path: [missing[0]],
          message: `Set all the ${name} settings or none (missing ${missing.join(', ')})`,
        })
      }
    }
    const r2 = ['R2_ENDPOINT', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_PUBLIC_URL']
    const r2Missing = r2.filter((key) => !env[key])
    if (r2Missing.length > 0 && r2Missing.length < r2.length) {
      ctx.addIssue({
        code: 'custom',
        path: [r2Missing[0]],
        message: `Set all the R2 settings or none (missing ${r2Missing.join(', ')})`,
      })
    }
    if (env.NODE_ENV === 'production' && (!env.WHATSAPP_PHONE_NUMBER_ID || !env.WHATSAPP_ACCESS_TOKEN)) {
      ctx.addIssue({
        code: 'custom',
        path: ['WHATSAPP_ACCESS_TOKEN'],
        message: 'WhatsApp credentials are required in production',
      })
    }
  })

export function loadEnv(source = process.env) {
  const result = EnvSchema.safeParse(source)
  if (!result.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`)
  }
  return result.data
}
