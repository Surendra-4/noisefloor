import type { Metadata } from 'next';
import Link from 'next/link';
import { Fragment } from 'react';
import { formatDay } from '@/components/format';
import { breadcrumbLd, JsonLd } from '@/components/read/JsonLd';
import { ReadPage, type TocEntry } from '@/components/read/ReadPage';
import { plainText, Rich } from '@/components/read/Rich';
import { References } from '@/components/read/Sources';
import { site } from '@/config/site';
import { PAGE_DATES } from '@/content/dates';
import { pageMetadata } from '@/app/_lib/seo';
import { GLOSSARY } from './meta';
import { TERMS } from './terms';

const dates = PAGE_DATES.glossary;
const PAGE_URL = `${site.url}${GLOSSARY.path}`;
const SET_ID = `${PAGE_URL}#terms`;

export const metadata: Metadata = pageMetadata({ title: GLOSSARY.title, description: GLOSSARY.description, path: GLOSSARY.path });

const TOC: TocEntry[] = TERMS.map((t) => ({ id: t.id, label: t.term }));

/** Every term as a DefinedTerm, its description the visible definition as plain text. */
const termsLd = {
  '@context': 'https://schema.org',
  '@type': 'DefinedTermSet',
  '@id': SET_ID,
  name: `${site.name} glossary`,
  url: PAGE_URL,
  hasDefinedTerm: TERMS.map((t) => ({
    '@type': 'DefinedTerm',
    name: t.term,
    description: plainText(t.definition),
    url: `${PAGE_URL}#${t.id}`,
    inDefinedTermSet: SET_ID,
  })),
};

const SOURCE_IDS = [...new Set(TERMS.flatMap((t) => t.sources ?? []))];

export default function GlossaryPage() {
  return (
    <>
      <JsonLd data={termsLd} />
      <JsonLd data={breadcrumbLd([], { label: GLOSSARY.h1, path: GLOSSARY.path })} />
      <ReadPage
        title={GLOSSARY.h1}
        lede={GLOSSARY.lede}
        meta={<span>Last updated {formatDay(dates.updated)}</span>}
        toc={TOC}
      >
        {TERMS.map((t) => (
          <Fragment key={t.id}>
            <h2 id={t.id}>{t.term}</h2>
            <p>
              <Rich text={t.definition} />
            </p>
            {t.note ? (
              <p>
                <Rich text={t.note} />
              </p>
            ) : null}
            <p>
              <Link href={t.link.href} className="link-standalone">
                {t.link.label}
              </Link>
            </p>
          </Fragment>
        ))}

        {/* No id: the contents list and the anchors are for the terms. */}
        <h2>Sources</h2>
        <References ids={SOURCE_IDS} />
      </ReadPage>
    </>
  );
}
