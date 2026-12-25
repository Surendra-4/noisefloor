import type { Metadata } from 'next';
import Link from 'next/link';
import { Fragment } from 'react';
import { site } from '@/config/site';
import { formatDay } from '@/components/format';
import { breadcrumbLd, JsonLd } from '@/components/read/JsonLd';
import { ReadPage } from '@/components/read/ReadPage';
import { newestGuideUpdate } from '@/content/dates';
import { pageMetadata } from '../_lib/seo';
import { GUIDE as DETECT } from './detect-silent-model-updates/meta';
import { GUIDE as SAMPLE_SIZE } from './llm-eval-sample-size/meta';
import { GUIDE as ALIASES } from './model-aliases-and-pinned-versions/meta';

export const metadata: Metadata = pageMetadata({
  title: 'Guides to measuring AI model change',
  description: `Plain-language guides from ${site.name}: whether a model got worse, how to detect a silent model update, model aliases, and how many samples an eval needs.`,
  path: '/guides',
});

/** Every guide, the public question first: its address, its heading and its lede as the guide shows them. */
const GUIDES = [
  {
    path: '/guides/did-chatgpt-get-dumber',
    h1: 'Did ChatGPT get dumber?',
    lede: 'How to tell a real model change from noise: what is known, what model makers have confirmed, and how to check for yourself.',
  },
  DETECT,
  ALIASES,
  SAMPLE_SIZE,
];

export default function GuidesPage() {
  return (
    <>
      <JsonLd data={breadcrumbLd([], { label: 'Guides', path: '/guides' })} />
      <ReadPage
        title="Guides"
        lede="Plain-language explanations of how to measure whether an AI model changed."
        // The index changes when a guide does: the date of its newest guide, as the sitemap gives it.
        meta={<span>Last updated {formatDay(newestGuideUpdate())}</span>}
      >
        {/* Each guide is a heading of its own, so the page heading is not repeated as a list title. */}
        {GUIDES.map((g) => (
          <Fragment key={g.path}>
            <h2 id={g.path.slice('/guides/'.length)}>
              <Link href={g.path} className="link-heading">
                {g.h1}
              </Link>
            </h2>
            <p>{g.lede}</p>
          </Fragment>
        ))}
        <p>
          For the full statistical method behind the results, read the <Link href="/methodology">methodology</Link>. For
          short answers, see the <Link href="/faq">FAQ</Link>, and for the terms these guides use, the{' '}
          <Link href="/glossary">glossary</Link>.
        </p>
      </ReadPage>
    </>
  );
}
