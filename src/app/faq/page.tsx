import type { Metadata } from 'next';
import Link from 'next/link';
import { site } from '@/config/site';
import { formatDay } from '@/components/format';
import { Disclosure } from '@/components/read/Disclosure';
import { breadcrumbLd, JsonLd } from '@/components/read/JsonLd';
import { ReadPage, type TocEntry } from '@/components/read/ReadPage';
import { plainText, Rich } from '@/components/read/Rich';
import { publicCoverage } from '@/content/coverage';
import { PAGE_DATES } from '@/content/dates';
import { buildFaq } from '@/content/faq';
import { loadSiteSummary } from '../_lib/data';
import { pageMetadata } from '../_lib/seo';
import styles from './faq.module.css';

const DESCRIPTION = `Short answers about ${site.name}: how to read the results, what a flag means and how often it is wrong, why the API and not the app, monitors, keys, costs, data.`;

export const metadata: Metadata = pageMetadata({
  title: `${site.name} FAQ: results, flags, monitors and data`,
  absolute: true,
  description: DESCRIPTION,
  path: '/faq',
});

export default async function FaqPage() {
  // The cached site summary the home page reads: one answer says whether real results exist yet, another
  // how many model APIs are tested.
  const summary = await loadSiteSummary();
  const groups = buildFaq(publicCoverage(summary), summary.models.filter((m) => m.active && !m.simulated).length);
  // The questions are already listed in the page as collapsed rows; the side list names only the groups.
  const toc: TocEntry[] = groups.map((g) => ({ id: g.id, label: g.title }));
  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: groups.flatMap((g) =>
      g.items.map((i) => ({
        '@type': 'Question',
        name: i.question,
        acceptedAnswer: { '@type': 'Answer', text: i.answer.map(plainText).join('\n\n') },
      })),
    ),
  };

  return (
    <>
      <JsonLd data={faqLd} />
      <JsonLd data={breadcrumbLd([], { label: 'FAQ', path: '/faq' })} />
      <ReadPage
        title="FAQ"
        lede="Each answer starts with the short version. The methodology has the full detail."
        meta={<span>Last updated {formatDay(PAGE_DATES.faq.updated)}</span>}
        toc={toc}
      >
        {groups.map((g) => (
          <section key={g.id} aria-labelledby={g.id} className={styles.group}>
            <h2 id={g.id}>{g.title}</h2>
            {g.items.map((item) => (
              <Disclosure key={item.id} summary={<h3 id={item.id}>{item.question}</h3>}>
                {item.answer.map((para, n) => (
                  <p key={n} className={n === 0 ? styles.direct : undefined}>
                    <Rich text={para} />
                  </p>
                ))}
              </Disclosure>
            ))}
          </section>
        ))}
        <p className={styles.more}>
          Not answered here? The <Link href="/methodology">methodology</Link> covers the statistics in full, and the{' '}
          <Link href="/docs">docs</Link> cover private monitors. The <Link href="/glossary">glossary</Link> defines terms
          such as pass rate, model alias and false alarm, and the guides explain{' '}
          <Link href="/guides/detect-silent-model-updates">how to detect a silent model update</Link> and{' '}
          <Link href="/guides/llm-eval-sample-size">how many samples an eval needs</Link>.
        </p>
      </ReadPage>
    </>
  );
}
