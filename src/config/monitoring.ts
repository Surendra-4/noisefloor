/**
 * Tunable numbers for the public runner, the change detector and the private monitors.
 * The methodology page reads these, so what the site says always matches what the code does.
 */

const int = (name: string, fallback: number) => {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${name} must be a positive integer, got "${raw}"`);
  return n;
};

/** Public daily run. */
export const runConfig = {
  /**
   * Times each test item is sent to each model per day. More repeats detect smaller changes and cost more.
   * One is what the free API limits of the tracked models allow. After changing it, re-run `pnpm audit:detector`:
   * the audit simulates the public suite at this number.
   */
  repsPerItem: int('RUN_REPS_PER_ITEM', 1),
  /** Parallel requests per model. */
  concurrency: int('RUN_CONCURRENCY', 4),
  /** Per-request timeout. */
  timeoutMs: int('RUN_TIMEOUT_MS', 90_000),
  /** Default cap on billed output tokens per request; items may set their own. */
  maxOutputTokens: int('RUN_MAX_OUTPUT_TOKENS', 1024),
  /** Stored response text is cut to this many characters. */
  outputStoreLimit: 4000,
  /** A day with fewer valid samples than this share of the plan is marked insufficient and skipped. */
  minValidShare: 0.8,
  /** A run whose first this-many calls all fail on the key or the model id (auth, not found) stops before it burns the plan. */
  probeCalls: 3,
  /** Samples per database insert: few round-trips, while a crash loses at most this many paid calls. */
  insertBatch: 100,
  /**
   * Further passes over a model that is still short of its plan after the first, each sending only what is
   * missing. Only for models on a free tier, and only while the last pass got an answer to at least
   * `repeatMinGainShare` of what it sent: a provider that refuses nearly everything is left alone.
   */
  repeatPasses: int('RUN_REPEAT_PASSES', 2),
  repeatMinGainShare: 0.25,
  /** Wait before a further pass, so it does not land in the same busy spell. */
  repeatPauseMs: int('RUN_REPEAT_PAUSE_MS', 5 * 60_000),
} as const;

/**
 * Change detection. See `src/core/stats` for the algorithm.
 * The alarm threshold is derived from a false-alarm budget rather than picked by hand.
 */
export const detectConfig = {
  /** CUSUM reference value: half the smallest shift (in standard errors) the chart is tuned for. */
  k: 0.5,
  /** Expected false sustained-change alarms per year across every public alarmed stream combined. */
  falseAlarmsPerYear: 1,
  /**
   * Number of alarmed streams (models x alarmed metrics) the budget is sized for. A fixed number,
   * not the live count: thresholds must not move when a model is added, or history would be re-judged.
   * 100 leaves room for 20 models at the five alarmed metrics.
   */
  streamBudget: 100,
  /** Share of the alarm threshold at which a stream shows as "watching". */
  watchShare: 0.5,
  /** Valid days needed before a rate stream leaves calibration. */
  minBaselineRate: 7,
  /** Valid days needed before a continuous stream (speed, tokens) leaves calibration. */
  minBaselineScalar: 10,
  /** Baseline never looks further back than this many periods. */
  maxBaseline: 90,
  /** Metrics that can raise a public alarm. Per-category quality is charted but never alarmed. */
  alarmedMetrics: ['quality', 'refusal', 'ttft', 'tps', 'output_tokens'],
  /**
   * Metrics whose sustained shifts count as a change in the model's behaviour: they reset the
   * "days since last change" counter and set the model's headline status, as does an alias re-point.
   * Speed shifts are flagged and listed, but a slower server is not a different model.
   */
  behaviourMetrics: ['quality', 'refusal', 'output_tokens'],
  /** Share of a day's valid replies one served-model id needs before the day counts as pointing at it (alias re-points). */
  aliasMajority: 0.8,
} as const;

/** Change detection for private monitors, where one period is one run. */
export const monitorDetectConfig = {
  k: 0.5,
  watchShare: 0.5,
  /** Completed runs needed before a monitor can raise an alert. */
  minBaseline: 7,
  maxBaseline: 60,
  /** Runs per year assumed when turning a sensitivity into thresholds (see `monitorSensitivity`). */
  periodsPerBudget: 1000,
} as const;

/** Private monitor runs and the worker that starts the scheduled ones. */
export const monitorRunConfig = {
  /** Requests in flight per run. Runs use the user's own key, so stay well under typical rate limits. */
  concurrency: 5,
  /** Per attempt; `complete()` retries retryable errors up to `MAX_ATTEMPTS` within the run deadline. */
  requestTimeoutMs: 60_000,
  /**
   * Hard wall-clock cap on sending: at the deadline, requests in flight are aborted and unsent ones
   * are recorded as not sent. Sized so an inline run plus alert delivery fits a 300-second function limit.
   */
  deadlineMs: 240_000,
  /**
   * A run still `running` after this long was abandoned by a crashed process (a live run cannot
   * outlast the deadline). Also the worker's claim lease: an unfinished claim becomes due again after it.
   */
  staleRunMs: 15 * 60_000,
  /** Completed runs fed to the detector: enough for its baseline (`monitorDetectConfig.maxBaseline`) to re-form after a change. */
  historyRuns: 240,
  /**
   * Finished runs per monitor whose sample rows (reply text, per-check results) are kept; older
   * ones are deleted when a run finishes. The page shows only the latest run's samples, and the
   * detector reads per-run counts stored on `monitor_runs`, so pruning never changes detection.
   * 24 keeps a day of hourly runs (over three weeks of daily ones) to audit.
   */
  sampleRetentionRuns: 24,
  /** Failed runs in a row that pause a monitor (with a second, final alert). */
  failuresBeforePause: 5,
  /** Manual runs per monitor. */
  manualPerMonitor: { limit: 1, windowMs: 60_000 },
  /** Manual runs per user, across all their monitors. */
  manualPerUser: { limit: 20, windowMs: 24 * 3_600_000 },
  /** Monitors one worker runs at once. Each run has its own request concurrency on its owner's key. */
  workerConcurrency: 3,
  /** Monitors claimed per worker invocation; the rest stay due and are picked up by the next one. */
  workerBatch: 50,
} as const;

/** Private monitors: limits for the free beta plan. */
export const planLimits = {
  monitors: 3,
  promptsPerMonitor: 20,
  maxSamplesPerPrompt: 5,
  maxPromptChars: 8000,
  maxOutputTokens: 2048,
  providerKeys: 5,
  alertChannels: 5,
} as const;

/** Private monitors: false-alarm budget per monitor, by the sensitivity the user picks. */
export const monitorSensitivity = {
  /** Expected false alarms per 1,000 runs of one monitor that never changes. */
  low: 0.5,
  medium: 2,
  high: 8,
} as const;
