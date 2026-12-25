import Link from 'next/link';
import { detectConfig } from '@/config/monitoring';
import { site } from '@/config/site';
import { CORE_SUITE } from '@/core/suite';
import type { Day } from '@/core/types';
import type { LatestItemOutcomes, LatestRunTime } from '@/db/queries';
import type { ModelSummary, SiteSummary } from '@/db/read-models';
import { StateShape } from '../Badge';
import { LinkButton } from '../Button';
import { CalibrationProgress } from '../CalibrationProgress';
import { EmptyState } from '../EmptyState';
import { formatCount, formatDay, formatPlural, formatTime } from '../format';
import { BellIcon, SearchIcon } from '../icons';
import { ModelsTable, ModelsTableHead, presentMarks } from '../models/ModelsTable';
import styles from './Board.module.css';

export interface BoardProps {
  summary: SiteSummary;
  /** Per model id, the latest per-question record (`getLatestItemOutcomes`). Omitted: every row reads "No reading yet". */
  outcomes?: ReadonlyMap<string, LatestItemOutcomes>;
  /** When the latest run day's runs finished (`getLatestRunTime`). Omitted: the results line gives no time. */
  runTime?: LatestRunTime | null;
  /** The current UTC day. Omitted: dates are always written out, never "today". */
  today?: Day;
}

/**
 * The home page's first screen: the computed headline, what Noisefloor does, the way in (search and
 * private monitors), then today's results with one record line per tracked model, in the same table
 * as the models page.
 */
export function Board({ summary, outcomes, runTime, today }: BoardProps) {
  const headline = boardHeadline(summary, today);
  const active = summary.models.filter((m) => m.active);
  const isToday = summary.lastRunDay !== null && summary.lastRunDay === today;
  const rows = sortForResults(active, outcomes);
  // Only a time recorded for the day the table shows.
  const run = runTime && runTime.day === summary.lastRunDay ? runTime : null;
  const n = CORE_SUITE.items.length;
  const title = isToday ? 'Today’s results' : 'Latest results';

  return (
    <>
      <section className={`page ${styles.hero}`} aria-labelledby="home-title">
        <h1 id="home-title" className={styles.headline}>
          {headline.sentence}
        </h1>
        <p className={styles.lede}>{lede(active.length, summary.suite.items)}</p>
        {headline.note ? <p className={styles.note}>{headline.note}</p> : <CalibrationLine models={active} today={today} />}
        <div className={styles.actions}>
          <SearchForm models={active} />
          <LinkButton href="/signup" variant="secondary" size="lg" icon={<BellIcon size={18} />} iconPosition="start" className={styles.watch}>
            Watch your own prompts
          </LinkButton>
        </div>
      </section>

      <section className={`page ${styles.results}`} aria-labelledby="results-title">
        <ModelsTableHead marks={active.length > 0 ? presentMarks(rows, outcomes) : null}>
          <div>
            <h2 id="results-title" className={`section-title ${styles.resultsTitle}`} data-scale="display">
              {title}
            </h2>
            <p className={styles.meta}>
              <span className={styles.metaPart}>{summary.lastRunDay ? formatDay(summary.lastRunDay) : 'No completed run yet'}</span>
              {run?.running ? (
                <>
                  <MetaSeparator />
                  <span className={styles.metaPart}>run in progress</span>
                </>
              ) : run?.finishedAt ? (
                <>
                  <MetaSeparator />
                  <span className={styles.metaPart}>
                    run finished <time dateTime={run.finishedAt}>{formatTime(run.finishedAt)}</time>
                  </span>
                </>
              ) : null}
              <MetaSeparator />
              <span className={styles.metaPart}>{formatPlural(active.length, 'model')}</span>
            </p>
          </div>
        </ModelsTableHead>

        {active.length > 0 ? (
          <ModelsTable
            variant="results"
            models={rows}
            records={outcomes}
            latestDay={summary.lastRunDay}
            reps={summary.suite.repsPerItem}
            caption={`${title}: one record line per model across ${isToday ? 'today’s' : 'the day’s'} ${formatCount(n)} questions`}
            questionsLabel={`${isToday ? 'Today’s' : 'The day’s'} ${formatCount(n)} questions`}
          />
        ) : (
          <EmptyState title="No tracked models yet">
            Each tracked model gets a row here after its first daily run, with that day&rsquo;s record line and its state.
          </EmptyState>
        )}
      </section>
    </>
  );
}

function lede(models: number, items: number): string {
  const apis = models > 0 ? formatPlural(models, 'AI model API') : 'AI model APIs';
  const questions = items > 0 ? formatPlural(items, 'question') : 'questions';
  return `Every day ${site.name} asks ${apis} the same ${questions}, and flags a model only when its answers change more than its normal day-to-day variation.`;
}

