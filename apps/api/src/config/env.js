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

    // Only needed if "enhanced push security" is turned on for the Expo project.
    EXPO_ACCESS_TOKEN: optionalString,

    // Error reporting. Off when unset (local development, tests).
    SENTRY_DSN: optionalString,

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
