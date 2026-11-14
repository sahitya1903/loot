import Link from 'next/link'

export const metadata = { title: 'Terms of service · Loot' }

export default function TermsPage() {
  return (
    <>
      <h1>Terms of service</h1>
      <p className="text-sm text-white/50">Last updated 8 December 2026</p>

      <p>
        These terms apply when you use the Loot app or website. By signing in, you agree to them and
        to our{' '}
        <Link href="/privacy" className="text-white underline">
          privacy policy
        </Link>
        .
      </p>

      <h2>Your account</h2>
      <ul>
        <li>You must be 18 or older to use Loot.</li>
        <li>
          You sign in with your own phone number. Keep access to it secure; you’re responsible for
          what happens on your account.
        </li>
        <li>
          An account is either personal (to find and claim loot) or business (to post loot). A
          business account can’t claim its own loot.
        </li>
      </ul>

      <h2>Claiming loot</h2>
      <ul>
        <li>
          Claiming reserves one unit of the loot for you and gives you a redemption code. Show the
          code at the business before it expires.
        </li>
        <li>
          One claim per person per loot. Quantities are limited and loot ends at its expiry time.
        </li>
        <li>
          The offer is made by the business, not by Loot. The business is responsible for honouring
          it and for the goods or services, their price, quality and safety.
        </li>
      </ul>

      <h2>Posting loot as a business</h2>
      <ul>
        <li>
          Your business details, branches and loot must be accurate, lawful and not misleading.
          Prices and quantities you post are the ones you must honour.
        </li>
        <li>
          Redeem valid codes for loot you posted, while the loot is live and the code hasn’t
          expired.
        </li>
        <li>
          You must have the rights to the text and images you post. You let Loot show them in the
          app, on the website and in shared links while they’re live, and keep them for our records
          afterwards.
        </li>
        <li>We may take down loot or a business that breaks these terms.</li>
      </ul>

      <h2>Things you must not do</h2>
      <ul>
        <li>Use automated tools to claim, scrape or flood Loot, or get around its limits.</li>
        <li>Make fake claims, fake accounts, or pretend to be someone else.</li>
        <li>Post anything illegal, harmful, hateful or that infringes someone else’s rights.</li>
        <li>Try to break into, overload or interfere with Loot or other people’s accounts.</li>
      </ul>

      <h2>Ending your use</h2>
      <p>
        You can stop using Loot and{' '}
        <Link href="/delete-account" className="text-white underline">
          delete your account
        </Link>{' '}
        at any time. We may suspend or close accounts that break these terms or put other people at
        risk.
      </p>

      <h2>Our service</h2>
      <p>
        We work to keep Loot available and accurate, but it’s provided as it is. Loot can change,
        pause or end features, and loot shown in the app may be withdrawn or run out before you
        claim it. To the extent the law allows, Loot isn’t liable for indirect losses or for the
        acts of businesses or other users.
      </p>

      <h2>Law and changes</h2>
      <p>
        These terms are governed by the laws of India. If we change them, we’ll update the date
        above and tell you in the app about significant changes. Using Loot after a change means you
        accept the new terms.
      </p>
    </>
  )
}
