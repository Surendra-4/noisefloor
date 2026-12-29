import Link from 'next/link';
import { detectConfig, monitorDetectConfig, runConfig } from '@/config/monitoring';
import { formatPlural } from '@/components/format';
import { Src } from '@/components/read/Sources';
import { site } from '@/config/site';
import { matureRows, powerProfile } from '@/content/audit';
import { fmt, harnessNumbers, monitorLevels, publicDetection as d, share, suiteNumbers as s } from '@/content/numbers';

export function NoChangeSection() {
  const pub = powerProfile('public');
  const rows = pub ? matureRows(pub) : [];
  const small = rows[0];
  const mid = rows.find((r) => r.size >= 0.05);
  const age = small?.startsAfter;
  const youngAge = pub ? Math.min(...pub.rows.map((r) => r.startsAfter ?? 0)) : 0;
  const youngMid = pub?.rows.find((r) => (r.startsAfter ?? 0) === youngAge && mid && r.size === mid.size);
  /** Tracked models sent extra request fields; their harness versions are in the request settings table. */
  const others = harnessNumbers.byModel.size - harnessNumbers.sharedBy;
  const caught = (r: NonNullable<typeof small>) =>
    r.detectionProbability > 0 && r.delay.median !== null
      ? `was flagged in ${share(r.detectionProbability)} of runs within ${pub!.followUpPeriods} days, after a median of ${formatPlural(r.delay.median, 'day')}`
      : `was not flagged within ${pub!.followUpPeriods} days in any run`;
  return (
    <>
      <h2 id="no-change">What &ldquo;no change detected&rdquo; means</h2>
      <p>
        &ldquo;No change detected&rdquo; means the results stayed inside normal run-to-run variation for as long as they
        have been measured. It does not mean nothing changed. A change smaller than the detector can see, or one that
        started a few days ago, can be present and not yet flagged.
      </p>
      <p>
        How small a change {site.name} can see depends on the model. A model that passes almost everything has little
        room to vary, so a small drop stands out quickly; a model in the middle of the range wobbles more. Each model
        page therefore states its own detection power once its quality stream has left calibration: the standard error
        of one day&rsquo;s score, and how many days a sustained drop of a few given sizes would take to flag. That figure
        is a best case. It assumes binomial noise only, a long baseline at the true level and a change spread evenly over
        the questions, so the page says &ldquo;at best&rdquo;. The simulated delays in the{' '}
        <a href="#audit-delays">audit</a> are longer, and much longer early in a regime.
      </p>
      {small && mid ? (
        <p>
          For scale: on the simulated public suite{age ? `, with ${age} days of history before the change` : ''}, a sustained drop of {fmt(small.size * 100)} points {caught(small)}. A
          drop of {fmt(mid.size * 100)} points {caught(mid)}. A quiet week in the results does not rule out a small drop.
        </p>
      ) : null}
      {youngMid && mid && youngAge !== age ? (
        <p>
          The weak spot is a change that begins soon after a regime starts: in a model&rsquo;s first weeks, or right after
          a flagged change, when the baseline is short and the detector must be cautious. On the same simulated suite, a{' '}
          {fmt(mid.size * 100)}-point drop that began after only {youngAge} days of history {caught(youngMid)}, against
          the figure above for {age} days. A second change that follows soon after a first is the case most likely to be
          missed or flagged late.
        </p>
      ) : null}

      <h2 id="harness-versions">Harness versions</h2>
      <p>
        Results are only compared when the model was asked the same thing the same way. Two short codes record that,
        and they cover different things:
      </p>
      <ul>
        <li>
          <strong>The suite version</strong> identifies the test. It is a hash of every question&rsquo;s id, category,
          prompt, system prompt, output cap and checks, plus the grader&rsquo;s version number, and it is the same for
          every model. It is shown at the top of this page; the current one is <code>{s.version}</code>.
        </li>
        <li>
          <strong>The harness version</strong> identifies how one model is asked. It is a hash of the suite version,
          the default output cap of {fmt(runConfig.maxOutputTokens)} tokens and any extra request fields that model is
          sent (see <a href="#request-settings">request settings</a>). Each model page shows the harness version of that
          model&rsquo;s latest run.
        </li>
      </ul>
      <p>
        Models sent the same fields share a harness version.{' '}
        {others === 0 ? (
          <>
            No tracked model is sent extra fields today, so all of them share <code>{harnessNumbers.shared}</code>.{' '}
          </>
        ) : (
          <>
            {harnessNumbers.sharedBy > 0 ? (
              <>
                Today the {formatPlural(harnessNumbers.sharedBy, 'tracked model')}{' '}
                sent no extra fields {harnessNumbers.sharedBy === 1 ? 'has' : 'share'} <code>{harnessNumbers.shared}</code>
                , and the{' '}
              </>
            ) : (
              <>The </>
            )}
            <a href="#request-settings">request settings</a> table gives the harness version of each model that is sent extra fields.{' '}
          </>
        )}
        Change the test, the cap or a model&rsquo;s fields, and that model&rsquo;s harness version changes and a new
        series starts: the detector calibrates afresh, earlier days stay on the chart, and the day the harness changed
        is marked. Our changes are never reported as the model&rsquo;s.
      </p>

      <h2 id="aliases">Alias re-points</h2>
      <p>
        Many model names are aliases that the provider can point at a newer model. Most providers report, with each answer,
        the model id that actually served it, and the runner stores it. When a clear majority of a day&rsquo;s answers, {fmt(detectConfig.aliasMajority * 100)}% or more, report one id,
        the day counts as pointing at that id. If a later such day points at a different id, the detector records an
        alias re-point, dated from the first day after the last day that still clearly served the old one. Mixed days,
        such as a rollout in progress, are skipped. Backend fingerprints are ignored because they change too often to
        mean a different model.
      </p>
      <p>
        A re-point counts as a behaviour change. It is reported with the ids before and after, and filed under quality,
        whose chart shows what the re-point did. Model pages mark a model as pinned only where the provider states that
        the id is a fixed snapshot.
      </p>

      <h2 id="monitors">The same method on private monitors</h2>
      <p>
        Private monitors use the same detector. One run is one period, the monitor&rsquo;s prompts are the items, and
        the threshold comes from the sensitivity the owner picks, stated as false alarms per 1,000 runs of a monitor
        that never changes:{' '}
        {monitorLevels.map((l, i) => (
          <span key={l.level}>
            {i > 0 ? (i === monitorLevels.length - 1 ? ' and ' : ', ') : ''}
            {l.level} {fmt(l.perThousand, l.perThousand % 1 ? 1 : 0)} (h = {fmt(l.h, 2)})
          </span>
        ))}
        . A monitor calibrates on its first {monitorDetectConfig.minBaseline} completed runs and keeps up to{' '}
        {monitorDetectConfig.maxBaseline} in its baseline. The <Link href="/docs">monitor docs</Link> explain the
        trade-offs.
      </p>
    </>
  );
}

