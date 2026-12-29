import { site } from '@/config/site';
import type { Day } from '@/core/types';
import type { LatestItemOutcomes, LatestRunTime } from '@/db/queries';
import type { ChangeSummary, SiteSummary } from '@/db/read-models';
import { Callout } from '../Callout';
import { Board } from './Board';
import { MethodSection, type MethodExample } from './MethodSection';
import { MonitorsClose } from './MonitorsClose';
import { RecordSection } from './RecordSection';
import styles from './HomeView.module.css';

export interface HomeViewProps {
  summary: SiteSummary;
  /** Per model id, the latest per-question record for the results table. */
  outcomes?: ReadonlyMap<string, LatestItemOutcomes>;
  /** When the latest run day's runs finished (`getLatestRunTime`), for the results line. */
  runTime?: LatestRunTime | null;
  /** The current UTC day; the headline says "today" only of this day. */
  today?: Day;
  /** Latest flagged changes, newest first. */
  changes: ChangeSummary[];
  example: MethodExample | null;
  falseAlarmsPerYear: number;
}

/** The home page body, from data. The route file loads the data; this only lays it out. */
export function HomeView({ summary, outcomes, runTime, today, changes, example, falseAlarmsPerYear }: HomeViewProps) {
  return (
    <>
      <Board summary={summary} outcomes={outcomes} runTime={runTime} today={today} />
      <MethodSection suite={summary.suite} falseAlarmsPerYear={falseAlarmsPerYear} example={example} />
      <RecordSection changes={changes} />

      <div className={`page section ${styles.limits}`} data-scale="display">
        <Callout variant="notice" title={`What ${site.name} cannot see`} as="section">
          <ul className={styles.limitList}>
            <li>
              <strong>Chat apps.</strong> It measures model APIs. Changes made inside consumer apps such as ChatGPT,
              like a new system prompt, routing or default settings, do not show up here.
            </li>
            <li>
              <strong>Tests a model has learned.</strong> The public questions are fixed, so future models may be
              trained on them. A score can rise on familiar tests without the model getting better at your work.
              Private monitors run your own prompts instead.
            </li>
            <li>
              <strong>Small changes, quickly.</strong> A small drop takes days of data to tell apart from noise. Once
              a model has finished calibrating, its page states the smallest change it can detect and how long that
              takes.
            </li>
          </ul>
        </Callout>
      </div>

      <MonitorsClose />
    </>
  );
}
