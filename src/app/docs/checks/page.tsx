import type { Metadata } from 'next';
import Link from 'next/link';
import { site } from '@/config/site';
import { CORE_SUITE } from '@/core/suite';
import { CHECK_KINDS, MAX_GRADED_CHARS, type Check, type CheckType } from '@/core/suite/checks';
import { formatDay } from '@/components/format';
import { describeCheck } from '@/components/read/checks';
import { breadcrumbLd, JsonLd } from '@/components/read/JsonLd';
import { ReadPage, type TocEntry } from '@/components/read/ReadPage';
import { PAGE_DATES } from '@/content/dates';
import { checkLimits, fmt } from '@/content/numbers';
import { pageMetadata } from '../../_lib/seo';
import { DocsPager, DocsRail, docsSubCrumbs } from '../_nav';
import styles from './checks.module.css';

const DESCRIPTION = `Every check type a ${site.name} monitor can use to grade a reply, with its fields and a real example from the public test suite.`;

const TYPES = Object.keys(CHECK_KINDS) as CheckType[];

export const metadata: Metadata = pageMetadata({
  title: `Check reference: ${TYPES.length} ways to grade a model reply`,
  description: DESCRIPTION,
  path: '/docs/checks',
  image: '/docs/opengraph-image',
});

/** The first public suite item that uses a check of this type, with that check. */
function suiteExample(type: CheckType): { itemId: string; prompt: string; check: Check } | null {
  for (const item of CORE_SUITE.items) {
    const check = item.checks.find((c) => c.type === type);
    if (check) return { itemId: item.id, prompt: item.prompt, check };
  }
  return null;
}

/** For a type the public suite does not use, an example written for this page (and labelled so). */
const WRITTEN: Partial<Record<CheckType, { prompt: string; check: Check }>> = {
  json_path: {
    prompt: 'Return the order as JSON with an "items" array of {name, qty}.',
    check: { type: 'json_path', path: 'items.0.qty', value: 2 },
  },
};

const TOC: TocEntry[] = [
  { id: 'how-checks-work', label: 'How checks work' },
  { id: 'reference', label: 'Reference', children: TYPES.map((t) => ({ id: t, label: CHECK_KINDS[t].label })) },
  { id: 'writing-good-checks', label: 'Writing good checks' },
];

const firstLine = (s: string) => {
  const line = s.split('\n')[0];
  return line.length > 140 ? `${line.slice(0, 140)}…` : line;
};

export default function ChecksPage() {
  return (
    <>
      <JsonLd data={breadcrumbLd(docsSubCrumbs, { label: 'Check reference', path: '/docs/checks' })} />
      <ReadPage
        title="Check reference"
        lede="The rules that decide whether a reply passes. The public suite and private monitors use the same ones."
        breadcrumbs={docsSubCrumbs}
        meta={<span>Last updated {formatDay(PAGE_DATES.docs.updated)}</span>}
        rail={<DocsRail current="/docs/checks" toc={TOC} />}
        railLabel="Docs"
      >
        <h2 id="how-checks-work">How checks work</h2>
        <p>
          Each prompt has between {checkLimits.min} and {checkLimits.max} checks. A reply passes only when every check passes. Checks are plain rules
          run by code, never another model, so the same reply always gets the same result. When a check fails, the
          monitor shows a few words on why, such as <code>answer was &quot;paris&quot;</code> or{' '}
          <code>412 words, max 300</code>.
        </p>
        <p>
          Text comparisons ignore case. Checks that look for an answer read an <code>ANSWER:</code> line first, so ask for
          one in your prompt (&ldquo;Finish with a line ANSWER: &lt;city&gt;&rdquo;). Every graded reply also records whether it
          read as a refusal, whether or not you added a refusal check.
        </p>
        <p>
          A reply cut off by your output token cap is graded on the text that arrived, so leave room for the part your
          checks read. Grading has fixed limits. A reply longer than {fmt(MAX_GRADED_CHARS)} characters is not graded: every check
          fails with the detail <code>not graded</code>, so nothing can hide past a cut-off. A pattern check may run for
          50 ms and all pattern checks on one reply share 100 ms; a check that runs out of time fails and says so. The
          search for JSON inside a reply tries a limited number of opening brackets, so put the JSON early or alone.
        </p>

        <h2 id="reference">Reference</h2>
        <p>
          The example under each type is a real check from the public test suite, with the question it belongs to,
          unless it is marked as written for this page.
        </p>
        {TYPES.map((type) => {
          const kind = CHECK_KINDS[type];
          const real = suiteExample(type);
          const example = real ?? (WRITTEN[type] ? { itemId: null, ...WRITTEN[type]! } : null);
          return (
            <section key={type} aria-labelledby={type} className={styles.entry}>
              <h3 id={type}>
                {kind.label} <code className={styles.key}>{type}</code>
              </h3>
              <p>{kind.description}</p>
              {kind.fields.length > 0 ? (
                <dl className={styles.fields}>
                  {kind.fields.map((f) => (
                    <div key={f.name} className={styles.field}>
                      <dt>
                        <code>{f.name}</code>
                        {f.optional ? <span className={styles.optional}>optional</span> : null}
                      </dt>
                      <dd>
                        {f.help}
                        {f.options ? ` One of: ${f.options.join(', ')}.` : ''}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className={styles.nofields}>No settings.</p>
              )}
              {example ? (
                <div className={styles.example}>
                  <p className={styles.exampleHead}>
                    {example.itemId ? (
                      <>
                        Example from public question <code>{example.itemId}</code>
                      </>
                    ) : (
                      'Example written for this page'
                    )}
                  </p>
                  <p className={styles.examplePrompt}>
                    {example.itemId ? 'Question' : 'Prompt'}: {firstLine(example.prompt)}
                  </p>
                  <p>Passes when: {describeCheck(example.check)}</p>
                  <pre>
                    <code>{JSON.stringify(example.check, null, 2)}</code>
                  </pre>
                </div>
              ) : null}
            </section>
          );
        })}

        <h2 id="writing-good-checks">Writing good checks</h2>
        <ul>
          <li>
            <strong>Check the answer, not the wording.</strong> &ldquo;Final answer is&rdquo; and &ldquo;Numeric
            answer&rdquo; survive a model that explains more or less around the answer; &ldquo;Whole reply equals&rdquo;
            does not.
          </li>
          <li>
            <strong>Give numbers a tolerance</strong> when rounding is acceptable, and a unit when the unit matters.
          </li>
          <li>
            <strong>For JSON, decide how strict to be.</strong> &ldquo;Reply is pure JSON&rdquo; fails a reply wrapped in a
            code fence; &ldquo;JSON equals&rdquo; and &ldquo;JSON field equals&rdquo; find the JSON inside one.
          </li>
          <li>
            <strong>Keep patterns simple.</strong> Patterns are limited and time-boxed so a careless one cannot stall a
            run; a pattern that times out fails its check.
          </li>
          <li>
            <strong>Read a few failures before trusting a check.</strong> Run the monitor by hand and look at the replies
            that fail. A check that fails good replies measures your check, not the model.
          </li>
        </ul>
        <p>
          The public suite&rsquo;s own items, with their checks, are shown in the{' '}
          <Link href="/methodology#examples">methodology</Link>.
        </p>

        <DocsPager current="/docs/checks" />
      </ReadPage>
    </>
  );
}
