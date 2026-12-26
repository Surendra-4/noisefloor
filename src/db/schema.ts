import { sql } from 'drizzle-orm';
import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/**
 * SQLite (libSQL) schema. Conventions:
 * - timestamps are integer milliseconds (`timestamp_ms`), days are 'YYYY-MM-DD' text in UTC
 * - ids are random UUIDs unless a natural key is stated
 * - JSON is stored as text with `mode: 'json'`
 */

const createdAt = () => integer('created_at', { mode: 'timestamp_ms' }).notNull();

// ───────────────────────────── Public tracking ─────────────────────────────

/** Mirror of `src/config/models.ts`, synced before each run. */
export const models = sqliteTable('models', {
  /** `${provider}/${slug}`, e.g. "openai/gpt-5.5". */
  id: text('id').primaryKey(),
  provider: text('provider').notNull(),
  apiModel: text('api_model').notNull(),
  name: text('name').notNull(),
  vendor: text('vendor').notNull(),
  pinned: integer('pinned', { mode: 'boolean' }).notNull(),
  simulated: integer('simulated', { mode: 'boolean' }).notNull().default(false),
  /** False once a model is dropped from the config; its history stays visible. */
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  createdAt: createdAt(),
});

/** One run per (model, day, suite version). Re-running the same day tops up missing samples. */
export const runs = sqliteTable(
  'runs',
  {
    id: text('id').primaryKey(),
    modelId: text('model_id').notNull().references(() => models.id),
    suiteVersion: text('suite_version').notNull(),
    day: text('day').notNull(),
    trigger: text('trigger', { enum: ['schedule', 'manual', 'demo'] }).notNull(),
    status: text('status', { enum: ['running', 'complete', 'failed'] }).notNull(),
    plannedSamples: integer('planned_samples').notNull(),
    /** Git commit of the harness that produced the run. */
    harnessRef: text('harness_ref'),
    startedAt: integer('started_at', { mode: 'timestamp_ms' }).notNull(),
    finishedAt: integer('finished_at', { mode: 'timestamp_ms' }),
  },
  (t) => [uniqueIndex('runs_model_day_suite').on(t.modelId, t.day, t.suiteVersion)],
);

/** One API call. `ok = false` rows are provider errors and never count as test failures. */
export const samples = sqliteTable(
  'samples',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    runId: text('run_id').notNull().references(() => runs.id),
    modelId: text('model_id').notNull(),
    suiteVersion: text('suite_version').notNull(),
    day: text('day').notNull(),
    itemId: text('item_id').notNull(),
    category: text('category').notNull(),
    rep: integer('rep').notNull(),
    ok: integer('ok', { mode: 'boolean' }).notNull(),
    /** Null when the call errored. */
    passed: integer('passed', { mode: 'boolean' }),
    refused: integer('refused', { mode: 'boolean' }),
    errorKind: text('error_kind'),
    latencyMs: integer('latency_ms'),
    ttftMs: integer('ttft_ms'),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    costUsd: real('cost_usd'),
    servedModel: text('served_model'),
    fingerprint: text('fingerprint'),
    /** Response text, truncated. Kept so every score can be audited. */
    output: text('output'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('samples_run_item_rep').on(t.runId, t.itemId, t.rep),
    index('samples_model_day').on(t.modelId, t.day),
  ],
);

/** Output of the detector: one row per (model, suite version, metric, day). Rebuilt idempotently. */
export const dailyMetrics = sqliteTable(
  'daily_metrics',
  {
    modelId: text('model_id').notNull().references(() => models.id),
    suiteVersion: text('suite_version').notNull(),
    /** "quality", "quality.<category>", "refusal", "ttft", "tps", "output_tokens", "cost", "error_rate". */
    metric: text('metric').notNull(),
    day: text('day').notNull(),
    value: real('value').notNull(),
    ciLow: real('ci_low'),
    ciHigh: real('ci_high'),
    /** Valid samples behind the value. */
    n: integer('n').notNull(),
    /** Baseline level the day was compared against; null while calibrating. */
    baseline: real('baseline'),
    /** Standardised deviation from baseline after the overdispersion adjustment. */
    z: real('z'),
    cusumHi: real('cusum_hi'),
    cusumLo: real('cusum_lo'),
    state: text('state', { enum: ['calibrating', 'stable', 'watching', 'alarm', 'insufficient'] }).notNull(),
    anomaly: integer('anomaly', { mode: 'boolean' }).notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.modelId, t.suiteVersion, t.metric, t.day] })],
);