export function LimitsSection() {
  return (
    <>
      <h2 id="limits">Limits</h2>
      <p>What this method cannot tell you, plainly:</p>
      <ul>
        <li>
          <strong>It measures model APIs, not chat apps.</strong> ChatGPT, Claude.ai and Gemini add their own system
          prompts, tools, memory and routing. Changes there do not show up here. Several well-documented incidents were
          exactly that kind of change; see{' '}
          <Link href="/guides/did-chatgpt-get-dumber">the guide on telling a real change from noise</Link>.
        </li>
        <li>
          <strong>Public, fixed tests can be learned.</strong> The questions are published and never change within a
          version, so a future model may have been trained on them. A model can score better on familiar tests without
          getting better at your work. Private monitors on your own prompts do not have this problem.
        </li>
        <li>
          <strong>English only.</strong> Every question and the refusal detector are in English.
        </li>
        <li>
          <strong>One run a day, at one time of day.</strong> A problem that lasts a few hours, or only appears under
          load at other times, can be missed entirely.
        </li>
        <li>
          <strong>Deterministic grading misses subjective quality.</strong> Tone, helpfulness, style and the quality of
          long answers are not measured. An answer can pass every check and still be worse to read.
        </li>
        <li>
          <strong>Small changes take days.</strong> The false-alarm budget is strict, so a change of a couple of points
          can take weeks to flag, and some will not be flagged at all. See the delays in the audit.
        </li>
        <li>
          <strong>Changes early in a regime are the hardest to catch.</strong> In a model&rsquo;s first weeks, and right
          after a flagged change, the baseline is short and the detector is cautious, so a change that begins then is
          flagged later, or not at all.
        </li>
        <li>
          <strong>A flag&rsquo;s p-value and interval are not adjusted for selection.</strong> They describe the window
          the detector chose, from the estimated onset to the flag, as if it had been fixed in advance, so they overstate
          the evidence somewhat. The false-alarm rate is controlled by the threshold, which the audit checks.
        </li>
        <li>
          <strong>The refusal detector reads wording.</strong> It misses refusals in other languages, polite
          redirections and long non-answers, as listed above.
        </li>
        <li>
          <strong>Speed depends on where the runner runs.</strong> Time to first token includes the network path from
          the runner to the provider. A change in our hosting can move it, and your own latency will differ.
        </li>
        <li>
          <strong>{d.streamsInUse} streams, one budget.</strong> The false-alarm budget covers all tracked models. A single
          model&rsquo;s stream is held to a stricter standard than a test run on that model alone would be.
        </li>
      </ul>

      <h2 id="related-work">Related work</h2>
      <p>
        Measuring whether a hosted model changed is an active research topic. <Src id="chen2023">Chen, Zaharia and Zou</Src>{' '}
        compared two releases of GPT-3.5 and GPT-4 in 2023 and argued for continuous monitoring.{' '}
        <Src id="kubler2026">Kübler and colleagues (2026)</Src> test for degradation by comparing two models&rsquo;
        scores on each sample rather than in aggregate, with McNemar&rsquo;s test, the same paired idea behind the
        per-item test here. <Src id="miller2024">Miller (2024)</Src> gives formulas for analysing evaluation data,
        comparing two models and planning an evaluation, treating the questions as drawn from a larger population; this
        site instead conditions on its fixed questions, because it asks whether one model changed on these questions. A separate line of work asks whether an API serves the model it claims to:{' '}
        <Src id="gao2025">Gao, Liang and Guestrin (2025)</Src> test output distributions with Maximum Mean Discrepancy,{' '}
        <Src id="dima2025">Dima and colleagues (2025)</Src> use text features, <Src id="zhu2025">Zhu and colleagues</Src>{' '}
        propose a rank-based test, and <Src id="cai2025">Cai and colleagues (2025)</Src> argue that software-only
        detection of model substitution is unreliable. Other public trackers are described, from their own pages, in{' '}
        <Link href="/guides/did-chatgpt-get-dumber#other-trackers">the guide</Link>.
      </p>
    </>
  );
}
