import { Fragment } from 'react';
import { Badge } from '@/components/Badge';
import { DataTable } from '@/components/DataTable';
import { formatMs, formatTokens } from '@/components/format';
import { AlertIcon, CheckIcon, CloseIcon } from '@/components/icons';
import { InlineDisclosure } from '@/components/InlineDisclosure';
import { CHECK_KINDS, type Check } from '@/core/suite/checks';
import type { MonitorDetail, SampleView } from '@/server/monitors/queries';
import styles from './monitor.module.css';

/** A pass count as the row's number ("67%") over its counts ("2 of 3 passed"); `empty` when there is none. */
function Share({ c, empty, label }: { c: { n: number; k: number } | null; empty: string; label: string }) {
  const tag = <span className={styles.shareLabel}>{label}</span>;
  if (c === null || c.n === 0) {
    return (
      <>
        {tag}
        <span className={styles.shareEmpty}>{empty}</span>
      </>
    );
  }
  return (
    <>
      {tag}
      <span data-main="">{Math.round((c.k / c.n) * 100)}%</span>
      <span data-sub="">
        {c.k} of {c.n} passed
      </span>
    </>
  );
}

/** Each prompt's pass counts, latest run against the baseline, with its checks and the latest replies on demand. */
export function PromptResults({ prompts, latestSamples }: Pick<MonitorDetail, 'prompts' | 'latestSamples'>) {
  return (
    <DataTable caption="Results by prompt" hideCaption className={styles.promptTable}>
      <thead>
        <tr className={styles.promptHead}>
          <th scope="col">Prompt</th>
          <th scope="col" data-num>
            Latest run
          </th>
          <th scope="col" data-num>
            Baseline
          </th>
        </tr>
      </thead>
      <tbody>
        {prompts.map((p) => {
          const samples = latestSamples?.byPrompt[p.id] ?? [];
          return (
            <Fragment key={p.id}>
              <tr className={styles.promptRow}>
                <th scope="row" className={styles.promptName}>
                  <span data-main="">{p.name}</span>
                </th>
                <td data-num className={styles.share}>
                  <Share
                    c={p.latest}
                    label="Latest run"
                    empty={p.latest ? 'No valid samples: every call errored' : 'Not in a finished run yet'}
                  />
                </td>
                <td data-num className={styles.share}>
                  <Share c={p.baseline} label="Baseline" empty="Calibrating" />
                </td>
              </tr>
              <tr className={styles.promptMore}>
                <td colSpan={3}>
                  <div className={styles.disclosures}>
                    <InlineDisclosure label="Prompt and checks" className={styles.disclosure}>
                      <div className={styles.disclosureBody}>
                        <pre className={`code-block ${styles.code}`}>{p.prompt}</pre>
                        <ul className={styles.checkList} aria-label="Checks">
                          {p.checks.map((c, i) => (
                            <li key={i}>{describeCheck(c)}</li>
                          ))}
                        </ul>
                      </div>
                    </InlineDisclosure>
                    {samples.length > 0 ? (
                      <InlineDisclosure label={`Latest replies (${samples.length})`} className={styles.disclosure}>
                        <ul className={`${styles.disclosureBody} ${styles.samples}`}>
                          {samples.map((s) => (
                            <Sample key={s.rep} sample={s} checks={p.checks} />
                          ))}
                        </ul>
                      </InlineDisclosure>
                    ) : null}
                  </div>
                </td>
              </tr>
            </Fragment>
          );
        })}
      </tbody>
    </DataTable>
  );
}

function Sample({ sample: s, checks }: { sample: SampleView; checks: Check[] }) {
  const failures = (s.checkResults ?? []).map((r, i) => ({ ...r, check: checks[i] })).filter((r) => !r.passed);
  const meta = [
    s.latencyMs !== null && formatMs(s.latencyMs),
    s.outputTokens !== null && `${formatTokens(s.outputTokens)} out`,
    s.refused && 'read as a refusal',
    s.servedModel && `served by ${s.servedModel}`,
  ].filter(Boolean);
  return (
    <li className={styles.sample}>
      <p className={styles.sampleHead}>
        <span className={styles.sampleName}>Reply {s.rep + 1}</span>
        {!s.ok ? (
          <Badge tone="neutral" icon={<AlertIcon size={12} />}>
            API error{s.errorKind ? ` (${s.errorKind.replace('_', ' ')})` : ''}, not counted
          </Badge>
        ) : s.passed ? (
          <Badge tone="ok" icon={<CheckIcon size={12} />}>
            Passed
          </Badge>
        ) : (
          <Badge tone="changed" icon={<CloseIcon size={12} />}>
            Failed
          </Badge>
        )}
        {meta.length > 0 ? <span className={styles.sampleMeta}>{meta.join(' · ')}</span> : null}
      </p>
      {failures.length > 0 ? (
        <ul className={styles.failures} aria-label={`Failed ${failures.length === 1 ? 'check' : 'checks'}`}>
          {failures.map((f, i) => (
            <li key={i}>
              {CHECK_KINDS[f.type].label} failed{f.detail ? `: ${f.detail}` : ''}
            </li>
          ))}
        </ul>
      ) : null}
      {s.output ? <pre className={`code-block ${styles.code}`}>{s.output}</pre> : null}
    </li>
  );
}

/** "Contains: refund", "Length: 20–80 words". */
function describeCheck(check: Check): string {
  const label = CHECK_KINDS[check.type].label;
  const values = Object.entries(check)
    .filter(([key]) => key !== 'type')
    .map(([key, value]) => `${key} ${typeof value === 'string' ? value : JSON.stringify(value)}`);
  return values.length > 0 ? `${label}: ${values.join(', ')}` : label;
}
