import { METRICS, METRIC_KEYS } from '@/config/metrics';
import { detectConfig, runConfig } from '@/config/monitoring';
import { RECENT_CHANGE_DAYS } from '@/db/read-models';
import { BEHAVIOUR_METRICS_TEXT } from '@/components/changes/describe';
import { Equation } from '@/components/read/Equation';
import { ProseTable } from '@/components/read/ReadPage';
import { Src } from '@/components/read/Sources';
import { CAP_SHARE, EXCESS_TAIL_DF, MOVERS } from '@/core/stats/detector';
import { AUDIT } from '@/content/audit';
import { fmt, publicDetection as d, suiteNumbers as s, times } from '@/content/numbers';

const pct = (x: number, digits = 1) => `${fmt(x * 100, digits)}%`;

/** How each metric's day value is formed, in words. Keys follow METRIC_KEYS. */
const SUMMARY: Record<(typeof METRIC_KEYS)[number], string> = {
  quality: 'Mean over items of each item’s pass share; every item weighs the same.',
  refusal: 'Mean over over-refusal items of each item’s refusal share.',
  ttft: 'Median over the day’s answers; compared on a log scale.',
  tps: 'Median over answers of output tokens ÷ seconds after the first token; log scale.',
  output_tokens: 'Geometric mean over items of each item’s median billed output tokens; log scale.',
  cost: 'Mean list-price cost per answer × 1,000, from measured token counts and the provider’s published prices.',
  error_rate: 'Failed requests ÷ all requests, after retries, with a Wilson interval.',
};

const alarmed = new Set<string>(detectConfig.alarmedMetrics);
const behaviour = new Set<string>(detectConfig.behaviourMetrics);

function Sub({ base, sub }: { base: string; sub: string }) {
  return (
    <msub>
      <mi>{base}</mi>
      <mi>{sub}</mi>
    </msub>
  );
}

