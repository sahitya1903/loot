const nextConfig = {
  // @loot/shared is an uncompiled workspace package — let Next compile it.
  transpilePackages: ['@loot/shared'],
  // The push service worker (public/sw.js): always fetched fresh, and allowed to load nothing else.
  async headers() {
    return [
      {
        source: '/sw.js',
        headers: [
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ]
  },
  allowedDevOrigins: [
    // LAN address allowed to open the dev server (testing from a phone)
    '10.145.2.167',
  ],
}

export default nextConfig
