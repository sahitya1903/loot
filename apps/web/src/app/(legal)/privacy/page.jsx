import Link from 'next/link'

export const metadata = { title: 'Privacy policy · Loot' }

export default function PrivacyPage() {
  return (
    <>
      <h1>Privacy policy</h1>
      <p className="text-sm text-white/50">Last updated 8 December 2026</p>

      <p>
        Loot shows you offers and drops from businesses near you, right now. This policy explains
        what we collect when you use the Loot app and website, why, who else handles it, and how to
        delete it. We don’t sell your data and we don’t show ads.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>
          <strong>Your phone number</strong>, to sign you in. We send a one-time code to it over
          WhatsApp.
        </li>
        <li>
          <strong>Profile details you choose to add</strong>: name, username, a short bio, your city
          and interests.
        </li>
        <li>
          <strong>What you do in Loot</strong>: loot you save, claim and redeem, businesses you
          follow, loot you share, and the alerts we send you. Loot views are counted in total only;
          we don’t record who viewed what.
        </li>
        <li>
          <strong>Your location</strong>, from your device or an area you pick, sent with each feed
          request to find loot near you. We use it to answer that request and don’t store it on your
          account.
        </li>
        <li>
          <strong>Your device’s push token</strong>, if you allow notifications, so we can send
          alerts to that device.
        </li>
        <li>
          <strong>Business accounts</strong> also give us the business name, username, category,
          description, logo, and each branch’s name, address, map location, opening hours and phone
          number. These are shown publicly in Loot.
        </li>
        <li>
          <strong>Technical data</strong>: your IP address and request details are recorded in
          server logs and used to stop abuse (for example, too many sign-in attempts). The website
          uses Vercel Web Analytics to count page visits without cookies.
        </li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To sign you in and keep you signed in.</li>
        <li>To show loot near you and rank your feeds.</li>
        <li>
          To reserve loot you claim, give you a redemption code, and let the business redeem it.
        </li>
        <li>To send the alerts you’ve allowed, such as new loot from businesses you follow.</li>
        <li>To keep Loot secure, prevent abuse and fix problems.</li>
      </ul>

      <h2>Who can see what</h2>
      <ul>
        <li>We never show your phone number to businesses or other users.</li>
        <li>
          When you redeem loot, the business sees the redemption code and that it was used. Each
          business sees totals for its own loot, such as how many people saved or claimed it.
        </li>
        <li>Business profiles, branches and their loot are public.</li>
      </ul>

      <h2>Services that handle data for us</h2>
      <ul>
        <li>
          <strong>Meta (WhatsApp)</strong> delivers sign-in codes, so it receives your phone number
          and the code.
        </li>
        <li>
          <strong>Expo</strong> and <strong>Google Firebase Cloud Messaging</strong> deliver push
          notifications to your device.
        </li>
        <li>
          <strong>Sentry</strong> receives error and crash reports so we can fix problems: what went
          wrong, the device or browser type and the app version. We don’t add your phone number to
          them.
        </li>
        <li>
          <strong>MongoDB Atlas</strong> stores our database in Mumbai, India. Our servers and
          caches run with cloud hosting providers, and <strong>Vercel</strong> hosts the website.
        </li>
      </ul>
      <p>
        They process data only to provide these services to us. We may also share data when the law
        requires it.
      </p>

      <h2>How long we keep it</h2>
      <ul>
        <li>Your account and activity: until you delete your account.</li>
        <li>Sign-in codes: 10 minutes. Sessions on a device: 30 days without use.</li>
        <li>Alerts in your inbox: 30 days.</li>
        <li>
          Short-lived records used for rate limits and to stop abuse (tied to an IP address, phone
          number or account): up to 24 hours.
        </li>
        <li>Server logs: kept by our hosting providers for a limited period, then deleted.</li>
      </ul>

      <h2>Deleting your account and your rights</h2>
      <p>
        You can delete your account at any time: in the app, go to{' '}
        <strong>Profile → Delete account</strong>, or use{' '}
        <Link href="/delete-account" className="text-white underline">
          the account deletion page
        </Link>
        . This removes your profile, phone number, saves, claims, follows, alerts, devices and
        sessions. If you run a business, the business is deleted and its loot taken down.
      </p>
      <p>
        You can change your profile details in the app or on the website at any time. You can also
        contact us to ask what data we hold about you, to correct it, or to raise a complaint.
        Residents of India have these rights under the Digital Personal Data Protection Act, 2023.
      </p>

      <h2>Security</h2>
      <p>
        Data travels over encrypted connections. Sign-in codes and session tokens are stored only as
        hashes, codes lock after five wrong attempts, and sessions can be revoked.
      </p>

      <h2>Age</h2>
      <p>Loot is for people aged 18 and over.</p>

      <h2>Changes</h2>
      <p>
        If we change this policy, we’ll update the date above. For significant changes, we’ll tell
        you in the app before they apply.
      </p>
    </>
  )
}
