// Dynamic config on top of app.json.
//
// The API URL is baked into the JS bundle at build time (EXPO_PUBLIC_API_URL). Development and
// demo builds talk to a plain-http API on the dev machine (10.0.2.2 from the emulator, the LAN IP
// from a phone), which Android blocks by default since Android 9. Allow cleartext traffic only
// when the API is http, so an https production build stays strict.
//
// Push on Android goes through FCM, which needs google-services.json in the build. EAS builds get
// it from the GOOGLE_SERVICES_JSON file variable; local builds use ./google-services.json if present
// (gitignored). Without it the app still runs; it just can't get a push token. See DEPLOY.md.
const fs = require('node:fs');
const path = require('node:path');

function googleServicesFile() {
  if (process.env.GOOGLE_SERVICES_JSON) return process.env.GOOGLE_SERVICES_JSON;
  const local = path.join(__dirname, 'google-services.json');
  return fs.existsSync(local) ? './google-services.json' : undefined;
}

// Android App Links: https links to /loot/… on the website open the app instead of the browser,
// and Expo Router sends them to app/loot/[id]. Android checks the website's
// /.well-known/assetlinks.json (ANDROID_CERT_SHA256 in apps/web) before it does. Only for an https
// website (EXPO_PUBLIC_WEB_URL); without one, loot links open in the browser.
function appLinkFilters() {
  const webUrl = process.env.EXPO_PUBLIC_WEB_URL ?? '';
  if (!webUrl.startsWith('https://')) return [];
  return [
    {
      action: 'VIEW',
      autoVerify: true,
      data: [
        {
          scheme: 'https',
          host: new URL(webUrl).hostname,
          pathPrefix: '/loot/',
        },
      ],
      category: ['BROWSABLE', 'DEFAULT'],
    },
  ];
}

module.exports = ({ config }) => {
  const apiUrl = process.env.EXPO_PUBLIC_API_URL ?? '';
  const devApi = apiUrl === '' || apiUrl.startsWith('http://');
  const servicesFile = googleServicesFile();

  return {
    ...config,
    android: {
      ...config.android,
      ...(servicesFile ? { googleServicesFile: servicesFile } : {}),
      intentFilters: appLinkFilters(),
    },
    plugins: [
      ...config.plugins,
      [
        'expo-build-properties',
        {
          android: {
            usesCleartextTraffic: devApi,
            // Demo builds: modern phones + the x86_64 emulator only, for a faster build and a
            // smaller APK. Production builds keep every ABI.
            ...(devApi ? { buildArchs: ['arm64-v8a', 'x86_64'] } : {}),
          },
        },
      ],
    ],
  };
};
