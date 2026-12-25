import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { site } from '@/config/site';
import { formatDay } from '@/components/format';
import { articleLd, breadcrumbLd, JsonLd } from '@/components/read/JsonLd';
import { ProseTable, ReadPage, type TocEntry } from '@/components/read/ReadPage';
import { Rich } from '@/components/read/Rich';
import { References, Src } from '@/components/read/Sources';
import { coverageSentence, publicCoverage } from '@/content/coverage';
import { PAGE_DATES } from '@/content/dates';
import { fmt, suiteNumbers, times } from '@/content/numbers';
import { loadSiteSummary } from '@/app/_lib/data';

const PATH = '/guides/did-chatgpt-get-dumber';
const TITLE = 'Did ChatGPT get dumber? How to tell a real model change from noise';
const DESCRIPTION =
  'Why the “did the model get worse?” argument keeps coming back, what model makers have actually confirmed, and how to check for yourself with fixed prompts, repeated runs and a little arithmetic.';
const dates = PAGE_DATES.guideChatgpt;
const crumbs = [{ href: '/guides', label: 'Guides' }];

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { type: 'article', title: TITLE, description: DESCRIPTION, url: PATH },
};

const TOC: TocEntry[] = [
  { id: 'short-answer', label: 'The short answer' },
  { id: 'why-it-keeps-coming-up', label: 'Why the argument keeps coming back' },
  {
    id: 'what-is-known',
    label: 'What is actually known',
    children: [
      { id: 'the-2023-study', label: 'The 2023 study' },
      { id: 'confirmed-incidents', label: 'Incidents model makers confirmed' },
      { id: 'aliases-and-snapshots', label: 'Aliases, snapshots, retirements' },
    ],
  },
  { id: 'check-for-yourself', label: 'How to check for yourself', children: [{ id: 'worked-example', label: 'A worked example' }] },
  { id: 'what-a-monitor-sees', label: 'What an API monitor can and cannot see' },
  { id: 'other-trackers', label: 'Other public trackers' },
  { id: 'sources', label: 'Sources' },
];

/** The worked example: pass rate 80%, comparing a "before" and an "after" sample of equal size. */
const P = 0.8;
const Z95 = 1.959964;
const Z80 = 0.841621;
const EXAMPLES = [
  { label: '50 prompts, 1 answer each', n: 50 },
  { label: '50 prompts, 5 answers each', n: 250 },
  { label: '50 prompts, 5 answers each, 4 runs', n: 1000 },
].map((e) => {
  const se = Math.sqrt((2 * P * (1 - P)) / e.n);
  return { ...e, se, margin: Z95 * se, detectable: (Z95 + Z80) * se };
});
const pts = (x: number) => `${fmt(x * 100, 1)} points`;

/** Whether real results exist yet, and since when: read from the cached site summary the home page uses. */
async function Coverage() {
  const summary = await loadSiteSummary();
  return <Rich text={coverageSentence(publicCoverage(summary))} />;
}

