// Grants or removes Loot admin access (reviewing reports on the website's /admin/reports).
//
//   npm run admin --workspace=apps/api -- +919876543210            make this account an admin
//   npm run admin --workspace=apps/api -- +919876543210 --remove   take it away
//   npm run admin --workspace=apps/api                              list the admins
//
// The person must have signed in once. Uses MONGODB_URI from apps/api/.env or the environment, so the
// same command works against production when MONGODB_URI points there.

import mongoose from 'mongoose'
import { loadEnv } from '../src/config/env.js'
import { User } from '../src/modules/users/user.model.js'

try {
  process.loadEnvFile()
} catch {
  // no .env file
}
const env = loadEnv()

const phone = process.argv.slice(2).find((arg) => !arg.startsWith('--'))
const remove = process.argv.includes('--remove')

async function main() {
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5_000 })
  console.log(`Database "${mongoose.connection.db.databaseName}"`)
  if (!phone) {
    const admins = await User.find({ isAdmin: true }).select('phoneNumber name').lean()
    console.log(admins.length ? admins.map((a) => `  ${a.phoneNumber}  ${a.name}`).join('\n') : 'No admins yet.')
  } else if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
    process.exitCode = 1
    console.error('Give the phone number with its country code, like +919876543210.')
  } else {
    const user = await User.findOneAndUpdate({ phoneNumber: phone }, { isAdmin: !remove }, { returnDocument: 'after' })
    if (!user) {
      process.exitCode = 1
      console.error(`No account for ${phone}. Sign in with it once, then run this again.`)
    } else {
      console.log(`${phone} ${remove ? 'is no longer an admin' : 'is now an admin'}.`)
    }
  }
  await mongoose.disconnect()
}

main().catch(async (err) => {
  console.error(err)
  await mongoose.disconnect()
  process.exit(1)
})