/** Shown while every tracked model with data is still calibrating: no change can be flagged yet. */
function CalibrationLine({ models, today }: { models: ModelSummary[]; today?: Day }) {
  const needed = detectConfig.minBaselineRate;
  const measured = models.filter((m) => m.lastDay !== null);
  // Fewer tracked days than calibration needs means still calibrating, even when the latest day
  // had too few valid answers to be scored (that day's status reads as stable).
  const calibrating = (m: ModelSummary) => m.status === 'calibrating' || (m.status === 'stable' && m.qualityTrace.length < needed);
  if (measured.length === 0 || !measured.every(calibrating)) return null;
  const day = Math.min(needed, Math.max(1, ...measured.map((m) => m.qualityTrace.length)));
  const began = measured.reduce<Day | null>((first, m) => (m.firstDay !== null && (first === null || m.firstDay < first) ? m.firstDay : first), null);

  return (
    <p className={styles.calibration}>
      <span className={styles.calibrationState}>
        <StateShape shape="half" />
        Detector calibrating
      </span>
      <CalibrationProgress done={day} total={needed} />
      {/* The link runs on after the sentence, so on a phone the note takes two lines, not three. */}
      <span className={styles.began} data-sentence={began ? '' : undefined}>
        {began ? <>Tracking began {began === today ? 'today' : formatDay(began)}, so no change can be flagged yet. </> : null}
        <Link href="/methodology">How it works</Link>
      </span>
    </p>
  );
}

/** GET /models?q=…: the models page filters by name, maker, provider and API id. */
function SearchForm({ models }: { models: ModelSummary[] }) {
  const example = exampleName(models);
  return (
    <form className={styles.search} role="search" action="/models" method="get">
      <label className="visually-hidden" htmlFor="home-search">
        Find your model
      </label>
      <SearchIcon size={18} className={styles.searchIcon} />
      <input
        id="home-search"
        className={styles.searchInput}
        name="q"
        type="search"
        autoComplete="off"
        enterKeyHint="search"
        placeholder={example ? `Find your model, e.g. ${example}` : 'Find your model'}
      />
      <button type="submit" className={styles.searchButton}>
        Search
      </button>
    </form>
  );
}

/** The shortest name of a tracked model, as the search placeholder's example. */
function exampleName(models: ModelSummary[]): string | null {
  const [first] = [...models].sort((a, b) => Number(a.simulated) - Number(b.simulated) || a.name.length - b.name.length || a.name.localeCompare(b.name));
  return first?.name ?? null;
}

/**
 * Changed first (the most recent change first, so a change detected today leads), then Watching,
 * then the rest by name; models without a reading last.
 */
export function sortForResults(models: readonly ModelSummary[], outcomes?: ReadonlyMap<string, LatestItemOutcomes>): ModelSummary[] {
  const rank = (m: ModelSummary) => {
    if (m.lastDay === null || !outcomes?.get(m.id)?.outcomes) return 3;
    return m.status === 'changed' ? 0 : m.status === 'watching' ? 1 : 2;
  };
  const detected = (m: ModelSummary) => (m.status === 'changed' ? (m.lastChange?.detectedDay ?? '') : '');
  return [...models].sort((a, b) => rank(a) - rank(b) || detected(b).localeCompare(detected(a)) || a.name.localeCompare(b.name));
}

/** " · " between the results line's parts (a wrapped line ends with the dot); a comma for screen readers. */
function MetaSeparator() {
  return (
    <>
      <span aria-hidden="true">{'\u00a0· '}</span>
      <span className="visually-hidden">, </span>
    </>
  );
}

interface Headline {
  /** Models with a behaviour change detected on the last run day; null before the first completed run. */
  value: number | null;
  spokenValue: string;
  /** The page's h1. */
  sentence: string;
  /** A second line, only before the first completed run. */
  note?: string;
}

/**
 * The home page's headline, computed from the data and never invented. "today" is used only when
 * the last run day is `today` (the current UTC day); without `today` the date is written out.
 */
export function boardHeadline(summary: SiteSummary, today?: Day): Headline {
  const day = summary.lastRunDay;
  if (day === null) {
    return {
      value: null,
      spokenValue: '',
      sentence: 'Has your AI model changed?',
      note: 'First readings are posted after the first daily run.',
    };
  }
  const changed = new Set(summary.models.filter((m) => m.lastChange?.detectedDay === day).map((m) => m.id)).size;
  const when = day === today ? 'today' : `on ${formatDay(day)}`;
  return {
    value: changed,
    spokenValue: String(changed),
    sentence: changed === 0 ? `No changes flagged ${when}` : `${formatPlural(changed, 'model')} changed ${when}`,
  };
}
