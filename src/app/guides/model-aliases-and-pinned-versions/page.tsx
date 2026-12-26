import type { Metadata } from 'next';
import Link from 'next/link';
import { Fragment } from 'react';
import { formatDay, formatPlural } from '@/components/format';
import { testedModels } from '@/components/models/reading';
import { articleLd, breadcrumbLd, JsonLd } from '@/components/read/JsonLd';
import { ProseTable, ReadPage, type TocEntry } from '@/components/read/ReadPage';
import { References, Src } from '@/components/read/Sources';
import { site } from '@/config/site';
import { PAGE_DATES } from '@/content/dates';
import { loadSiteSummary } from '@/app/_lib/data';
import { pageMetadata } from '@/app/_lib/seo';
import { GUIDE } from './meta';
import { pinnedClause, sameModelGroups } from './model-ids';

const dates = PAGE_DATES.guideAliases;
const crumbs = [{ href: '/guides', label: 'Guides' }];
const IDS_HEADING = `Which model ids does ${site.name} track, and what do they report serving?`;

export const metadata: Metadata = pageMetadata({
  title: GUIDE.title,
  absolute: true,
  description: GUIDE.description,
  path: GUIDE.path,
  type: 'article',
});

const TOC: TocEntry[] = [
  { id: 'what-is-a-model-alias', label: 'What is a model alias?' },
  { id: 'what-providers-say', label: 'What OpenAI, Anthropic and Google say' },
  { id: 'does-pinning-stop-change', label: 'Does pinning stop change?' },
  { id: 'tracked-model-ids', label: 'The model ids tracked here' },
  { id: 'same-model-other-hosts', label: 'The same model on other hosts' },
  { id: 'notice-alias-moves', label: 'How to notice an alias move' },
  { id: 'sources', label: 'Sources' },
];

