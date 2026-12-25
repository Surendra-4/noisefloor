import { CAP_SHARE } from '@/core/stats/detector';
import { Equation } from '@/components/read/Equation';
import { ProseTable } from '@/components/read/ReadPage';
import { Src } from '@/components/read/Sources';
import { AUDIT } from '@/content/audit';
import { fmt, publicDetection as d } from '@/content/numbers';

export function ThresholdsSection() {
  const checks = (AUDIT.cusumCheck ?? []).filter((c) => !c.capped);
  return (
    <>
      <h2 id="thresholds">How the thresholds are set</h2>
      <p>
        The thresholds are not picked by eye. They follow from one stated budget: across all tracked models, about{' '}
        <strong>
          {d.falseAlarmsPerYear} false sustained-change flag a year
        </strong>
        , and separately about {d.falseAlarmsPerYear} false one-day anomaly a year, for a set of {d.streamBudget}{' '}
        streams that can raise flags. Today {d.trackedModels} models &times; {d.alarmedMetrics} flagging metrics make{' '}
        {d.streamsInUse} streams, inside that size. The stream count is fixed in the config rather than counted live, so
        adding a model never moves the thresholds or re-judges history.
      </p>
      <p>
        A budget of {d.falseAlarmsPerYear} false flag a year over {d.streamBudget} streams means each stream should run,
        on average, {fmt(d.arl0Target)} days without a false alarm. The threshold h is the smallest value whose average
        in-control run length reaches that, using Siegmund&rsquo;s approximation to the CUSUM run length (
        <Src id="siegmund1985">Siegmund, 1985</Src>) and halving it for the two arms:
      </p>
      <Equation
        label="In-control average run length of the two-sided CUSUM"
        math={[
          <mrow key="0">
            <msub>
              <mtext>ARL</mtext>
              <mn>0</mn>
            </msub>
            <mo>&asymp;</mo>
            <mfrac>
              <mrow>
                <msup>
                  <mi>e</mi>
                  <mrow>
                    <mn>2</mn>
                    <mi>k</mi>
                    <mi>b</mi>
                  </mrow>
                </msup>
                <mo>&minus;</mo>
                <mn>2</mn>
                <mi>k</mi>
                <mi>b</mi>
                <mo>&minus;</mo>
                <mn>1</mn>
              </mrow>
              <mrow>
                <mn>4</mn>
                <msup>
                  <mi>k</mi>
                  <mn>2</mn>
                </msup>
              </mrow>
            </mfrac>
            <mo>,</mo>
            <mspace width="0.6em" />
            <mi>b</mi>
            <mo>=</mo>
            <mi>h</mi>
            <mo>+</mo>
            <mn>1.166</mn>
          </mrow>,
          <mrow key="1">
            <msub>
              <mtext>ARL</mtext>
              <mn>0</mn>
            </msub>
            <mo>&ge;</mo>
            <mfrac>
              <mrow>
                <mi>S</mi>
                <mo>&middot;</mo>
                <mn>365</mn>
              </mrow>
              <mi>F</mi>
            </mfrac>
          </mrow>,
        ]}
      >
        S is the stream budget ({d.streamBudget}), F the false flags allowed per year ({d.falseAlarmsPerYear}), and 1.166
        the usual correction for the overshoot of normal increments.
      </Equation>
      <p>The anomaly threshold spends the same budget on single days, as if each day&rsquo;s score were exactly normal:</p>
      <Equation
        label="One-day anomaly threshold"
        math={
          <mrow>
            <msub>
              <mi>z</mi>
              <mi>a</mi>
            </msub>
            <mo>=</mo>
            <msup>
              <mi>&Phi;</mi>
              <mrow>
                <mo>&minus;</mo>
                <mn>1</mn>
              </mrow>
            </msup>
            <mo>(</mo>
            <mn>1</mn>
            <mo>&minus;</mo>
            <mfrac>
              <mi>F</mi>
              <mrow>
                <mn>2</mn>
                <mo>&middot;</mo>
                <mi>S</mi>
                <mo>&middot;</mo>
                <mn>365</mn>
              </mrow>
            </mfrac>
            <mo>)</mo>
          </mrow>
        }
      />
      <p>These are the values the detector runs with now, computed by the same function the pipeline calls:</p>
      <ProseTable caption="Live detector settings for public streams" hideCaption>
        <thead>
          <tr>
            <th scope="col">Setting</th>
            <th scope="col" data-num>
              Value
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">False sustained-change flags budgeted per year, all tracked models</th>
            <td data-num>{d.falseAlarmsPerYear}</td>
          </tr>
          <tr>
            <th scope="row">False one-day anomalies budgeted per year, all tracked models</th>
            <td data-num>{d.falseAlarmsPerYear}</td>
          </tr>
          <tr>
            <th scope="row">Streams the budget is sized for (in use today)</th>
            <td data-num>
              {d.streamBudget} ({d.streamsInUse})
            </td>
          </tr>
          <tr>
            <th scope="row">Target days between false alarms, per stream</th>
            <td data-num>{fmt(d.arl0Target)}</td>
          </tr>
          <tr>
            <th scope="row">CUSUM allowance k</th>
            <td data-num>{d.k}</td>
          </tr>
          <tr>
            <th scope="row">CUSUM threshold h</th>
            <td data-num>{fmt(d.h, 3)}</td>
          </tr>
          <tr>
            <th scope="row">Largest step one day can add, k + {CAP_SHARE}h</th>
            <td data-num>{fmt(d.cap, 3)}</td>
          </tr>
          <tr>
            <th scope="row">&ldquo;Watching&rdquo; from</th>
            <td data-num>{fmt(d.watchShare * d.h, 3)}</td>
          </tr>
          <tr>
            <th scope="row">One-day anomaly threshold |z|</th>
            <td data-num>{fmt(d.anomalyZ, 3)}</td>
          </tr>
          <tr>
            <th scope="row">Calibration days: quality and refusals / speed and length</th>
            <td data-num>
              {d.minBaselineRate} / {d.minBaselineScalar}
            </td>
          </tr>
          <tr>
            <th scope="row">Longest baseline, days</th>
            <td data-num>{d.maxBaseline}</td>
          </tr>
        </tbody>
      </ProseTable>
      {checks.length > 0 ? (
        <p>
          The approximation is checked by simulation in the audit: a plain CUSUM on normal scores at{' '}
          {checks.map((c, i) => (
            <span key={c.h}>
              {i > 0 ? (i === checks.length - 1 ? ' and ' : ', ') : ''}h = {c.h} ran {fmt(c.simulatedArl0, 1)} periods on
              average between false alarms, against {fmt(c.siegmundArl0, 1)} predicted
            </span>
          ))}
          .
        </p>
      ) : null}
    </>
  );
}
