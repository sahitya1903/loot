import Link from 'next/link'

// Shared frame for the privacy policy and terms: plain, readable, public (no sign-in).
// NEXT_PUBLIC_SUPPORT_EMAIL is the contact address both pages give.

const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL

export default function LegalLayout({ children }) {
  return (
    <div className="min-h-[100dvh] bg-[#0c0c0e] text-white/80">
      <header className="mx-auto flex max-w-2xl items-center justify-between px-6 py-6">
        <Link href="/" className="text-lg font-bold text-white">
          Loot.
        </Link>
        <nav className="flex gap-4 text-sm">
          <Link href="/privacy" className="hover:text-white">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-white">
            Terms
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-2xl px-6 pb-16 text-[15px] leading-relaxed [&_h1]:mb-1 [&_h1]:text-3xl [&_h1]:font-bold [&_h1]:text-white [&_h2]:mt-10 [&_h2]:mb-3 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-white [&_li]:mt-1 [&_p]:mt-3 [&_strong]:text-white [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
        {children}

        <h2>Contact</h2>
        <p>
          Questions about these terms or your data:{' '}
          {SUPPORT_EMAIL ? (
            <a href={`mailto:${SUPPORT_EMAIL}`} className="text-white underline">
              {SUPPORT_EMAIL}
            </a>
          ) : (
            'use the contact email on our Google Play listing'
          )}
          .
        </p>
      </main>
    </div>
  )
}
