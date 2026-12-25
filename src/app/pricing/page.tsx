import type { Metadata } from 'next';
import Link from 'next/link';
import { planLimits } from '@/config/monitoring';
import { site } from '@/config/site';
import { LinkButton } from '@/components/Button';
import { DataTable } from '@/components/DataTable';
import { ArrowRightIcon } from '@/components/icons';
import { PageHeader } from '@/components/PageHeader';
import { Callout } from '@/components/Callout';
import { Disclosure } from '@/components/read/Disclosure';
import { breadcrumbLd, JsonLd } from '@/components/read/JsonLd';
import { OpenOnHash } from '@/components/read/OpenOnHash';
import { PAGE_DATES } from '@/content/dates';
import { fmt, monitorCostExample, usd } from '@/content/numbers';
import { formatDay } from '@/components/format';
import { PLAN_ROWS } from '@/content/pricing';
import styles from './pricing.module.css';

const DESCRIPTION = `${site.name} is free during its beta: the public results and data API cost nothing, and private monitors run on your own provider API key with up to ${planLimits.monitors} monitors of ${planLimits.promptsPerMonitor} prompts each. Paid plans are not decided.`;

export const metadata: Metadata = {
  title: 'Pricing',
  description: DESCRIPTION,
  alternates: { canonical: '/pricing', types: { 'text/markdown': '/pricing.md' } },
};

export default function PricingPage() {
  const cost = monitorCostExample();
  return (
    <>
      <JsonLd data={breadcrumbLd([], { label: 'Pricing', path: '/pricing' })} />
      <div className="page">
        <PageHeader
          size="read"
          title="Pricing"
          description="Free during the beta. You bring your own model API key and pay your provider for your monitor's calls."
          meta={<span>Last updated {formatDay(PAGE_DATES.pricing.updated)}</span>}
        />

        {/* The one plan on the page ground, its limits in the shared table; the two facts that qualify it as
            callouts beside it on wide screens. No card around the plan, so the table's frame is never a frame
            inside a frame. No ribbons, no "popular" badges. */}
        <div className={styles.layout}>
          <section className={styles.plan} aria-labelledby="plan-title">
            <div className={styles.planHead}>
              <h2 id="plan-title" className="section-title" data-scale="display">
                Beta plan
              </h2>
              <p className={styles.price}>
                <span className={styles.amount}>$0</span>
                <span className={styles.per}>during the beta</span>
              </p>
            </div>
            <p className={styles.planLede}>Everything {site.name} does, with these limits. No card, no trial period.</p>
            <DataTable caption="Beta plan limits" density="dense" className={styles.limits}>
              <tbody>
                {PLAN_ROWS.map(([label, value]) => (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    <td data-num>{value}</td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
            <div className={styles.actions}>
              <LinkButton href="/signup" size="lg" icon={<ArrowRightIcon size={18} />}>
                Start a private monitor
              </LinkButton>
              <LinkButton href="/docs" variant="secondary" size="lg">
                Read the docs
              </LinkButton>
            </div>
          </section>

          <div className={styles.side}>
            <Callout variant="notice" word="Your provider bill" title="You pay for your own API calls" titleAs="h2">
              <p>
                Monitors call the model on your own API key, so your provider bills you for those calls at its normal
                rates. The number of calls is prompts &times; samples per prompt &times; runs.
              </p>
              <p>
                For example, {cost.prompts} prompts &times; {cost.samples} samples, run hourly, is{' '}
                {fmt(cost.callsPerDay)} calls a day. At about {cost.inputTokens} input and {cost.outputTokens} output
                tokens per call on {cost.model.name} at its{' '}
                <a href={cost.model.pricing!.source}>list price</a>, that is about {usd(cost.perDay)} a day. Run daily, it
                is {fmt(cost.dailyScheduleCallsPerDay)} calls a day.
              </p>
            </Callout>
            <Callout variant="notice" word="Free for everyone" title="Public results and their data" titleAs="h2">
              <p>
                The public <Link href="/models">results</Link>, every <Link href="/changes">change page</Link>, the{' '}
                <Link href="/docs/api">JSON API</Link> and the change feed are free to read, with no account.
              </p>
            </Callout>
          </div>
        </div>

        {/* Each question folds like the FAQ's (Disclosure), and a link to one (/pricing#api-key) opens it. */}
        <section className="prose section" aria-labelledby="pricing-questions">
          <h2 id="pricing-questions">Questions about pricing</h2>
          <Disclosure summary={<h3 id="paid-plans">Will there be paid plans?</h3>}>
            <p>Paid plans and prices have not been decided. Today there is one plan, the free beta described above.</p>
          </Disclosure>
          <Disclosure summary={<h3 id="api-key">What happens to my API key?</h3>}>
            <p>
              It is encrypted before it is stored, used only to run your own monitors, and you can delete it at any
              time. See the <Link href="/faq#api-key">FAQ</Link>.
            </p>
          </Disclosure>
          <Disclosure summary={<h3 id="markdown">Is there a machine-readable version of this page?</h3>}>
            <p>
              Yes: <a href="/pricing.md">/pricing.md</a> has the same facts in plain Markdown.
            </p>
          </Disclosure>
        </section>
        <OpenOnHash />
      </div>
    </>
  );
}