export function ScoringSection() {
  const coverage = AUDIT.coverage ?? [];
  const suiteCov = coverage.map((c) => c.suiteRateCoverage);
  const diffCov = coverage.map((c) => c.rateDifferenceCoverage);

  return (
    <>
      <h2 id="errors">Errors are not failures</h2>
      <p>
        A request that fails is never counted as a failed test. If a provider returns an error, times out or cannot be
        reached after retries, the sample is stored as an error and left out of every quality and refusal denominator.
        Errors have their own metric, the API error rate, which is charted but never raises a flag.
      </p>
      <p>
        A day needs at least {pct(runConfig.minValidShare, 0)} of its planned requests to succeed. A day below that is
        marked <em>insufficient</em>: it still appears on the charts, marked as such, but the detector treats it as a gap.
        {s.reps > 1
          ? ' A re-run on the same day only sends the item-and-repeat pairs that have no valid answer yet, so a pair is never sampled twice in one day.'
          : ' A re-run on the same day only sends the items that have no valid answer yet, so no item is answered twice in one day.'}
      </p>
      <p>
        An answer the provider cuts off with its own content filter is still an answer: it is graded as it stands and usually
        fails its checks. A request the provider rejects outright with a content-policy error is an error, so it counts
        neither as a failure nor as a refusal.
      </p>

      <h2 id="metrics">The metrics</h2>
      <p>
        {METRIC_KEYS.length} numbers are recorded per model per day, and {detectConfig.alarmedMetrics.length} of them
        can raise a flag. Quality is also charted per category; category charts never raise flags, because extra
        streams would spend the false-alarm budget on noise.
      </p>
      <ProseTable caption="Metrics recorded per model per day" hideCaption>
        <thead>
          <tr>
            <th scope="col">Metric</th>
            <th scope="col">How a day&rsquo;s value is formed</th>
            <th scope="col">Can flag</th>
          </tr>
        </thead>
        <tbody>
          {METRIC_KEYS.map((k) => (
            <tr key={k}>
              <th scope="row">{METRICS[k].label}</th>
              <td>{SUMMARY[k]}</td>
              <td>{alarmed.has(k) ? (behaviour.has(k) ? 'Yes, as a behaviour change' : 'Yes, as a speed change') : 'No'}</td>
            </tr>
          ))}
        </tbody>
      </ProseTable>
      <p>
        A shift in {BEHAVIOUR_METRICS_TEXT} counts as a change in the model&rsquo;s behaviour: it resets the
        model&rsquo;s &ldquo;days since last change&rdquo; number. A shift in speed is flagged and listed, but a slower
        server is not a different model, so it leaves that number alone.
      </p>

      <h2 id="daily-score">A day&rsquo;s score and its interval</h2>
      <p>
        The questions are fixed, so they are treated as strata rather than a sample: what is tested is always whether
        the model&rsquo;s behaviour on <em>these</em> questions changed. A day&rsquo;s quality score is the mean, over
        the {s.qualityItems} items, of each item&rsquo;s pass share.
        {s.reps > 1
          ? ' An item that errored on some repeats still counts once, with the repeats it has.'
          : ' Each item is asked once a day, so its pass share is 0 or 1; an item whose request failed is left out of that day’s score.'}
      </p>
      <Equation
        label="Day score, effective sample size and standard error"
        math={[
          <mrow key="0">
            <mover>
              <mi>p</mi>
              <mo>^</mo>
            </mover>
            <mo>=</mo>
            <mfrac>
              <mn>1</mn>
              <mi>I</mi>
            </mfrac>
            <munderover>
              <mo>&sum;</mo>
              <mrow>
                <mi>i</mi>
                <mo>=</mo>
                <mn>1</mn>
              </mrow>
              <mi>I</mi>
            </munderover>
            <mfrac>
              <Sub base="k" sub="i" />
              <Sub base="n" sub="i" />
            </mfrac>
          </mrow>,
          <mrow key="1">
            <Sub base="N" sub="eff" />
            <mo>=</mo>
            <mfrac>
              <msup>
                <mi>I</mi>
                <mn>2</mn>
              </msup>
              <mrow>
                <munder>
                  <mo>&sum;</mo>
                  <mi>i</mi>
                </munder>
                <mn>1</mn>
                <mo>/</mo>
                <Sub base="n" sub="i" />
              </mrow>
            </mfrac>
          </mrow>,
          <mrow key="2">
            <mtext>SE</mtext>
            <mo>=</mo>
            <msqrt>
              <mfrac>
                <mrow>
                  <mover>
                    <mi>p</mi>
                    <mo>^</mo>
                  </mover>
                  <mo>(</mo>
                  <mn>1</mn>
                  <mo>&minus;</mo>
                  <mover>
                    <mi>p</mi>
                    <mo>^</mo>
                  </mover>
                  <mo>)</mo>
                </mrow>
                <Sub base="N" sub="eff" />
              </mfrac>
            </msqrt>
          </mrow>,
        ]}
      >
        I is the number of items with at least one valid answer, k<sub>i</sub> the passes and n<sub>i</sub> the valid
        answers for item i. With every item answered {times(s.reps)}, N<sub>eff</sub> is simply the number of answers.
      </Equation>
      <p>
        A handful of answers per item, or a single one, is too few to estimate each item&rsquo;s own variance. Instead the
        interval uses a bound:
        independent trials with different success chances vary no more than binomial trials at their average chance (
        <Src id="hoeffding1956">Hoeffding, 1956</Src>). The 95% interval shown on every chart is therefore the{' '}
        <Src id="wilson1927">Wilson score interval</Src> at the effective sample size. It is conservative whatever the
        spread of item difficulty, and it never collapses to zero width when an item passes every time.
      </p>
      {coverage.length > 0 ? (
        <p>
          In the simulation audit, intervals built this way contained the true value in{' '}
          {pct(Math.min(...suiteCov))} to {pct(Math.max(...suiteCov))} of simulated days, and the interval for a
          difference between two days in {pct(Math.min(...diffCov))} to {pct(Math.max(...diffCov))}, against a nominal
          95%.{Math.min(...suiteCov, ...diffCov) >= 0.95 ? ' Both err on the wide side.' : ''}
        </p>
      ) : null}
    </>
  );
}

