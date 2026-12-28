import type { Metadata } from 'next';
import Link from 'next/link';
import { formatCount, formatDay } from '@/components/format';
import { breadcrumbLd, JsonLd, website } from '@/components/read/JsonLd';
import { ProseTable, ReadPage, type TocEntry } from '@/components/read/ReadPage';
import { monitorRunConfig, runConfig } from '@/config/monitoring';
import { site } from '@/config/site';
import { SESSION_COOKIE, SESSION_TTL_MS } from '@/server/auth/cookie';
import { pageMetadata } from '../_lib/seo';
import { PRIVACY } from './meta';

/*
 * Every statement here describes what the code does. When one of these changes, change the policy and its
 * date (./meta.ts) with it: src/db/schema.ts (what is stored), src/server/auth (passwords, sessions, links,
 * the daily clean-up in prune.ts), src/server/rate-limit.ts, src/server/monitors/retention.ts,
 * src/server/alerts/deliver.ts, src/app/api/client-errors (error reports), src/components/site/telemetry-url.ts
 * (what analytics leave out) and .github/workflows (monitors.yml runs monitors, daily-run.yml makes the
 * backups). What Vercel's two products record comes from its own documentation, linked in the text (read
 * 2026-12-26).
 */

export const metadata: Metadata = pageMetadata({ title: PRIVACY.title, description: PRIVACY.description, path: PRIVACY.path });

const SESSION_DAYS = SESSION_TTL_MS / 86_400_000;

const TOC: TocEntry[] = [
  { id: 'in-short', label: 'In short' },
  { id: 'visitors', label: 'If you only read the site' },
  { id: 'accounts', label: 'If you have an account' },
  { id: 'monitors', label: 'If you run a private monitor' },
  { id: 'companies', label: 'Who else handles it' },
  { id: 'how-long', label: 'How long it is kept' },
  { id: 'delete', label: 'Deleting your account' },
  { id: 'cookies', label: 'Cookies' },
  { id: 'changes', label: 'Changes to this policy' },
  ...(site.contactEmail || site.issuesUrl ? [{ id: 'contact', label: 'Contact' }] : []),
];

const policyLd = {
  '@context': 'https://schema.org',
  '@type': 'WebPage',
  url: `${site.url}${PRIVACY.path}`,
  name: `${PRIVACY.title} · ${site.name}`,
  description: PRIVACY.description,
  dateModified: `${PRIVACY.updated}T00:00:00Z`,
  inLanguage: 'en-GB',
  isPartOf: { '@id': website['@id'] },
};