export default function GuidePage() {
  const [one, five] = EXAMPLES;
  return (
    <>
      <JsonLd
        data={articleLd({ type: 'Article', headline: TITLE, description: DESCRIPTION, path: PATH, published: dates.published, modified: dates.updated })}
      />
      <JsonLd data={breadcrumbLd(crumbs, { label: 'Did ChatGPT get dumber?', path: PATH })} />
      <ReadPage
        title="Did ChatGPT get dumber?"
        lede="How to tell a real model change from noise: what is known, what model makers have confirmed, and how to check for yourself."
        breadcrumbs={crumbs}
        meta={<span>Last updated {formatDay(dates.updated)}</span>}
        toc={TOC}
      >
        <h2 id="short-answer">The short answer</h2>
        <p>
          Sometimes a model really does get worse, but a few bad answers cannot show it. The same prompt gets a different
          answer on every run, so a bad week can be ordinary variation. Real changes do happen, and model makers have
          confirmed several. The best-documented ones came from bugs in the serving infrastructure or from changes to the product
          around the model, such as a system prompt or a default setting, not from a new model. To know, you need a fixed
          set of prompts, repeated runs, and a comparison against how much the results normally vary.
        </p>

        <h2 id="why-it-keeps-coming-up">Why the argument keeps coming back</h2>
        <p>
          The argument returns because model answers vary by design, people remember failures, and now and then something
          really did change. Each of the three is enough to start a thread, and from the outside they look the same.
        </p>
        <h3>The same prompt gives different answers</h3>
        <p>
          Model makers say plainly that their APIs are not deterministic. Anthropic&rsquo;s documentation states that{' '}
          <Src id="anthropicGlossary">
            &ldquo;even with temperature set to 0, the results will not be fully deterministic, and identical inputs might
            produce different outputs across API calls.&rdquo;
          </Src>{' '}
          OpenAI&rsquo;s reference for its <code>seed</code> parameter says{' '}
          <Src id="openaiSeed">&ldquo;Determinism is not guaranteed&rdquo;</Src>, and Google calls temperature 0{' '}
          <Src id="vertexParams">&ldquo;mostly deterministic&rdquo;</Src>. In one independent test, 1,000 runs of the same
          prompt at temperature 0 on an open model produced{' '}
          <Src id="thinkingMachines">80 different completions</Src>. Someone who hits three bad answers in a row may be
          seeing nothing more than that spread.
        </p>
        <h3>Failures are memorable</h3>
        <p>
          One striking failure on a task the model handled last week is easy to remember; fifty ordinary answers are not.
          People also give a model harder work as they come to trust it. None of this leaves a number behind, and that is
          the problem: without a fixed test run the same way each time, a feeling of decline cannot be checked either way.
        </p>
        <h3>Sometimes something did change</h3>
        <p>
          Model makers have confirmed real degradations, described below. They were real, users reported them, and in some cases
          the maker&rsquo;s own tests missed them at first. So &ldquo;it&rsquo;s just noise&rdquo; is not a
          safe answer either.
        </p>

        <h2 id="what-is-known">What is actually known</h2>
        <p>
          There is one widely cited study, one well-known critique of it, and a short list of incidents that model makers have
          described in their own words. Most of the incidents were not new models.
        </p>

        <h3 id="the-2023-study">The 2023 study and its correction</h3>
        <p>
          In July 2023, Lingjiao Chen, Matei Zaharia and James Zou compared the March and June 2023 versions of GPT-3.5 and
          GPT-4 on tasks including math problems, sensitive questions, code generation and medical exam questions. The
          first version of the paper reported that GPT-4{' '}
          <Src id="chen2023v1">
            &ldquo;was very good at identifying prime numbers (accuracy 97.6%) but GPT-4 (June 2023) was very poor on these
            same questions (accuracy 2.4%)&rdquo;
          </Src>
          . That figure travelled widely.
        </p>
        <p>
          A day later, Arvind Narayanan and Sayash Kapoor pointed out a problem with that test:{' '}
          <Src id="narayanan2023">&ldquo;They picked 500 numbers, but all of them were prime!&rdquo;</Src> A model that
          started answering &ldquo;not prime&rdquo; more often would look as if it had collapsed, when only its guessing
          habit had moved. When they added composite numbers, they found that{' '}
          <Src id="narayanan2023">&ldquo;all four models are equally awful&rdquo;</Src>. Their broader point was that the
          paper measured behaviour, not capability:{' '}
          <Src id="narayanan2023">
            &ldquo;A model that has a capability may or may not display that capability in response to a particular
            prompt.&rdquo;
          </Src>
        </p>
        <p>
          The current version of the paper tests primes and composites together and reports a smaller fall: GPT-4{' '}
          <Src id="chen2023">
            &ldquo;was reasonable at identifying prime vs. composite numbers (84% accuracy) but GPT-4 (June 2023) was poor
            on these same questions (51% accuracy)&rdquo;
          </Src>
          . The paper was published in the{' '}
          <Src id="chen2024hdsr">Harvard Data Science Review in March 2024</Src>. Its conclusion still stands: the
          behaviour of the &ldquo;same&rdquo; service can change in a short time,{' '}
          <Src id="chen2023">&ldquo;highlighting the need for continuous monitoring of LLMs&rdquo;</Src>. The lesson for
          anyone testing a model is about the test: a narrow test can turn a change of habit into what looks like a
          collapse.
        </p>

        <h3 id="confirmed-incidents">Incidents model makers confirmed</h3>
        <p>
          The two most detailed public accounts of a model &ldquo;getting worse&rdquo; both trace the problem to the
          machinery around the model rather than to a new model.
        </p>
        <ul>
          <li>
            <strong>Claude, August to September 2025.</strong> Anthropic&rsquo;s{' '}
            <Src id="anthropicSep2025">postmortem</Src> describes three overlapping infrastructure bugs. From 5 August,
            some Claude Sonnet 4 requests were sent to servers configured for a longer context window; a load-balancing
            change on 29 August made it worse, and at the worst hour on 31 August 16% of Sonnet 4 requests were affected.
            From 25 August a server misconfiguration produced stray tokens, such as Thai or Chinese characters in English
            answers. A change to token selection the same day triggered a latent compiler bug. Fixes rolled out through
            September. Anthropic wrote:{' '}
            <Src id="anthropicSep2025">
              &ldquo;We never reduce model quality due to demand, time of day, or server load.&rdquo;
            </Src>{' '}
            It also said its own evaluations missed the problem, partly because{' '}
            <Src id="anthropicSep2025">&ldquo;we relied too heavily on noisy evaluations.&rdquo;</Src>
          </li>
          <li>
            <strong>Claude Code, March to April 2026.</strong> Anthropic traced user reports to{' '}
            <Src id="anthropicApr2026">three changes</Src> in Claude Code, the Claude Agent SDK and Claude Cowork: the
            default reasoning effort was lowered from high to medium on 4 March and restored on 7 April; a caching change
            shipped on 26 March cleared the model&rsquo;s earlier reasoning on every turn until it was fixed on 10 April;
            and a system-prompt instruction to cut verbosity, added on 16 April, was reverted on 20 April after one
            evaluation showed a 3% drop. The post states:{' '}
            <Src id="anthropicApr2026">&ldquo;The API was not impacted.&rdquo;</Src>
          </li>
          <li>
            <strong>GPT-4o in ChatGPT, April 2025.</strong> OpenAI rolled back an update to GPT-4o in ChatGPT that it said
            made the model{' '}
            <Src id="openaiSycophancy">&ldquo;overly flattering or agreeable&rdquo;</Src>. In a{' '}
            <Src id="openaiSycophancy2">follow-up</Src> it said its offline evaluations{' '}
            &ldquo;weren&rsquo;t broad or deep enough to catch sycophantic behavior&rdquo;. This was a deliberate model
            update in the ChatGPT app.
          </li>
          <li>
            <strong>GPT-4 Turbo &ldquo;laziness&rdquo;, January 2024.</strong> OpenAI released a new GPT-4 Turbo preview
            model{' '}
            <Src id="openaiJan2024">
              &ldquo;intended to reduce cases of &lsquo;laziness&rsquo; where the model doesn&rsquo;t complete a
              task&rdquo;
            </Src>
            , and introduced an alias that always points to the latest preview model.
          </li>
          <li>
            <strong>Gemini 2.5 Pro, May 2025.</strong> When Google released a new preview, it announced:{' '}
            <Src id="googleMay2025">
              &ldquo;The previous iteration (03-25) now points to the most recent version (05-06)&rdquo;
            </Src>
            . Developers calling the dated id received a different model.
          </li>
        </ul>

        <h3 id="aliases-and-snapshots">Aliases, snapshots and retirements</h3>
        <p>
          A model name in an API is either a fixed snapshot or an alias that the provider moves. Even a fixed snapshot only
          fixes the model itself, not the servers around it. Here is what OpenAI, Anthropic and Google say:
        </p>
        <ul>
          <li>
            <strong>OpenAI</strong> lists dated snapshots for its models and says{' '}
            <Src id="openaiSnapshots">
              &ldquo;Snapshots let you lock in a specific version of the model so that performance and behavior remain
              consistent.&rdquo;
            </Src>{' '}
            Its deprecation policy gives generally available models at least six months&rsquo; notice, and{' '}
            <Src id="openaiDeprecations">
              &ldquo;Impacted customers will always be notified by email and in our documentation.&rdquo;
            </Src>
          </li>
          <li>
            <strong>Anthropic</strong> says{' '}
            <Src id="anthropicModelIds">
              &ldquo;Anthropic does not update the weights or configuration of an existing model ID.&rdquo;
            </Src>{' '}
            The same page adds:{' '}
            <Src id="anthropicModelIds">
              &ldquo;Model weights are fixed for a given ID, but the serving infrastructure around the model can change
              over time.&rdquo;
            </Src>{' '}
            and{' '}
            <Src id="anthropicModelIds">
              &ldquo;If you notice unexpected behavioral differences on a previously stable model ID, an infrastructure
              update is the most likely cause.&rdquo;
            </Src>{' '}
            Older short aliases point to the latest dated snapshot. Retirements come with{' '}
            <Src id="anthropicDeprecations">at least 60 days&rsquo; notice</Src> for publicly released models.
          </li>
          <li>
            <strong>Google</strong> says of the Gemini API that{' '}
            <Src id="googleModels">&ldquo;Stable models usually don&rsquo;t change.&rdquo;</Src> Aliases ending in
            &ldquo;latest&rdquo; are moved to each new release with two weeks&rsquo; email notice, and preview models can
            be retired on two weeks&rsquo; notice. On Vertex AI,{' '}
            <Src id="vertexVersions">models in its 12-month group stay available for at least 12 months</Src> after
            release.
          </li>
        </ul>
        <p>
          So pinning a snapshot protects you from an alias being moved, but not from infrastructure bugs like the ones
          above, and not from changes in an app built on top of the model.
        </p>

        <h2 id="check-for-yourself">How to check for yourself</h2>
        <p>
          Run the same prompts the same way, several times each, before and after, and compare the pass rates with their
          margins of error. In practice:
        </p>
        <ol>
          <li>
            <strong>Pin the model.</strong> Use a dated or pinned model id, and record the model id the API reports back in
            each reply, so you notice if an alias moves.
          </li>
          <li>
            <strong>Fix a prompt set.</strong> Take 20 to 100 prompts that look like your real work. Do not edit them
            between runs; an edited prompt is a new test.
          </li>
          <li>
            <strong>Decide what passing means before you look.</strong> Use checks that need no judgement: the exact
            answer, a JSON field, a length limit. If you grade by feel after reading, your expectations grade the model.
          </li>
          <li>
            <strong>Repeat each prompt.</strong> Send each one three to five times per run, with the same settings.
          </li>
          <li>
            <strong>Compare distributions, not answers.</strong> Compare pass rates, prompt by prompt, with an interval.
            One prompt that failed today and passed last week tells you almost nothing.
          </li>
          <li>
            <strong>Work out how big a change you can see.</strong> Before you conclude anything, check the margin of error
            for your sample size, as in the example below.
          </li>
          <li>
            <strong>Write down your own changes.</strong> A new system prompt, library version or output limit on your
            side changes the results too.
          </li>
        </ol>

        <h3 id="worked-example">A worked example</h3>
        <p>
          Say your prompts pass about {fmt(P * 100)}% of the time, and you compare a &ldquo;before&rdquo; sample with an
          &ldquo;after&rdquo; sample of the same size. With 50 answers on each side, the standard error of the difference
          between the two pass rates is
        </p>
        <p>
          &radic;(0.8 &times; 0.2 &divide; 50 + 0.8 &times; 0.2 &divide; 50) = &radic;0.0064 = {fmt(one.se, 3)}
        </p>
        <p>
          so the 95% margin of error is 1.96 &times; {fmt(one.se, 3)} = &plusmn;{pts(one.margin)}. A drop from 80% to 70%
          sits inside that margin: one run of 50 prompts cannot tell it from noise. To catch a real drop four times out of
          five you need it to be about (1.96 + 0.84) &times; {fmt(one.se, 3)} = {pts(one.detectable)}.
        </p>
        <ProseTable caption="What a before-and-after comparison can see, at an 80% pass rate">
          <thead>
            <tr>
              <th scope="col">Sample on each side</th>
              <th scope="col" data-num>
                Answers
              </th>
              <th scope="col" data-num>
                95% margin
              </th>
              <th scope="col" data-num>
                Drop caught 4 times in 5
              </th>
            </tr>
          </thead>
          <tbody>
            {EXAMPLES.map((e) => (
              <tr key={e.n}>
                <th scope="row">{e.label}</th>
                <td data-num>{fmt(e.n)}</td>
                <td data-num>&plusmn;{pts(e.margin)}</td>
                <td data-num>{pts(e.detectable)}</td>
              </tr>
            ))}
          </tbody>
        </ProseTable>
        <p>
          The pattern is the square-root law: to halve the change you can see, you need four times the answers. Five
          answers per prompt brings the detectable drop down to {pts(five.detectable)}; spreading the same work over
          several runs brings it lower still, and also shows you whether a change lasts. Because the same prompts are used
          on both sides, these figures are on the safe side: a comparison made prompt by prompt can only do better (
          <Src id="hoeffding1956">Hoeffding, 1956</Src>).
        </p>

        <h2 id="what-a-monitor-sees">What an API monitor can and cannot see</h2>
        <p>
          {suiteNumbers.reps > 1 ? (
            <>
              {site.name} does the routine above every day for the model APIs it tracks: {suiteNumbers.items} fixed questions,
              each asked {times(suiteNumbers.reps)}, compared against each model&rsquo;s normal variation.
            </>
          ) : (
            <>
              {site.name} does a version of the routine above every day for the model APIs it tracks:{' '}
              {suiteNumbers.items} fixed questions, each asked once a day, with each day compared against the model&rsquo;s
              normal variation over the days before it.
            </>
          )}{' '}
          It can tell you whether a model API&rsquo;s results on those questions moved, roughly when, and by how much, with
          the numbers behind it. The{' '}
          <Link href="/methodology">methodology</Link> sets out the statistics, and the{' '}
          <Link href="/changes">change log</Link> lists every flag.
        </p>
        <p>It cannot see:</p>
        <ul>
          <li>
            <strong>The ChatGPT app, or any chat app.</strong> Apps add system prompts, memory, tools, routing and default
            settings on top of the model. Several of the incidents above happened at exactly that layer, where an API test
            does not reach.
          </li>
          <li>
            <strong>Your prompts.</strong> Public questions measure general behaviour. If your product depends on particular
            prompts, a <Link href="/docs">private monitor</Link> runs those on your own API key with the same detector.
          </li>
          <li>
            <strong>Subjective quality.</strong> Tone, style and helpfulness are not graded.
          </li>
          <li>
            <strong>Other times of day.</strong> The public suite runs once a day.
          </li>
        </ul>
        <p>
          <Suspense fallback={null}>
            <Coverage />
          </Suspense>
        </p>

        <h2 id="other-trackers">Other public trackers</h2>
        <p>
          Several other projects track model quality over time. Each measures something different, so their results are
          not directly comparable. The descriptions below come from each project&rsquo;s own pages as of{' '}
          {formatDay(dates.updated)}.
        </p>
        <ul>
          <li>
            <strong>AI Stupid Level</strong> benchmarks GPT, Claude, Gemini, DeepSeek, Kimi and GLM models through their
            public APIs: coding every four hours, reasoning and tool use daily, and an hourly canary probe. Its{' '}
            <Src id="aiStupidLevel">methodology page</Src> describes per-suite drift detection with the Page-Hinkley test
            and a Welch&rsquo;s t-test on the canary.
          </li>
          <li>
            <strong>MarginLab&rsquo;s Claude Code tracker</strong> runs Claude Code every day on a curated subset of
            SWE-Bench-Pro. Its <Src id="marginLab">tracker page</Src> notes that each daily evaluation uses 50 test
            instances, compares results with a fixed baseline, uses a CUSUM for sustained drops, and corrects for multiple
            comparisons with the Benjamini&ndash;Hochberg procedure. It measures an agent tool, not a bare API.
          </li>
          <li>
            <strong>DailyBench</strong> runs a slice of the HELM Lite benchmark against model APIs four times a day, at a
            random time within each six-hour window, per its <Src id="dailyBench">repository</Src>, which notes that the
            slice is relatively small and easy.
          </li>
          <li>
            <strong>livenerf</strong> asks whether one model gets worse after it ships. Per its{' '}
            <Src id="livenerf">repository</Src>, it runs a frozen panel of questions once a day through headless Claude
            Code, uses the first 10 days as a baseline, compares later 10-day windows with it under a pre-registered
            decision rule, and runs a control arm.
          </li>
          <li>
            <strong>IsItNerfed?</strong> combines a crowdsourced &ldquo;Vibe Check&rdquo; of user reports with a
            &ldquo;Metrics Check&rdquo; that runs the same tasks against models repeatedly, according to its{' '}
            <Src id="isItNerfed">home page</Src>.
          </li>
        </ul>

        <h2 id="sources">Sources</h2>
        <References
          ids={[
            'chen2023v1',
            'chen2023',
            'chen2024hdsr',
            'narayanan2023',
            'anthropicSep2025',
            'anthropicApr2026',
            'openaiSycophancy',
            'openaiSycophancy2',
            'openaiJan2024',
            'googleMay2025',
            'openaiSnapshots',
            'openaiDeprecations',
            'anthropicModelIds',
            'anthropicDeprecations',
            'googleModels',
            'vertexVersions',
            'anthropicGlossary',
            'openaiSeed',
            'vertexParams',
            'thinkingMachines',
            'hoeffding1956',
            'aiStupidLevel',
            'marginLab',
            'dailyBench',
            'livenerf',
            'isItNerfed',
          ]}
        />
      </ReadPage>
    </>
  );
}
