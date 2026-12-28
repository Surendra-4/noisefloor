import type { Metadata } from 'next';
import Link from 'next/link';
import { formatDay } from '@/components/format';
import { breadcrumbLd, JsonLd, website } from '@/components/read/JsonLd';
import { ReadPage, type TocEntry } from '@/components/read/ReadPage';
import { site } from '@/config/site';
import { pageMetadata } from '../_lib/seo';
import { TERMS_OF_USE } from './meta';

// No governing-law clause: the owner's country is not known. The operator, the contact address and the data
// licence appear only when they are configured, as on the About page.
export const metadata: Metadata = pageMetadata({ title: TERMS_OF_USE.title, description: TERMS_OF_USE.description, path: TERMS_OF_USE.path });

const TOC: TocEntry[] = [
  { id: 'service', label: 'The service' },
  { id: 'readings', label: 'The public readings' },
  { id: 'account', label: 'Your account' },
  { id: 'monitors', label: 'Private monitors' },
  { id: 'acceptable-use', label: 'Acceptable use' },
  { id: 'availability', label: 'Availability' },
  { id: 'no-guarantee', label: 'No guarantee' },
  { id: 'closing', label: 'Closing an account' },
  { id: 'changes', label: 'Changes to these terms' },
  ...(site.contactEmail || site.issuesUrl ? [{ id: 'contact', label: 'Contact' }] : []),
];

const termsLd = {
  '@context': 'https://schema.org',
  '@type': 'WebPage',
  url: `${site.url}${TERMS_OF_USE.path}`,
  name: `${TERMS_OF_USE.title} · ${site.name}`,
  description: TERMS_OF_USE.description,
  dateModified: `${TERMS_OF_USE.updated}T00:00:00Z`,
  inLanguage: 'en-GB',
  isPartOf: { '@id': website['@id'] },
};

export default function TermsPage() {
  return (
    <>
      <JsonLd data={termsLd} />
      <JsonLd data={breadcrumbLd([], { label: TERMS_OF_USE.h1, path: TERMS_OF_USE.path })} />
      <ReadPage
        title={TERMS_OF_USE.h1}
        lede={TERMS_OF_USE.lede}
        meta={<span>Last updated {formatDay(TERMS_OF_USE.updated)}</span>}
        toc={TOC}
      >
        <h2 id="service">The service</h2>
        <p>
          {site.name} tests AI model APIs every day with a fixed set of questions and publishes the results. Reading them
          is free and needs no account. With an account you can also run private monitors: your own prompts, sent to a
          model on your own API key, with an alert when the results change. Private monitors are free during the beta, and{' '}
          <Link href="/pricing">pricing</Link> lists the limits.
          {site.operatorName ? ` ${site.name} is run by ${site.operatorName}.` : null}
        </p>

        <h2 id="readings">The public readings</h2>
        <p>
          The readings are statistical measurements of how model APIs answered these questions on given days. They are not
          a certification or an endorsement of any model, and they are not advice. A flag says that the results changed,
          not why. The method has <Link href="/methodology#limits">limits</Link>, and a reading or a flag can be wrong.
          Check anything important yourself before you act on it.
        </p>
        {site.dataLicenceUrl ? (
          <p>
            The published readings are released under <a href={site.dataLicenceUrl}>{site.dataLicenceName ?? 'this licence'}</a>.
            Its text says who may reuse them and how.
          </p>
        ) : null}

        <h2 id="account">Your account</h2>
        <p>
          Sign up with an email address that is yours. Keep your password to yourself, and do not use it anywhere else.
          You are responsible for what is done through your account. If you think someone else has got in, change your
          password on the <Link href="/account">account page</Link>, which signs out every other device, and replace your
          API keys with your provider.
        </p>

        <h2 id="monitors">Private monitors</h2>
        <ul>
          <li>
            A monitor runs on your own provider API key. Your provider charges you for every call it makes, and those
            charges are yours to pay. Set a spending limit with your provider if it offers one.
          </li>
          <li>Your provider&rsquo;s terms apply to those calls. Check that they allow this use.</li>
          <li>Use only keys that you are allowed to use, and prompts that you are allowed to send.</li>
          <li>
            Your prompts stay yours. You allow the site to store them, send them to the provider you chose, and store and
            grade the replies, because a monitor cannot run without that. The{' '}
            <Link href="/privacy#monitors">privacy policy</Link> says where this happens.
          </li>
          <li>
            Runs and alerts can be late, wrong or missing. Do not make a monitor the only thing that watches a system you
            depend on.
          </li>
        </ul>

        <h2 id="acceptable-use">Acceptable use</h2>
        <p>
          Programs are welcome to read the public pages, the JSON API and the change feed.
          {site.dataLicenceUrl ? (
            <>
              {' '}
              Reading them is not permission to reuse them: the <a href={site.dataLicenceUrl}>licence</a> says who may reuse
              the readings and how.
            </>
          ) : null}{' '}
          Please do not:
        </p>
        <ul>
          <li>break the law with the site, or use it to harm someone else;</li>
          <li>try to get into accounts, data or systems that are not yours, or around the site&rsquo;s limits;</li>
          <li>send so many requests that the site slows down for other people;</li>
          <li>point alerts at an address you have no right to send to;</li>
          <li>present a reading as a certification, or as {site.name}&rsquo;s endorsement of a product.</li>
        </ul>

        <h2 id="availability">Availability</h2>
        <p>
          The service is free and in beta. There is no promise that it will be available at any given time, that a daily
          test will run, or that a feature or limit will stay as it is.
        </p>

        <h2 id="no-guarantee">No guarantee</h2>
        <p>
          The site, its readings and its alerts are offered as they are, with no guarantee that they are accurate,
          complete or right for your purpose. As far as the law allows, whoever runs the site is not responsible for
          losses that come from using it or relying on it, including charges from your model provider. These terms do not
          take away any right that the law gives you and that cannot be signed away.
        </p>

        <h2 id="closing">Closing an account</h2>
        <p>
          You can delete your account at any time on the <Link href="/account">account page</Link>. The privacy policy
          says <Link href="/privacy#delete">what that deletes</Link>. An account that breaks these terms can be closed.
        </p>

        <h2 id="changes">Changes to these terms</h2>
        <p>
          These terms can change. The new version appears here, and the date at the top changes with it. If you go on
          using the site after that, the new terms apply to you.
        </p>

        {site.contactEmail ? (
          <>
            <h2 id="contact">Contact</h2>
            <p>
              Write to <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a> with a question about these terms.
            </p>
          </>
        ) : site.issuesUrl ? (
          <>
            <h2 id="contact">Contact</h2>
            <p>
              Questions about these terms can be asked in the project&rsquo;s <a href={site.issuesUrl}>public issue tracker</a>.
              Anyone can read what is posted there.
            </p>
          </>
        ) : null}
      </ReadPage>
    </>
  );
}