/** A flagged change. Ids are deterministic so a rebuild never duplicates or renames an event. */
export const changeEvents = sqliteTable(
  'change_events',
  {
    /** URL slug, e.g. "openai-gpt-5.5-quality-shift-2026-12-03". */
    id: text('id').primaryKey(),
    modelId: text('model_id').notNull().references(() => models.id),
    suiteVersion: text('suite_version').notNull(),
    metric: text('metric').notNull(),
    /** shift: sustained change (CUSUM). anomaly: one unusual day. alias: the alias now serves a different model. */
    kind: text('kind', { enum: ['shift', 'anomaly', 'alias'] }).notNull(),
    direction: text('direction', { enum: ['up', 'down'] }),
    /** Estimated first day of the change. */
    onsetDay: text('onset_day').notNull(),
    detectedDay: text('detected_day').notNull(),
    before: real('before'),
    after: real('after'),
    delta: real('delta'),
    ciLow: real('ci_low'),
    ciHigh: real('ci_high'),
    pValue: real('p_value'),
    z: real('z'),
    nBefore: integer('n_before'),
    nAfter: integer('n_after'),
    /** Kind-specific evidence: top moving test items, served-model ids before and after, and so on. */
    detail: text('detail', { mode: 'json' }).$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [index('change_events_model').on(t.modelId, t.detectedDay), index('change_events_day').on(t.detectedDay)],
);

// ───────────────────────────── Accounts ─────────────────────────────

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  /** Lower-cased. */
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  emailVerifiedAt: integer('email_verified_at', { mode: 'timestamp_ms' }),
  createdAt: createdAt(),
});

export const sessions = sqliteTable(
  'sessions',
  {
    /** SHA-256 hex of the cookie token; the token itself is never stored. */
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('sessions_user').on(t.userId)],
);

/** Single-use links for email verification and password reset. */
export const emailTokens = sqliteTable('email_tokens', {
  /** SHA-256 hex of the emailed token. */
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  purpose: text('purpose', { enum: ['verify', 'reset'] }).notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
  usedAt: integer('used_at', { mode: 'timestamp_ms' }),
});

/** Fixed-window counters, e.g. key "login:ip:203.0.113.7". */
export const rateLimits = sqliteTable('rate_limits', {
  key: text('key').primaryKey(),
  windowStart: integer('window_start', { mode: 'timestamp_ms' }).notNull(),
  count: integer('count').notNull(),
});

/** A user's provider API key, encrypted with AES-256-GCM under ENCRYPTION_KEY. */
export const providerKeys = sqliteTable(
  'provider_keys',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    label: text('label').notNull(),
    /** base64(iv | authTag | ciphertext). */
    ciphertext: text('ciphertext').notNull(),
    last4: text('last4').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('provider_keys_user').on(t.userId)],
);

/** Where a user's alerts go. Channels apply to all of the user's monitors. */
export const alertChannels = sqliteTable(
  'alert_channels',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    /** email: the account's verified address. slack: an incoming-webhook URL. webhook: any public HTTPS URL. */
    kind: text('kind', { enum: ['email', 'slack', 'webhook'] }).notNull(),
    /** The URL for slack and webhook, encrypted like `providerKeys.ciphertext` because it works as a password; empty for email. */
    target: text('target').notNull(),
    label: text('label').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('alert_channels_user').on(t.userId)],
);