export default async function AliasesGuidePage() {
  // The cached site summary the home page and the FAQ read ('use cache' in app/_lib/data.ts).
  const summary = await loadSiteSummary();
  const rows = testedModels(summary.models);
  const pinned = rows.filter((m) => m.pinned).length;
  const reported = rows.filter((m) => m.servedModel !== null);
  const differing = reported.filter((m) => m.servedModel !== m.apiModel);
  const groups = sameModelGroups(rows);

  return (
    <>
      <JsonLd
        data={articleLd({ headline: GUIDE.title, description: GUIDE.description, path: GUIDE.path, published: dates.published, modified: dates.updated })}
      />
      <JsonLd data={breadcrumbLd(crumbs, { label: GUIDE.h1, path: GUIDE.path })} />
      <ReadPage
        title={GUIDE.h1}
        lede={GUIDE.lede}
        breadcrumbs={crumbs}
        meta={<span>Last updated {formatDay(dates.updated)}</span>}
        toc={TOC}
      >
        <h2 id="what-is-a-model-alias">What is a model alias?</h2>
        <p>
          A model alias is an API model name that its provider can point at a newer model, such as a name ending in
          &ldquo;latest&rdquo;. A pinned snapshot is a name that always means one fixed model. Code that calls an alias
          can start receiving a different model with no change on your side.
        </p>
        <p>
          A dated name is not always fixed either. When Google released a new Gemini 2.5 Pro preview in May 2025, the
          dated id of the previous preview was pointed at the new model, as the guide on{' '}
          <Link href="/guides/did-chatgpt-get-dumber#gemini-2-5-pro-2025">telling a real model change from noise</Link>{' '}
          describes. The <Link href="/glossary#model-alias">glossary</Link> defines both terms.
        </p>

        <h2 id="what-providers-say">What do OpenAI, Anthropic and Google say about model names?</h2>
        <p>
          Each publishes a rule. OpenAI offers dated snapshots that{' '}
          <Src id="openaiSnapshots">&ldquo;let you lock in a specific version of the model&rdquo;</Src>. Anthropic says it{' '}
          <Src id="anthropicModelIds">&ldquo;does not update the weights or configuration of an existing model ID&rdquo;</Src>
          . Google says a &ldquo;latest&rdquo; alias is swapped with every new release, after{' '}
          <Src id="googleModels">two weeks&rsquo; notice by email</Src>.
        </p>
        <ProseTable caption="What each model maker says about its model names, in its own words">
          <thead>
            <tr>
              <th scope="col">Provider</th>
              <th scope="col">The rule</th>
              <th scope="col">Notice given</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">OpenAI</th>
              <td>
                <Src id="openaiSnapshots">
                  &ldquo;Snapshots let you lock in a specific version of the model so that performance and behavior remain
                  consistent.&rdquo;
                </Src>
              </td>
              <td>
                At least six months before a generally available model is retired.{' '}
                <Src id="openaiDeprecations">
                  &ldquo;Impacted customers will always be notified by email and in our documentation.&rdquo;
                </Src>
              </td>
            </tr>
            <tr>
              <th scope="row">Anthropic</th>
              <td>
                <Src id="anthropicModelIds">
                  &ldquo;Anthropic does not update the weights or configuration of an existing model ID.&rdquo;
                </Src>
              </td>
              <td>
                <Src id="anthropicDeprecations">At least 60 days</Src> before a publicly released model is retired.
              </td>
            </tr>
            <tr>
              <th scope="row">Google (Gemini API)</th>
              <td>
                <Src id="googleModels">&ldquo;Stable models usually don&rsquo;t change.&rdquo;</Src>
              </td>
              <td>
                <Src id="googleModels">
                  &ldquo;A 2-week notice will be provided through email before the version behind latest is changed.&rdquo;
                </Src>
              </td>
            </tr>
          </tbody>
        </ProseTable>

        <h2 id="does-pinning-stop-change">Does pinning a snapshot stop a model from changing?</h2>
        <p>
          No. Pinning fixes the weights, not the servers around them. Anthropic&rsquo;s documentation says:{' '}
          <Src id="anthropicModelIds">
            &ldquo;Model weights are fixed for a given ID, but the serving infrastructure around the model can change over
            time.&rdquo;
          </Src>{' '}
          Between August and early September 2025,{' '}
          <Src id="anthropicSep2025">three infrastructure bugs degraded Claude&rsquo;s answers</Src>, and no new model was
          involved.
        </p>
        <p>
          The same page adds:{' '}
          <Src id="anthropicModelIds">
            &ldquo;If you notice unexpected behavioral differences on a previously stable model ID, an infrastructure update
            is the most likely cause.&rdquo;
          </Src>{' '}
          The dates and effects of the 2025 bugs are in the{' '}
          <Link href="/guides/did-chatgpt-get-dumber#claude-2025">account of the Claude incident</Link>.
        </p>

        <h2 id="tracked-model-ids">{IDS_HEADING}</h2>
        <p>
          {site.name} tracks {formatPlural(rows.length, 'API model id')}, and {pinnedClause(rows.length, pinned)}. The table
          lists, for every id, the model the provider reported serving on the latest run,{' '}
          {formatDay(summary.lastRunDay)}.
        </p>
        <ProseTable caption={`API model ids tracked by ${site.name}, and the model each provider reported serving`}>
          <thead>
            <tr>
              <th scope="col">Model</th>
              <th scope="col">API id</th>
              <th scope="col">Alias or pinned</th>
              <th scope="col">Served model reported</th>
              <th scope="col">Tracked since</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id}>
                <th scope="row">
                  <Link href={`/models/${m.id}`}>{m.name}</Link>
                </th>
                {/* Ids stay on one line, so on a phone the table scrolls in its frame instead of splitting them. */}
                <td data-nowrap>
                  <code>{m.apiModel}</code>
                </td>
                <td>{m.pinned ? 'Pinned snapshot' : 'Alias'}</td>
                <td>
                  {m.servedModel === null ? (
                    '–'
                  ) : m.servedModel === m.apiModel ? (
                    'Same as the API id'
                  ) : (
                    <code>{m.servedModel}</code>
                  )}
                  {m.servedModel !== null && m.lastDay && m.lastDay !== summary.lastRunDay ? ` (on ${formatDay(m.lastDay)})` : null}
                </td>
                <td data-nowrap>{formatDay(m.firstDay)}</td>
              </tr>
            ))}
          </tbody>
        </ProseTable>
        <p>
          {reported.length === 0
            ? 'No provider has reported a served model yet. '
            : differing.length === 0
              ? `On the latest run every provider that reported a model id gave the same id it was asked for. `
              : `On the latest run ${formatPlural(differing.length, 'provider')} reported a different id from the one asked for. `}
          {rows.length > reported.length ? 'A dash means no model id was reported on a completed run. ' : ''}
          If a reported id changes, {site.name} records an <Link href="/methodology#aliases">alias re-point</Link> and lists
          it in the <Link href="/changes">change log</Link>.
        </p>

        <h2 id="same-model-other-hosts">Is the same open model the same on every host?</h2>
        <p>
          Not always. Hosts choose how to serve open weights, and may quantise or otherwise alter them.{' '}
          <Src id="gao2025">A 2024 study</Src> tested 31 hosted endpoints for four Llama models and found that 11 served a
          different output distribution from Meta&rsquo;s reference weights. A result for one host describes that
          host&rsquo;s serving, not the model everywhere.
        </p>
        {groups.length > 0 ? (
          <p>
            Among the models {site.name} tracks, these are the same open model on different hosts:{' '}
            {groups.map((g, i) => (
              <Fragment key={g[0].id}>
                {i > 0 ? (i === groups.length - 1 ? '; and ' : '; ') : null}
                {g.map((m, j) => (
                  <Fragment key={m.id}>
                    {j > 0 ? (j === g.length - 1 ? ' and ' : ', ') : null}
                    <Link href={`/models/${m.id}`}>{m.name}</Link>
                  </Fragment>
                ))}
              </Fragment>
            ))}
            . Each model page shows that host&rsquo;s own results.
          </p>
        ) : null}

        <h2 id="notice-alias-moves">How do I notice when an alias moves?</h2>
        <p>
          Record the model id that comes back with each API reply and compare it with the one before. OpenAI-style APIs
          and Anthropic return it in a field named <code>model</code>; Google&rsquo;s Gemini API returns{' '}
          <code>modelVersion</code>. {site.name} stores it on every run and lists a change as an alias re-point.
        </p>
        <p>
          The <Link href="/methodology#aliases">methodology</Link> explains how a re-point is dated. When the id stays the
          same and the answers change, the guide to{' '}
          <Link href="/guides/detect-silent-model-updates">detecting a silent model update</Link> covers what to do.
        </p>

        <h2 id="sources">Sources</h2>
        <References
          ids={['openaiSnapshots', 'anthropicModelIds', 'googleModels', 'openaiDeprecations', 'anthropicDeprecations', 'anthropicSep2025', 'gao2025']}
        />
      </ReadPage>
    </>
  );
}
