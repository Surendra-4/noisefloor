import { Disclosure } from '@/components/read/Disclosure';
import { ProseTable } from '@/components/read/ReadPage';
import { formatDay, formatPlural } from '@/components/format';
import { AUDIT, oneDayRows, powerProfile, PROFILE_NAMES, type OneDayRow, type PowerProfile, type PowerRow, type Ratio } from '@/content/audit';
import { fmt, share } from '@/content/numbers';
import styles from './Audit.module.css';

const name = (p: string) => PROFILE_NAMES[p] ?? p;
const pct1 = (x: number) => `${fmt(x * 100, 1)}%`;
const ratioText = (r: Ratio) => `${fmt(r.ratio, 2)} (${fmt(r.ratio95[0], 2)}–${fmt(r.ratio95[1], 2)})`;

/** A ratio with its 95% interval set on a second, smaller line, so table cells break where they should. */
function RatioCell({ value, low, high, digits = 2 }: { value: number; low: number; high: number; digits?: number }) {
  return (
    <td data-num>
      {fmt(value, digits)}
      <span className={styles.ci}>
        {fmt(low, digits)}–{fmt(high, digits)}
      </span>
    </td>
  );
}

/** Size of a simulated change in the profile's own unit. */
function sizeText(p: PowerProfile, size: number) {
  if (p.unit.includes('pass rate')) return formatPlural(size * 100, 'point');
  return `${fmt(size)} × noise scale`;
}

function PowerTable({ profile, caption }: { profile: PowerProfile; caption: string }) {
  const period = profile.profile.startsWith('monitor') ? 'runs' : 'days';
  const groups: Array<[number | undefined, PowerRow[]]> = [];
  for (const r of profile.rows) {
    const last = groups.at(-1);
    if (last && last[0] === r.startsAfter) last[1].push(r);
    else groups.push([r.startsAfter, [r]]);
  }
  return (
    <ProseTable caption={caption} dense>
      <thead>
        <tr>
          <th scope="col">Sustained drop</th>
          <th scope="col" data-num>
            Flagged within {profile.followUpPeriods} {period}
          </th>
          <th scope="col" data-num>
            Median delay, {period}
          </th>
          <th scope="col" data-num>
            10th–90th percentile
          </th>
          <th scope="col" data-num>
            Theory
          </th>
        </tr>
      </thead>
      {groups.map(([age, rows]) => (
        <tbody key={age ?? 'all'}>
          {groups.length > 1 || age !== undefined ? (
            <tr>
              <th scope="colgroup" colSpan={5} className={styles.group}>
                Change starts after {age} {period} of history
              </th>
            </tr>
          ) : null}
          {rows.map((r) => (
            <tr key={`${age}-${r.size}`}>
              <th scope="row">{sizeText(profile, r.size)}</th>
              <td data-num>{share(r.detectionProbability)}</td>
              <td data-num>{r.delay.median ?? '–'}</td>
              <td data-num>{r.delay.p10 !== null && r.delay.p90 !== null ? `${r.delay.p10}–${r.delay.p90}` : '–'}</td>
              <td data-num>{r.delay.theory !== null ? fmt(r.delay.theory, 1) : '–'}</td>
            </tr>
          ))}
        </tbody>
      ))}
    </ProseTable>
  );
}

/** One plain sentence on where the realised false-alarm rate sits against the budget. */
function summarise(rows: Array<{ name: string; ratio: Ratio }>, kind: string): string {
  const under = rows.filter((r) => r.ratio.ratio95[1] < 1);
  const unclear = rows.filter((r) => r.ratio.ratio95[1] >= 1 && r.ratio.ratio95[0] <= 1);
  const over = rows.filter((r) => r.ratio.ratio95[0] > 1);
  const list = (xs: typeof rows) => xs.map((r) => `“${r.name}” (${ratioText(r.ratio)})`).join(', ');
  const parts = [`For ${kind} flags, ${under.length} of ${rows.length} simulated streams stayed clearly inside the budget.`];
  if (unclear.length) parts.push(`On ${list(unclear)} the interval reaches 1, so the data cannot rule out spending the whole budget there.`);
  if (over.length) parts.push(`On ${list(over)} the detector raised more false flags than budgeted.`);
  return parts.join(' ');
}