export default function PrivacyPage() {
  return (
    <>
      <JsonLd data={policyLd} />
      <JsonLd data={breadcrumbLd([], { label: PRIVACY.h1, path: PRIVACY.path })} />
      <ReadPage
        title={PRIVACY.h1}
        lede={PRIVACY.lede}
        meta={<span>Last updated {formatDay(PRIVACY.updated)}</span>}
        toc={TOC}
      >
        <h2 id="in-short">In short</h2>
        <ul>
          {site.operatorName ? (
            <li>
              {site.name} is run by {site.operatorName}.
            </li>
          ) : null}
          <li>Reading the public site needs no account and sets no cookies.</li>
          <li>
            Visits to public pages are counted without cookies, and not at all if your browser sends a Global Privacy
            Control or Do Not Track signal.
          </li>
          <li>
            An account holds your email address, a scrambled form of your password, and what you put into your monitors.
            Provider API keys are encrypted before they are stored.
          </li>
          <li>
            You can delete your account, and everything in it, yourself at any time. Encrypted backups are made daily, and
            the copies that GitHub keeps expire within 14 days.
          </li>
          <li>The site carries no adverts and sends nothing to advertisers.</li>
        </ul>

        <h2 id="visitors">If you only read the site</h2>
        <p>
          <strong>Requests.</strong> Vercel, the company that hosts the site, receives every request your browser makes.
          A request carries your IP address, the page you asked for and the name of your browser. Vercel needs it to send
          the page back.
        </p>
        <p>
          <strong>Page views.</strong> Vercel Web Analytics counts visits, so that the site&rsquo;s operator can see which
          pages are read. For each view it records the time, the page, the page that linked to it if your browser passes
          that on, your approximate location (country, region and city), and your browser, operating system and type of
          device. It tells visits apart by a code worked out from the request, not by a cookie, and Vercel says it
          discards a visit after 24 hours (
          <a href="https://vercel.com/docs/analytics/privacy-policy">Vercel on Web Analytics</a>).
        </p>
        <p>
          <strong>Page speed.</strong> Vercel Speed Insights measures how quickly public pages load and respond, so that
          slow ones can be found. With each timing it records the page and the part of it that was timed, your connection
          type, country, browser, operating system and type of device, and a device number that Vercel says changes every
          24 hours (<a href="https://vercel.com/docs/speed-insights/privacy-policy">Vercel on Speed Insights</a>).
        </p>
        <p>
          <strong>What both leave out.</strong> Page addresses are sent without anything after a question mark or a hash
          sign. Neither product is told when you open a monitor, your account page, or a page that a password-reset or
          confirmation link leads to. Neither is told anything if your browser sends a Global Privacy Control or Do Not
          Track signal. If you are signed in, your visits to public pages are counted like anyone else&rsquo;s and are not
          linked to your account.
        </p>
        <p>
          <strong>Errors.</strong> When a page fails, the site stores a short summary of the error and the page&rsquo;s
          address without its query string. Email addresses are taken out of the summary, and nothing is stored with it
          about who saw the error.
        </p>
        <p>
          <strong>Counts that stop abuse.</strong> To slow down password guessing, the site counts attempts to sign in,
          sign up or reset a password, by IP address and by the email address typed in. It also counts error reports by
          IP address. For an IPv6 address it keeps only the first half.
        </p>

        <h2 id="accounts">If you have an account</h2>
        <p>The site stores:</p>
        <ul>
          <li>your email address, which you sign in with, and when you confirmed it;</li>
          <li>
            your password as a salted hash (scrypt), which can check a password but cannot be turned back into one;
          </li>
          <li>when the account was created;</li>
          <li>
            for each place you are signed in, a hash of the token in your cookie and when that session started and ends;
          </li>
          <li>for each confirmation or password-reset link, a hash of its token and when it expires;</li>
          <li>how many runs and test alerts you started recently, to keep them within the limits.</li>
        </ul>
        <p>
          If email is switched on for this site, it writes to you to confirm your address, to reset your password when
          someone asks for that, to tell you when someone tries to sign up with your address, and to send the alerts you
          choose to get by email. It sends no newsletters.
        </p>

        <h2 id="monitors">If you run a private monitor</h2>
        <p>
          <strong>What you give.</strong> The site stores each monitor&rsquo;s name, model, prompts, system prompt, checks
          and schedule, and the places its alerts go. A Slack or webhook address is encrypted before it is stored. Your
          provider API key is encrypted (AES-256-GCM) before it is stored. After that, only its label and last four
          characters are shown, and only to you.
        </p>
        <p>
          <strong>What a run does.</strong> A run decrypts your key in memory, sends your prompts to the model provider
          you chose, and forgets the key when it ends. It stores the replies (up to {formatCount(runConfig.outputStoreLimit)}{' '}
          characters each), whether they passed your checks, how long they took, how many tokens they used and which model
          the provider says answered, or the provider&rsquo;s error message. Scheduled runs happen on computers hosted by
          GitHub. A run you start with &ldquo;Run now&rdquo; happens on Vercel&rsquo;s.
        </p>
        <p>
          <strong>What an alert contains.</strong> The monitor&rsquo;s name and model, the pass rates, and the names of the
          prompts that moved most. If a run failed, it has the provider&rsquo;s error message instead. It does not contain
          your prompts or the model&rsquo;s replies.
        </p>
        <p>
          <strong>Who can see it.</strong> Your monitors, prompts and results are never shown on the public pages or in
          the public API. Prompts and replies are not encrypted the way keys are, so the site&rsquo;s operator could read
          them in the database. Leave other people&rsquo;s personal data out of your prompts.
        </p>

        <h2 id="companies">Who else handles it</h2>
        <p>
          The site runs on other companies&rsquo; services, and each one handles the part of your data that its job needs.
          The site&rsquo;s own servers and its database are in the eastern United States.
        </p>
        <ProseTable caption="Companies that handle data for the site" hideCaption>
          <thead>
            <tr>
              <th scope="col">Company</th>
              <th scope="col">What it does here</th>
              <th scope="col">What it handles</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Vercel</th>
              <td>Hosts the site, counts visits, measures page speed, and carries out the runs you start yourself</td>
              <td>Every request to the site, with whatever you send in its forms, and the prompts, replies and key of such a run</td>
            </tr>
            <tr>
              <th scope="row">Turso</th>
              <td>Hosts the database</td>
              <td>Everything this policy says the site stores</td>
            </tr>
            <tr>
              <th scope="row">GitHub</th>
              <td>Carries out scheduled monitor runs, sends their alerts, and makes and stores the daily database backup</td>
              <td>
                The prompts, replies and key of a run, and where its alerts go, while it lasts. A copy of everything the
                site stores, while the backup is being made. The backup it then keeps is encrypted
              </td>
            </tr>
            <tr>
              <th scope="row">Resend</th>
              <td>Delivers email, if email is switched on for this site</td>
              <td>Your email address and the message</td>
            </tr>
            <tr>
              <th scope="row">The model provider you choose</th>
              <td>Answers your monitor&rsquo;s prompts</td>
              <td>Your API key and prompts, under your own agreement with it</td>
            </tr>
            <tr>
              <th scope="row">Slack, or the owner of your webhook</th>
              <td>Receives alerts, if you add it as a channel</td>
              <td>The text of each alert</td>
            </tr>
          </tbody>
        </ProseTable>

        <h2 id="how-long">How long it is kept</h2>
        <ProseTable caption="How long each kind of data is kept" hideCaption>
          <thead>
            <tr>
              <th scope="col">Data</th>
              <th scope="col">Kept</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Request logs</th>
              <td>
                The site&rsquo;s operator can look back one hour. What Vercel keeps for itself is covered by its{' '}
                <a href="https://vercel.com/legal/privacy-notice">privacy notice</a>
              </td>
            </tr>
            <tr>
              <th scope="row">Page views and page speed</th>
              <td>
                The site&rsquo;s operator can look back one month for page views and seven days for page speed. Vercel says
                it may keep page views for longer
              </td>
            </tr>
            <tr>
              <th scope="row">Counts of attempts, error reports, runs and test alerts</th>
              <td>Deleted within about two days</td>
            </tr>
            <tr>
              <th scope="row">Error summaries</th>
              <td>Until the error has not happened for 90 days, then deleted within about two days</td>
            </tr>
            <tr>
              <th scope="row">Sessions</th>
              <td>
                Until you sign out, or {SESSION_DAYS} days after the session was last renewed. Expired ones are deleted
                within about two days
              </td>
            </tr>
            <tr>
              <th scope="row">Confirmation and reset links</th>
              <td>They work once, for 24 hours and one hour. Used and expired ones are deleted within about two days</td>
            </tr>
            <tr>
              <th scope="row">Model replies</th>
              <td>Each monitor&rsquo;s {monitorRunConfig.sampleRetentionRuns} most recent runs. Older replies are deleted</td>
            </tr>
            <tr>
              <th scope="row">Pass counts, alerts and other results</th>
              <td>Until you delete the monitor or your account</td>
            </tr>
            <tr>
              <th scope="row">Your email address, password hash, keys, channels and monitors</th>
              <td>Until you delete them or your account</td>
            </tr>
            <tr>
              <th scope="row">Backups of the database</th>
              <td>
                Made daily and encrypted. GitHub keeps each copy for 14 days, then deletes it. The database service also
                keeps one day of history
              </td>
            </tr>
          </tbody>
        </ProseTable>

        <h2 id="delete">Deleting your account</h2>
        <p>
          Open your <Link href="/account">account page</Link>, choose &ldquo;Delete account&rdquo; and enter your password.
          The site then deletes your email address, password hash, sessions, provider keys and alert channels, and every
          monitor with its prompts, replies, results and alert history. It happens at once and cannot be undone. You can
          also delete a single monitor, key or channel and keep the account.
        </p>
        <p>
          A few things can outlast the account. Backups are made daily, and one made before you deleted the account still
          holds your data. The copies that GitHub keeps expire within 14 days. Counts of recent attempts and runs are
          deleted within about two days. Alerts that were already sent stay where they arrived, and your model provider
          keeps what its own terms allow.
        </p>

        <h2 id="cookies">Cookies</h2>
        <p>
          The site sets one cookie, <code>{SESSION_COOKIE}</code>, and only when you sign in. It holds a random token that
          keeps you signed in. It lasts {SESSION_DAYS} days, is renewed when you load a page, and is removed when you sign
          out or delete your account. It is sent only over an encrypted connection, and scripts on the page cannot read
          it.
        </p>
        <p>
          Signing in cannot work without it, and the counting of visits and page speed sets no cookies, so there is no
          cookie banner.
        </p>

        <h2 id="changes">Changes to this policy</h2>
        <p>When this policy changes, the new version appears here and the date at the top changes with it.</p>

        {site.contactEmail ? (
          <>
            <h2 id="contact">Contact</h2>
            <p>
              Write to <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a> with a question about this policy, or
              to ask for a copy of your data, a correction or its deletion.
            </p>
          </>
        ) : site.issuesUrl ? (
          <>
            <h2 id="contact">Contact</h2>
            <p>
              {site.name} has no contact address. Questions about this policy can be asked in the project&rsquo;s{' '}
              <a href={site.issuesUrl}>public issue tracker</a>. Anyone can read what is posted there, so leave personal
              details out of it. If you can sign in, deleting your account removes what it holds, as{' '}
              <a href="#delete">Deleting your account</a> describes. There is no private way to ask for a copy of your data,
              a correction, or deletion without signing in.
            </p>
          </>
        ) : null}
      </ReadPage>
    </>
  );
}
