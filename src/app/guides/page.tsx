import type { Metadata } from 'next';
import Link from 'next/link';
import { site } from '@/config/site';
import { formatDay } from '@/components/format';
import { breadcrumbLd, JsonLd } from '@/components/read/JsonLd';
import { ReadPage } from '@/components/read/ReadPage';
import { PAGE_DATES } from '@/content/dates';

export const metadata: Metadata = {
  title: 'Guides',
  description: `Plain-language guides from ${site.name} on measuring AI model quality over time.`,
  alternates: { canonical: '/guides' },
};

export default function GuidesPage() {
  return (
    <>
      <JsonLd data={breadcrumbLd([], { label: 'Guides', path: '/guides' })} />
      <ReadPage
        title="Guides"
        lede="Plain-language explanations of how to measure whether an AI model changed."
        // The index changes when a guide does: the date of its newest guide, as the sitemap gives it.
        meta={<span>Last updated {formatDay(PAGE_DATES.guideChatgpt.updated)}</span>}
      >
        {/* Each guide is a heading of its own, so the page heading is not repeated as a list title. */}
        <h2 id="did-chatgpt-get-dumber">
          <Link href="/guides/did-chatgpt-get-dumber" className="link-heading">
            Did ChatGPT get dumber?
          </Link>
        </h2>
        <p>
          How to tell a real model change from noise: why the argument keeps coming back, what model makers have
          confirmed, and how to check for yourself with fixed prompts and repeated runs.
        </p>
        <p>
          For the full statistical method behind the results, read the <Link href="/methodology">methodology</Link>. For
          short answers, see the <Link href="/faq">FAQ</Link>.
        </p>
      </ReadPage>
    </>
  );
}
