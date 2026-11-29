// Android App Links: tells Android that the Loot app may open this site's /loot/ links
// (the intent filter is in apps/mobile/app.config.js). ANDROID_CERT_SHA256 is the app signing
// key's SHA-256 fingerprint (`eas credentials -p android`), or several, comma-separated. Unset,
// this answers 404 and Android keeps opening loot links in the browser.

// android.package in apps/mobile/app.json
const ANDROID_PACKAGE = 'app.loot.mobile'

export const dynamic = 'force-dynamic'

export function GET() {
  const fingerprints = (process.env.ANDROID_CERT_SHA256 ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
  if (!fingerprints.length) return new Response('Not found', { status: 404 })
  return Response.json([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: ANDROID_PACKAGE,
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ])
}
