import * as Sentry from '@sentry/node'
import { pino } from 'pino'

export function createLogger(env) {
  return pino({
    level: env.LOG_LEVEL,
    redact: ['req.headers.authorization', 'req.headers.cookie'],
    transport: env.NODE_ENV === 'development' ? { target: 'pino-pretty' } : undefined,
    hooks: {
      // Anything logged at error level with an `err` also goes to Sentry: unhandled request
      // errors, job workers, Redis and MongoDB. A no-op until index.js calls Sentry.init.
      logMethod(args, method, level) {
        if (level >= pino.levels.values.error && args[0]?.err instanceof Error) Sentry.captureException(args[0].err)
        method.apply(this, args)
      },
    },
  })
}
