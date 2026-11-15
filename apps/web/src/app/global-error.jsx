'use client'

// Last-resort error screen when the root layout itself fails. It replaces the whole document,
// so it brings its own <html> and plain styles. Reports the error to Sentry when it's on.

import { useEffect } from 'react'
import * as Sentry from '@sentry/nextjs'

export default function GlobalError({ error, retry }) {
  useEffect(() => {
    Sentry.captureException(error)
  }, [error])

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          background: '#0c0c0e',
          color: '#fff',
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <title>Something went wrong · Loot</title>
        <main
          style={{
            minHeight: '100dvh',
            display: 'grid',
            placeItems: 'center',
            textAlign: 'center',
            padding: 24,
          }}
        >
          <div>
            <h1 style={{ fontSize: 24, marginBottom: 8 }}>Something went wrong</h1>
            <p style={{ opacity: 0.7, marginBottom: 20 }}>
              Please try again. If it keeps happening, reload the page.
            </p>
            <button
              type="button"
              onClick={() => retry()}
              style={{
                padding: '10px 20px',
                borderRadius: 999,
                border: 0,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  )
}