// ───────────────────────────── Private monitors ─────────────────────────────

export const monitors = sqliteTable(
  'monitors',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    provider: text('provider').notNull(),
    apiModel: text('api_model').notNull(),
    keyId: text('key_id').notNull().references(() => providerKeys.id),
    system: text('system'),
    maxOutputTokens: integer('max_output_tokens').notNull(),
    samplesPerPrompt: integer('samples_per_prompt').notNull(),
    schedule: text('schedule', { enum: ['hourly', 'daily', 'manual'] }).notNull(),
    sensitivity: text('sensitivity', { enum: ['low', 'medium', 'high'] }).notNull().default('medium'),
    status: text('status', { enum: ['active', 'paused'] }).notNull().default('active'),
    /** When the worker should next run it; null for manual or paused monitors. */
    nextRunAt: integer('next_run_at', { mode: 'timestamp_ms' }),
    lastRunAt: integer('last_run_at', { mode: 'timestamp_ms' }),
    /**
     * Runs started before this are left out of change detection: set when the model, provider,
     * system prompt or output cap changes, or when the user accepts the current behaviour as normal.
     */
    baselineResetAt: integer('baseline_reset_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('monitors_user').on(t.userId), index('monitors_due').on(t.status, t.nextRunAt)],
);

/**
 * A prompt and its checks. Rows are immutable: editing a prompt archives the row and
 * inserts a new one, so results for different wordings are never mixed.
 */
export const monitorPrompts = sqliteTable(
  'monitor_prompts',
  {
    id: text('id').primaryKey(),
    monitorId: text('monitor_id').notNull().references(() => monitors.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    name: text('name').notNull(),
    prompt: text('prompt').notNull(),
    /** Array of `Check` (see `src/core/suite/checks.ts`). */
    checks: text('checks', { mode: 'json' }).$type<unknown[]>().notNull(),
    archivedAt: integer('archived_at', { mode: 'timestamp_ms' }),
    createdAt: createdAt(),
  },
  (t) => [index('monitor_prompts_monitor').on(t.monitorId)],
);

/** One execution of a monitor. Each run is one period for the change detector. */
export const monitorRuns = sqliteTable(
  'monitor_runs',
  {
    id: text('id').primaryKey(),
    monitorId: text('monitor_id').notNull().references(() => monitors.id, { onDelete: 'cascade' }),
    trigger: text('trigger', { enum: ['schedule', 'manual'] }).notNull(),
    status: text('status', { enum: ['running', 'complete', 'failed'] }).notNull(),
    /** Why the run failed (bad key, provider outage); shown to the user. */
    error: text('error'),
    startedAt: integer('started_at', { mode: 'timestamp_ms' }).notNull(),
    finishedAt: integer('finished_at', { mode: 'timestamp_ms' }),
    // Detector output for this run, filled when the run completes.
    passRate: real('pass_rate'),
    ciLow: real('ci_low'),
    ciHigh: real('ci_high'),
    n: integer('n'),
    baseline: real('baseline'),
    z: real('z'),
    cusumHi: real('cusum_hi'),
    cusumLo: real('cusum_lo'),
    state: text('state', { enum: ['calibrating', 'stable', 'watching', 'alarm', 'insufficient'] }),
    anomaly: integer('anomaly', { mode: 'boolean' }),
    /**
     * What the detector reads for this run, kept so old sample rows can be pruned without changing
     * detection: planned and valid samples, and valid samples (n) and passes (k) per prompt id.
     */
    counts: text('counts', { mode: 'json' }).$type<{ planned: number; valid: number; items: Record<string, { n: number; k: number }> }>(),
    /** The served-model id most valid samples reported; null when the provider reports none. */
    servedModel: text('served_model'),
  },
  (t) => [
    index('monitor_runs_monitor').on(t.monitorId, t.startedAt),
    // At most one run in progress per monitor, so a manual run and the worker cannot overlap.
    uniqueIndex('monitor_runs_one_running').on(t.monitorId).where(sql`status = 'running'`),
  ],
);

export const monitorSamples = sqliteTable(
  'monitor_samples',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    runId: text('run_id').notNull().references(() => monitorRuns.id, { onDelete: 'cascade' }),
    monitorId: text('monitor_id').notNull(),
    promptId: text('prompt_id').notNull(),
    rep: integer('rep').notNull(),
    ok: integer('ok', { mode: 'boolean' }).notNull(),
    passed: integer('passed', { mode: 'boolean' }),
    refused: integer('refused', { mode: 'boolean' }),
    errorKind: text('error_kind'),
    latencyMs: integer('latency_ms'),
    ttftMs: integer('ttft_ms'),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    servedModel: text('served_model'),
    output: text('output'),
    /** Per-check outcomes, so the user can see which assertion failed. */
    checkResults: text('check_results', { mode: 'json' }).$type<unknown[]>(),
    createdAt: createdAt(),
  },
  (t) => [index('monitor_samples_run').on(t.runId), index('monitor_samples_monitor').on(t.monitorId, t.promptId)],
);

/** Something worth telling the user about: a detected change, or a run that could not complete. */
export const monitorEvents = sqliteTable(
  'monitor_events',
  {
    id: text('id').primaryKey(),
    monitorId: text('monitor_id').notNull().references(() => monitors.id, { onDelete: 'cascade' }),
    runId: text('run_id').notNull().references(() => monitorRuns.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ['shift', 'anomaly', 'served_model', 'run_failed'] }).notNull(),
    direction: text('direction', { enum: ['up', 'down'] }),
    before: real('before'),
    after: real('after'),
    delta: real('delta'),
    ciLow: real('ci_low'),
    ciHigh: real('ci_high'),
    pValue: real('p_value'),
    detail: text('detail', { mode: 'json' }).$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [index('monitor_events_monitor').on(t.monitorId, t.createdAt), uniqueIndex('monitor_events_run_kind').on(t.runId, t.kind)],
);

export const alertDeliveries = sqliteTable(
  'alert_deliveries',
  {
    id: text('id').primaryKey(),
    eventId: text('event_id').notNull().references(() => monitorEvents.id, { onDelete: 'cascade' }),
    channelId: text('channel_id').notNull().references(() => alertChannels.id, { onDelete: 'cascade' }),
    status: text('status', { enum: ['sent', 'failed'] }).notNull(),
    error: text('error'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('alert_deliveries_event_channel').on(t.eventId, t.channelId)],
);

// ───────────────────────────── Operations ─────────────────────────────

/** Errors in the site and its jobs, one row per distinct error, with nothing about who met it (see `src/server/ops/errors.ts`). */
export const errorEvents = sqliteTable('error_events', {
  /** SHA-256 hex over kind, source and summary. */
  fingerprint: text('fingerprint').primaryKey(),
  kind: text('kind', { enum: ['server', 'client', 'job'] }).notNull(),
  /** Route pattern or kind of email (server), page path (client) or script name (job). */
  source: text('source').notNull(),
  /**
   * server and job: fixed text, an error's name and place, or the database driver's message. client: the
   * browser's own `name: message`, up to 200 characters with email addresses removed. That is free text:
   * it can quote what a visitor typed, and anyone can post it.
   */
  summary: text('summary').notNull(),
  /** Next.js's digest of the latest occurrence: the reference the error page shows the visitor. */
  digest: text('digest'),
  count: integer('count').notNull(),
  firstSeenAt: integer('first_seen_at', { mode: 'timestamp_ms' }).notNull(),
  lastSeenAt: integer('last_seen_at', { mode: 'timestamp_ms' }).notNull(),
  /** When a notification to the owner last fell due, whether or not a webhook is set. */
  lastNotifiedAt: integer('last_notified_at', { mode: 'timestamp_ms' }),
});
