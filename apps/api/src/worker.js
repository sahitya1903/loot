// The job worker: processes the loot lifecycle and alert queues, with no HTTP server. Run it as its own
// service from the same image (`node src/worker.js`, or `npm run worker`) and set RUN_JOBS=false on the API,
// so request handling and job bursts (a big follower fan-out, the trending pass) don't slow each other.
// Several workers may run: BullMQ hands each job to one of them.

import { startRuntime } from './runtime.js'

const { logger, runJobs } = await startRuntime('worker')
await runJobs()
logger.info('Loot worker running')