function OneDayTable({ rows, caption, period }: { rows: OneDayRow[]; caption: string; period: 'day' | 'run' }) {
  return (
    <ProseTable caption={caption} dense>
      <thead>
        <tr>
          <th scope="col">Drop for one {period}</th>
          <th scope="col" data-num>
            Flagged as an anomaly that {period}
          </th>
          <th scope="col" data-num>
            Turned into a sustained flag
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.size}>
            <th scope="row">{fmt(r.size * 100)} points</th>
            <td data-num>{share(r.anomalyFlaggedThatDay)}</td>
            <td data-num>{share(r.sustainedShiftRaisedWithin30Days)}</td>
          </tr>
        ))}
      </tbody>
    </ProseTable>
  );
}

export function AuditSection() {
  const nullRows = AUDIT.nullAudit ?? [];
  const ladder = AUDIT.thresholdLadder ?? [];
  const pub = powerProfile('public');
  const over = powerProfile('overdispersed');
  const ceiling = powerProfile('ceiling');
  const monitor = powerProfile('monitor');
  const oneDay = oneDayRows('oneDayDrop');
  const oneDayMonitor = oneDayRows('oneDayDropMonitor');
  const coverage = AUDIT.coverage ?? [];
  const watching = nullRows.filter((r) => r.watchingShare !== undefined);
  const pubYoungest = pub ? Math.min(...pub.rows.map((r) => r.startsAfter ?? 0)) : 0;
  const pubOldest = pub ? Math.max(...pub.rows.map((r) => r.startsAfter ?? 0)) : 0;
  const weak = pub?.rows.find((r) => (r.startsAfter ?? 0) === pubYoungest && r.size >= 0.05);
  const strong = weak && pub?.rows.find((r) => (r.startsAfter ?? 0) === pubOldest && r.size === weak.size);
  const present = nullRows.length > 0 || pub !== null;

  if (!present) {
    return (
      <>
        <h2 id="audit">The audit</h2>
        <p>
          The simulation audit has not been published yet. When it is, this section shows the realised false-alarm
          rates against the budget and the detection delays by size of change.
        </p>
      </>
    );
  }

  const conservativeEverywhere = ladder.length > 0 && ladder.every((l) => l.observedOverNominal95[0] > 1);
  const ladderMin = Math.min(...ladder.map((l) => l.observedOverNominal));
  const ladderMax = Math.max(...ladder.map((l) => l.observedOverNominal));
  const reps = pub?.rows[0]?.replicates;

  return (
    <>
      <h2 id="audit">The audit</h2>
      <p>
        A threshold derived from theory is only as good as the theory&rsquo;s assumptions. So the detector, unchanged, is
        run on simulated streams where the truth is known: streams that never change, to count false alarms, and streams
        with a change of known size, to measure how long detection takes. These are simulations of the detector, not
        measurements of any real model.
      </p>
      <p>
        The figures below come from the audit report generated on {formatDay(AUDIT.generatedAt)} with seed {AUDIT.seed}.
        Anyone can regenerate it with <code>pnpm audit:detector</code>; the same seed gives the same report.
        {AUDIT.scale < 1
          ? ` This edition was run at ${fmt(AUDIT.scale * 100)}% of the full replicate count, so the counts are small and the intervals wide; the full run uses ${fmt(1 / AUDIT.scale)} times as many.`
          : ''}
      </p>

      {nullRows.length > 0 ? (
        <>
          <h3 id="audit-false-alarms">False alarms against the budget</h3>
          <p>
            Each simulated stream runs for {fmt(nullRows[0].periodsPerStream)} periods with no change at all. Every flag
            it raises is false. The table compares the false flags seen with the number the budget allows over the same
            exposure. A ratio below 1 means fewer false alarms than budgeted; the bracket is an exact 95% Poisson
            interval for the ratio.
          </p>
          <ProseTable caption="False flags on streams that never change" dense>
            <thead>
              <tr>
                <th scope="col">Simulated stream</th>
                <th scope="col" data-num>
                  Stream-years
                </th>
                <th scope="col" data-num>
                  False shifts / allowed
                </th>
                <th scope="col" data-num>
                  Ratio (95% interval)
                </th>
                <th scope="col" data-num>
                  False anomalies / allowed
                </th>
                <th scope="col" data-num>
                  Ratio (95% interval)
                </th>
              </tr>
            </thead>
            <tbody>
              {nullRows.map((r) => (
                <tr key={r.profile}>
                  <th scope="row">{name(r.profile)}</th>
                  <td data-num>{fmt(r.streamYears)}</td>
                  <td data-num>
                    {r.shiftAlarms.observed} / {fmt(r.shiftAlarms.allowedByBudget, 1)}
                  </td>
                  <RatioCell value={r.shiftAlarms.ratio} low={r.shiftAlarms.ratio95[0]} high={r.shiftAlarms.ratio95[1]} />
                  <td data-num>
                    {r.anomalies.observed} / {fmt(r.anomalies.allowedByBudget, 1)}
                  </td>
                  <RatioCell value={r.anomalies.ratio} low={r.anomalies.ratio95[0]} high={r.anomalies.ratio95[1]} />
                </tr>
              ))}
            </tbody>
          </ProseTable>
          <Disclosure summary="What each simulated stream is">
            <ul>
              {nullRows.map((r) => (
                <li key={r.profile}>
                  <strong>{name(r.profile)}.</strong> {r.description} Thresholds h = {fmt(r.thresholds.h, 2)}, anomaly |z|
                  &ge; {fmt(r.thresholds.anomalyZ, 2)}.
                </li>
              ))}
            </ul>
          </Disclosure>
          <p>{summarise(nullRows.map((r) => ({ name: name(r.profile), ratio: r.shiftAlarms })), 'sustained-shift')}</p>
          <p>{summarise(nullRows.map((r) => ({ name: name(r.profile), ratio: r.anomalies })), 'one-day anomaly')}</p>
          {watching.length > 0 ? (
            <p>
              A steady stream also spends some of its time <em>watching</em>, with an arm past half the threshold, and
              its baseline is held while it does. Across the simulated streams that share ran from{' '}
              {pct1(Math.min(...watching.map((r) => r.watchingShare!)))} to {pct1(Math.max(...watching.map((r) => r.watchingShare!)))}{' '}
              of periods:{' '}
              {watching.map((r, i) => (
                <span key={r.profile}>
                  {i > 0 ? (i === watching.length - 1 ? ' and ' : ', ') : ''}
                  {name(r.profile).toLowerCase()} {pct1(r.watchingShare!)}
                </span>
              ))}
              . A &ldquo;watching&rdquo; label on the results table is therefore common and is not a flag.
            </p>
          ) : null}
        </>
      ) : null}

      {ladder.length > 0 ? (
        <>
          <h3 id="audit-tightness">How tight the bound is</h3>
          <p>
            At the real thresholds false alarms are too rare to measure the run length precisely. So the audit also runs
            the same detector at lower thresholds, where alarms are common, and compares the realised average run length
            with the one the theory predicts. A ratio above 1 means the detector waits longer between false alarms than
            the theory it is calibrated with.
            {conservativeEverywhere
              ? ` At every rung the ratio is above 1 (from ${fmt(ladderMin, 1)} to ${fmt(ladderMax, 1)}): the detector spends less of its false-alarm budget than allowed, and the price is slower detection.`
              : ''}
          </p>
          <ProseTable caption="Realised and predicted run length between false alarms, lower thresholds" dense>
            <thead>
              <tr>
                <th scope="col">Simulated stream</th>
                <th scope="col" data-num>
                  h
                </th>
                <th scope="col" data-num>
                  Predicted
                </th>
                <th scope="col" data-num>
                  Realised
                </th>
                <th scope="col" data-num>
                  Ratio (95% interval)
                </th>
              </tr>
            </thead>
            <tbody>
              {ladder.map((l) => (
                <tr key={`${l.profile}-${l.h}`}>
                  <th scope="row">{name(l.profile)}</th>
                  <td data-num>{l.h}</td>
                  <td data-num>{fmt(l.nominalArl0)}</td>
                  <td data-num>{fmt(l.observedArl0)}</td>
                  <RatioCell value={l.observedOverNominal} low={l.observedOverNominal95[0]} high={l.observedOverNominal95[1]} digits={1} />
                </tr>
              ))}
            </tbody>
          </ProseTable>
        </>
      ) : null}

      {pub ? (
        <>
          <h3 id="audit-delays">Detection delay by size of change</h3>
          <p>
            Here a sustained drop of known size starts after a simulated stream has run for a set number of days
            {reps ? `, repeated ${reps} times per size` : ''}. Where the table is split by history, it shows how much a
            young baseline slows detection: a stream that has only just left calibration knows its own normal range
            poorly and must be cautious. The delay counts days from the first changed day to the flag, inclusive. &ldquo;Theory&rdquo; is the delay the CUSUM formula predicts from binomial noise alone; the
            real detector is slower because it re-tests every alarm, allows for extra variation and learns its baseline
            from a limited number of days.
          </p>
          {weak && strong && weak !== strong ? (
            <p>
              The honest weak spot is a change that begins soon after a regime starts, in a stream&rsquo;s first weeks or
              right after a flagged change. In the public suite a {fmt(weak.size * 100)}-point drop that began after{' '}
              {pubYoungest} days of history was flagged within {pub.followUpPeriods} days in{' '}
              {share(weak.detectionProbability)} of runs; the same drop after {pubOldest} days, in{' '}
              {share(strong.detectionProbability)}. The &ldquo;theory&rdquo; column is the best-case delay that model
              pages quote as &ldquo;at best&rdquo;.
            </p>
          ) : null}
          <PowerTable profile={pub} caption={`${name('public')}: one-day standard error ${fmt((pub.sePerPeriod ?? 0) * 100, 1)} points`} />
          {over ? <PowerTable profile={over} caption={name('overdispersed')} /> : null}
          {ceiling ? (
            <PowerTable profile={ceiling} caption={`${name('ceiling')}: one-day standard error ${fmt((ceiling.sePerPeriod ?? 0) * 100, 1)} points`} />
          ) : null}
          {monitor ? <PowerTable profile={monitor} caption={`${name('monitor')} (medium sensitivity)`} /> : null}
        </>
      ) : null}

      {oneDay.length > 0 || oneDayMonitor.length > 0 ? (
        <>
          <h3 id="audit-one-day">A one-period drop</h3>
          <p>
            A single bad day or run should be reported as an anomaly and should not turn into a sustained-change flag. The
            audit drops one period by a known amount and watches the next 30.
          </p>
          {oneDay.length > 0 ? <OneDayTable rows={oneDay} caption="One bad day in the public suite" period="day" /> : null}
          {oneDayMonitor.length > 0 ? (
            <OneDayTable rows={oneDayMonitor} caption={`One bad run in a ${name('monitor').toLowerCase()} (medium sensitivity)`} period="run" />
          ) : null}
        </>
      ) : null}

      {coverage.length > 0 ? (
        <>
          <h3 id="audit-coverage">Interval coverage</h3>
          <p>
            A 95% interval should contain the true value 95% of the time. The audit checks the day-score interval and the
            interval for a difference between two periods on simulated suites with known pass rates.
          </p>
          <ProseTable caption="How often the 95% intervals contained the true value" dense>
            <thead>
              <tr>
                <th scope="col">Simulated suite</th>
                <th scope="col" data-num>
                  Answers per item
                </th>
                <th scope="col" data-num>
                  True change
                </th>
                <th scope="col" data-num>
                  Day score
                </th>
                <th scope="col" data-num>
                  Difference
                </th>
              </tr>
            </thead>
            <tbody>
              {coverage.map((c) => (
                <tr key={`${c.suite}-${c.trialsPerItem}-${c.trueDelta}`}>
                  <th scope="row">{name(c.suite)}</th>
                  <td data-num>{c.trialsPerItem}</td>
                  <td data-num>{c.trueDelta === 0 ? 'none' : `${fmt(c.trueDelta * 100)} points`}</td>
                  <td data-num>{fmt(c.suiteRateCoverage * 100, 1)}%</td>
                  <td data-num>{fmt(c.rateDifferenceCoverage * 100, 1)}%</td>
                </tr>
              ))}
            </tbody>
          </ProseTable>
        </>
      ) : null}
    </>
  );
}
