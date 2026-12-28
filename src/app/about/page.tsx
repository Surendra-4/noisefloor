import type { Metadata } from 'next';
import Link from 'next/link';
import { site } from '@/config/site';
import { formatDay } from '@/components/format';
import { testedModels } from '@/components/models/reading';
import { breadcrumbLd, JsonLd, organization } from '@/components/read/JsonLd';
import { ReadPage } from '@/components/read/ReadPage';
import { Rich } from '@/components/read/Rich';
import { publicCoverage } from '@/content/coverage';
import { PAGE_DATES } from '@/content/dates';
import { buildFaq } from '@/content/faq';
import { suiteNumbers } from '@/content/numbers';
import { loadSiteSummary } from '../_lib/data';
import { pageMetadata } from '../_lib/seo';
import { aboutLede } from './lede';
import { AboutOwner } from './owner';

// Who runs the site, the licence and the way to get in touch appear when the owner has set them (src/config/site.ts);
// funding and conflicts of interest are left out until the owner states them: no placeholders.
export const metadata: Metadata = pageMetadata({
  title: `About ${site.name}: how models are chosen and how to cite`,
  absolute: true,
  description: `What ${site.name} tests each day, how the tracked model APIs are chosen, and how to cite a result with its date and harness version.`,
  path: '/about',
});

export default async function AboutPage() {
  // The cached site summary the home page reads, for the model count and the first tracked day.
  const summary = await loadSiteSummary();
  const coverage = publicCoverage(summary);
  const models = testedModels(summary.models).length;
  // The FAQ is the one source for both sections, so the two pages cannot say different things. It takes the
  // same count of real model APIs in the daily run as the lede, computed the way the FAQ page computes it.
  const faq = buildFaq(coverage, models).flatMap((g) => g.items);
  // Both paragraphs: the first says how many model APIs are configured and names them, so the count the
  // second refers to ("None of the 13 …") has been stated on this page.
  const chosen = faq.find((i) => i.id === 'which-models')?.answer.slice(0, 2) ?? [];
  const cite = faq.find((i) => i.id === 'how-to-cite')?.answer ?? [];
  const aboutLd = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'AboutPage', url: `${site.url}/about`, name: `About ${site.name}`, mainEntity: { '@id': organization['@id'] } },
      organization,
    ],
  };

  return (
    <>
      <JsonLd data={aboutLd} />
      <JsonLd data={breadcrumbLd([], { label: 'About', path: '/about' })} />
      <ReadPage
        title={`About ${site.name}`}
        lede={aboutLede({ items: suiteNumbers.items, models, since: coverage.since })}
        meta={<span>Last updated {formatDay(PAGE_DATES.about.updated)}</span>}
      >
        {chosen.length > 0 ? (
          <>
            <h2 id="how-models-are-chosen">How models are chosen</h2>
            {chosen.map((paragraph) => (
              <p key={paragraph}>
                <Rich text={paragraph} />
              </p>
            ))}
          </>
        ) : null}
        {cite.length > 0 ? (
          <>
            <h2 id="how-to-cite">How to cite</h2>
            {cite.map((para, n) => (
              <p key={n}>
                <Rich text={para} />
              </p>
            ))}
          </>
        ) : null}
        <p>
          Readings for each model are on the <Link href="/models">models page</Link>, and the{' '}
          <Link href="/methodology">methodology</Link> explains how answers are graded and how a change is flagged.
          {/* With an operator named, the "Who runs it" section below says this. */}
          {site.repoUrl && !site.operatorName ? (
            <>
              {' '}
              The <a href={site.repoUrl}>source code</a> is public.
            </>
          ) : null}
        </p>
        <AboutOwner />
      </ReadPage>
    </>
  );
}