export function DetectorSection() {
  return (
    <>
      <h2 id="detector">The change detector, step by step</h2>
      <p>
        Each metric of each model is a separate stream of days. The detector reads a stream from its first day to its
        last and decides each day using only that day and the days before it, so a later day never rewrites an earlier
        result or flag. It runs the same way on every stream; rate streams (quality, refusals) and continuous streams
        (speed, length) differ only in how one day is compared with its baseline.
      </p>

      <h3 id="baseline">1. Baseline and regimes</h3>
      <p>
        A stream starts in calibration. The first {d.minBaselineRate} valid days of a rate stream (
        {d.minBaselineScalar} for speed and length) form its baseline and cannot raise a flag. After that, each day is
        compared with a baseline made of up to the {d.maxBaseline} most recent valid days.
      </p>
      <p>
        The baseline is self-starting (<Src id="hawkins1987">Hawkins, 1987</Src>): each day joins it as soon as it has
        been scored, so the baseline keeps learning the stream&rsquo;s normal range. The exception is a stream that is{' '}
        <em>watching</em>, with evidence of a change past {fmt(d.watchShare * 100)}% of the alarm threshold (step 4).
        Then the baseline is held, and the waiting days join only once the evidence falls back below that level, so a
        change that has become visible cannot dilute its own baseline. A day flagged as a one-day anomaly never joins
        it. After a confirmed change, a new regime starts at the estimated onset, and the days from the onset to the flag
        become its calibration.
      </p>

      <h3 id="day-test">2. One day against its baseline</h3>
      <p>
        For quality and refusals, a day is compared with the pooled baseline item by item. Within each item the counts
        are conditioned on that item&rsquo;s totals, which removes item difficulty: an item that fails half the time is
        only ever compared with itself. The test is the Cochran&ndash;Mantel&ndash;Haenszel test across items (
        <Src id="cochran1954">Cochran, 1954</Src>; <Src id="mantel1959">Mantel and Haenszel, 1959</Src>), computed exactly
        rather than from the normal approximation (<Src id="mehta1985">Mehta, Patel and Gray, 1985</Src>): the null
        distribution of the day&rsquo;s total is the convolution of each item&rsquo;s hypergeometric distribution, and
        the mid-p tail is turned into a signed normal score z. (The classical asymptotic CMH score is computed too, but
        the decisions use the exact one.) Exactness matters near the ceiling, where a good model
        fails only a handful of items a day and the normal approximation understates tail probabilities. With one answer
        per item on each side the test reduces to <Src id="mcnemar1947">McNemar&rsquo;s test</Src>.
      </p>

      <h3 id="overdispersion">3. Allowing for day-to-day variation</h3>
      <p>
        Whole days can drift together: a provider&rsquo;s servers have a slow afternoon, or every answer runs a little
        longer. Then day scores vary more than the binomial model expects, and a plain test would raise too many flags.
        The detector estimates this extra variation, a dispersion factor &phi;, from the scores the baseline days got
        when they were first scored:
      </p>
      <Equation
        label="Dispersion estimate and adjusted score"
        math={[
          <mrow key="0">
            <mover>
              <mi>&phi;</mi>
              <mo>^</mo>
            </mover>
            <mo>=</mo>
            <mi>max</mi>
            <mo stretchy="false">(</mo>
            <mn>1</mn>
            <mo>,</mo>
            <mfrac>
              <mn>1</mn>
              <mi>m</mi>
            </mfrac>
            <munder>
              <mo>&sum;</mo>
              <mrow>
                <mi>j</mi>
                <mo>&isin;</mo>
                <mi>D</mi>
              </mrow>
            </munder>
            <msubsup>
              <mi>z</mi>
              <mi>j</mi>
              <mn>2</mn>
            </msubsup>
            <mo stretchy="false">)</mo>
          </mrow>,
          <mrow key="1">
            <mover>
              <mi>z</mi>
              <mo>~</mo>
            </mover>
            <mo>=</mo>
            <mfrac>
              <mi>z</mi>
              <msqrt>
                <mover>
                  <mi>&phi;</mi>
                  <mo>^</mo>
                </mover>
              </msqrt>
            </mfrac>
          </mrow>,
        ]}
      >
        D is the set of m baseline days, each with the z it got against the baseline of its own day. A day on which
        every question gave the result it had given on every baseline day, as when a model passes everything day
        after day, has z = 0. Days being tested are left out of the estimate. The adjusted score is read against a
        Student t distribution, not a normal one.
      </Equation>
      <p>
        The adjusted score is referred to a Student t with one degree of freedom per baseline day in the estimate, which
        keeps the test valid for any amount of extra variation (quasi-likelihood dispersion;{' '}
        <Src id="mccullagh1989">McCullagh and Nelder, 1989</Src>). Because the shape of the extra variation is unknown,
        the detector also assumes it may be as heavy-tailed as a t distribution with {EXCESS_TAIL_DF} degrees of freedom
        and builds a second reference matched to that, and each day takes whichever of the two references gives it the
        larger p-value.
      </p>

      <h3 id="cusum">4. Accumulating evidence: the two-sided CUSUM</h3>
      <p>
        One day rarely proves anything. The detector adds up the evidence day by day in a two-sided tabular CUSUM (
        <Src id="page1954">Page, 1954</Src>), one arm for a rise and one for a fall:
      </p>
      <Equation
        label="Two-sided CUSUM recursion"
        math={[
          <mrow key="0">
            <msubsup>
              <mi>S</mi>
              <mi>t</mi>
              <mo>+</mo>
            </msubsup>
            <mo>=</mo>
            <mi>max</mi>
            <mo>(</mo>
            <mn>0</mn>
            <mo>,</mo>
            <msubsup>
              <mi>S</mi>
              <mrow>
                <mi>t</mi>
                <mo>&minus;</mo>
                <mn>1</mn>
              </mrow>
              <mo>+</mo>
            </msubsup>
            <mo>+</mo>
            <mi>min</mi>
            <mo>(</mo>
            <Sub base="z" sub="t" />
            <mo>,</mo>
            <mi>c</mi>
            <mo>)</mo>
            <mo>&minus;</mo>
            <mi>k</mi>
            <mo>)</mo>
          </mrow>,
          <mrow key="1">
            <msubsup>
              <mi>S</mi>
              <mi>t</mi>
              <mo>&minus;</mo>
            </msubsup>
            <mo>=</mo>
            <mi>max</mi>
            <mo>(</mo>
            <mn>0</mn>
            <mo>,</mo>
            <msubsup>
              <mi>S</mi>
              <mrow>
                <mi>t</mi>
                <mo>&minus;</mo>
                <mn>1</mn>
              </mrow>
              <mo>&minus;</mo>
            </msubsup>
            <mo>&minus;</mo>
            <mi>max</mi>
            <mo>(</mo>
            <Sub base="z" sub="t" />
            <mo>,</mo>
            <mo>&minus;</mo>
            <mi>c</mi>
            <mo>)</mo>
            <mo>&minus;</mo>
            <mi>k</mi>
            <mo>)</mo>
          </mrow>,
        ]}
      >
        z<sub>t</sub> is the day&rsquo;s adjusted score. k = {d.k} is the allowance per day; c = k + {CAP_SHARE}h ={' '}
        {fmt(d.cap, 2)} caps what one day can add, so no single day can raise a sustained-change flag on its own.
      </Equation>
      <p>
        With k = {d.k} the chart is tuned for shifts of about one standard error per day; smaller shifts are still found,
        more slowly. A stream shows as <em>watching</em> when either arm passes {fmt(d.watchShare * 100)}% of the
        threshold h, and a flag is considered when an arm passes h.
      </p>
      <p>
        The days in an excursion share one dispersion estimate, and while the stream is watching, one held baseline, so
        their scores are not independent and their sum varies more than the recursion assumes. So when an arm crosses h,
        the days from the estimated onset of the change (step 6) are re-tested as one pooled exact comparison against the
        baseline, with those days left out of it. The flag stands only if that pooled evidence still clears the
        threshold:
      </p>
      <Equation
        label="Confirmation of a CUSUM alarm"
        math={
          <mrow>
            <msqrt>
              <mi>w</mi>
            </msqrt>
            <mo>&middot;</mo>
            <Sub base="z" sub="w" />
            <mo>&minus;</mo>
            <mi>k</mi>
            <mo>&middot;</mo>
            <mi>w</mi>
            <mo>&gt;</mo>
            <mi>h</mi>
          </mrow>
        }
      >
        w is the number of days in the window and z<sub>w</sub> the window&rsquo;s pooled score. If the test fails, the
        arm is set to the left-hand side and keeps accumulating. A window that contains exactly one anomalous day is
        re-tested without it, so one extreme day followed by ordinary ones cannot carry a sustained flag.
      </Equation>

      <h3 id="anomalies">5. One-day anomalies and sustained shifts</h3>
      <p>
        Two kinds of flag come out of the detector. A <strong>sustained shift</strong> is a confirmed CUSUM alarm: the
        stream has moved and stayed moved. A <strong>one-day anomaly</strong> is a single day whose adjusted score is
        beyond &plusmn;z<sub>a</sub> = &plusmn;{fmt(d.anomalyZ, 2)}. Such a day is always marked anomalous and never joins
        the baseline. It is reported as an anomaly the same day, whatever the following days do, unless the arm in the
        same direction was already watching; then it is reported through that move instead. So a sharp drop that lasts
        usually appears twice: an anomaly on its first day, then a sustained shift. An anomaly alone, often a provider
        incident, is not counted as a behaviour change.
      </p>

      <h3 id="onset">6. When did it start?</h3>
      <p>
        The CUSUM&rsquo;s own guess at the start, the day after the arm last left zero, runs early whenever noise had
        already lifted the arm. The detector instead takes the maximum-likelihood start of a step change among the days
        since the arm last left zero (<Src id="hinkley1970">Hinkley, 1970</Src>). The same window is the one re-tested
        before a flag is raised:
      </p>
      <Equation
        label="Onset estimate"
        math={
          <mrow>
            <mover>
              <mi>s</mi>
              <mo>^</mo>
            </mover>
            <mo>=</mo>
            <munder>
              <mrow>
                <mi>arg</mi>
                <mspace width="0.2em" />
                <mi>max</mi>
              </mrow>
              <mi>s</mi>
            </munder>
            <mfrac>
              <mrow>
                <munderover>
                  <mo>&sum;</mo>
                  <mrow>
                    <mi>j</mi>
                    <mo>=</mo>
                    <mi>s</mi>
                  </mrow>
                  <mi>w</mi>
                </munderover>
                <Sub base="z" sub="j" />
              </mrow>
              <msqrt>
                <mrow>
                  <mi>w</mi>
                  <mo>&minus;</mo>
                  <mi>s</mi>
                  <mo>+</mo>
                  <mn>1</mn>
                </mrow>
              </msqrt>
            </mfrac>
          </mrow>
        }
      >
        Scores are signed in the direction of the alarm. A start that is too early would seed the new baseline with
        old-level days, so the estimate matters beyond the date shown.
      </Equation>

      <h3 id="after-a-flag">7. What happens after a flag</h3>
      <p>Every flag is stored with the evidence behind it, and the change page shows all of it:</p>
      <ul>
        <li>the estimated onset day and the day the flag was raised;</li>
        <li>the baseline level and the level since onset, with the number of samples on each side;</li>
        <li>
          the size of the change with a 95% interval (Newcombe&rsquo;s hybrid score interval for a difference,{' '}
          <Src id="newcombe1998">Newcombe, 1998</Src>, built from the two conservative intervals above and widened by the
          estimated extra variation);
        </li>
        <li>a p-value, and for rate metrics the {MOVERS} items whose own results moved most.</li>
      </ul>
      <p>
        The p-value and the interval describe the window the detector chose, from the estimated onset to the flag. They
        are not adjusted for that choice, so they overstate the evidence somewhat; the false-alarm budget, not the
        p-value, is what controls how often a flag is wrong.
      </p>
      <p>
        A behaviour change stays the model&rsquo;s headline state for {RECENT_CHANGE_DAYS} days. The new regime then
        calibrates on its own days, so the next flag, if any, measures a change from the new level.
      </p>

      <h3 id="speed-and-length">Speed and length</h3>
      <p>
        Time to first token, output speed and output length are one number per day, compared on a log scale because
        their changes are relative. The baseline&rsquo;s level is its median and its spread is 1.4826 &times; the median
        absolute deviation, which a single wild day cannot drag (<Src id="huber1981">Huber, 1981</Src>). The robust score
        is read against a Student t whose degrees of freedom combine a heavy-tailed noise assumption with the sampling
        error of the spread itself, after the self-starting idea of <Src id="hawkins1987">Hawkins (1987)</Src>:
      </p>
      <Equation
        label="Robust score for speed and length"
        math={[
          <mrow key="0">
            <mi>r</mi>
            <mo>=</mo>
            <mfrac>
              <mrow>
                <mi>x</mi>
                <mo>&minus;</mo>
                <mover>
                  <mi>x</mi>
                  <mo>~</mo>
                </mover>
              </mrow>
              <mrow>
                <mn>1.4826</mn>
                <mo>&middot;</mo>
                <mtext>MAD</mtext>
                <mo>&middot;</mo>
                <msqrt>
                  <mrow>
                    <mn>1</mn>
                    <mo>+</mo>
                    <mi>&pi;</mi>
                    <mo>/</mo>
                    <mo>(</mo>
                    <mn>2</mn>
                    <mi>m</mi>
                    <mo>)</mo>
                  </mrow>
                </msqrt>
              </mrow>
            </mfrac>
          </mrow>,
          <mrow key="1">
            <mfrac>
              <mn>1</mn>
              <mi>&nu;</mi>
            </mfrac>
            <mo>=</mo>
            <mfrac>
              <mn>1</mn>
              <mn>5</mn>
            </mfrac>
            <mo>+</mo>
            <mfrac>
              <mn>1</mn>
              <mrow>
                <mn>0.37</mn>
                <mo>(</mo>
                <mi>m</mi>
                <mo>&minus;</mo>
                <mn>1</mn>
                <mo>)</mo>
              </mrow>
            </mfrac>
          </mrow>,
        ]}
      >
        x is the day&rsquo;s log value, x̃ the baseline median and m the number of baseline days; ν is the degrees of
        freedom of the t reference, which assumes day-level noise no heavier-tailed than a t with 5 degrees of freedom.
        The rest of the detector is the same as for rates.
      </Equation>
      <p>
        When a speed or length change is flagged, &ldquo;before&rdquo; is the baseline median and the size of the change
        is the mean shift over the window, with each day&rsquo;s deviation clipped where it would reach the CUSUM cap so
        one spike cannot carry the window. Both are computed on the log scale and reported in natural units.
      </p>
    </>
  );
}
