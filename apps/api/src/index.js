// The API: Express and Socket.io on one port. With RUN_JOBS (the default) it also processes the background
// jobs; in production a separate worker (worker.js) can take them over.

import { createServer } from 'node:http'
import { createApp } from './app.js'
import { createLoggingOtpSender, createWhatsAppOtpSender } from './modules/auth/otpSender.js'
import { createMediaStore } from './modules/uploads/uploads.routes.js'
import { startRuntime } from './runtime.js'

const { env, logger, redis, tokens, realtime, alerts, lifecycle, photoChecks, runJobs } = await startRuntime('api')

const otpSender =
  env.WHATSAPP_PHONE_NUMBER_ID && env.WHATSAPP_ACCESS_TOKEN
    ? createWhatsAppOtpSender({
        phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
        accessToken: env.WHATSAPP_ACCESS_TOKEN,
        template: env.WHATSAPP_OTP_TEMPLATE,
      })
    : createLoggingOtpSender(logger)

const media = createMediaStore({ env })
if (media?.kind === 'local') logger.info(`Photo uploads are stored in ${media.localDir} (no R2 settings)`)
if (!media) logger.warn('Photo upload is off: set the R2_* settings to turn it on')
if (!env.RAZORPAY_KEY_ID) logger.info('Payments are off: set the RAZORPAY_* settings to turn them on')
if (!env.CLOUDFLARE_ACCOUNT_ID) logger.info('Loot video is off: set the CLOUDFLARE_* settings to turn it on')

const app = createApp({ env, logger, redis, otpSender, realtime, lifecycle, alerts, photoChecks, tokens, media })
// Express handles plain HTTP; Socket.io takes /socket.io/ on the same port.
const server = createServer(app)
realtime.io.attach(server)
if (env.RUN_JOBS) await runJobs()
else logger.info('Background jobs run in the worker (RUN_JOBS=false): start `node src/worker.js`')

server.listen(env.PORT, () => {
  logger.info(`Loot API listening on http://localhost:${env.PORT}`)
})
