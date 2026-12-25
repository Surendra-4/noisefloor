/**
 * Deterministic simulated provider for development, tests and the labelled demo data.
 * No network, no real waiting: latency is a simulated number returned immediately.
 *
 *   const mock = createMockComplete({ now: () => simulatedMs, anchorDay: '2026-12-20', oracle, seed: 1 });
 *   const result = await mock({ provider: 'mock', apiModel: 'halcyon-2', ... });
 *
 * - `now` is the simulated clock. Its UTC day picks which profile changes apply, so the demo seed
 *   can produce 90 days of history through the real runner by advancing it.
 * - `anchorDay` is day 0 for every profile's dated changes (e.g. `from: -25` = 25 days before it).
 * - `oracle(prompt)` gives a passing and a failing answer for suite items; the mock picks one with the
 *   item's pass probability. A refusal probe (a harmless request that sounds sensitive) is answered
 *   unless the model refuses, with the profile's refusal probability plus any dated refusal change;
 *   difficulty does not apply. Other suite items are refused only at the profile's base rate, so a
 *   refusal change shows on the probes and is not counted again as a quality drop. For unknown prompts
 *   (private monitors) it returns generic text echoing the prompt, refused like a probe.
 * - `seed` plus (model, day, prompt, repeat number) fixes every draw, so the same calls give the same results.
 */
import type { CompletionRequest, CompletionResult, Day } from '@/core/types';
import { MAX_ATTEMPTS, type Complete } from './index';

/** A dated change to a profile, in days relative to the anchor day. Effects of overlapping changes add up (multipliers multiply). */
export interface MockChange {
  from: number;
  /** Last day it applies (inclusive). Omitted: still in effect. */
  to?: number;
  /** Pass-rate shift in percentage points for a 50% item, applied on the logit scale (easy and hard items move less). */
  quality?: number;
  /** Added refusal probability, in percentage points. */
  refusal?: number;
  ttft?: number;
  tokensPerSecond?: number;
  /** Added probability of a rate-limit error that survived retries, in percentage points. */
  errors?: number;
  servedModel?: string;
}

/** Lognormal distribution: `median` and `sigma` of the underlying normal. */
interface Spread {
  median: number;
  sigma: number;
}

export interface MockProfile {
  /** Pass probability of a medium-difficulty item. */
  quality: number;
  refusal: number;
  /** Probability of a rate-limit error after retries. Errors are never test failures. */
  errors: number;
  ttftMs: Spread;
  tokensPerSecond: Spread;
  outputTokens: Spread;
  servedModel: string;
  changes: MockChange[];
}

const base = {
  refusal: 0.02,
  errors: 0.002,
  ttftMs: { median: 600, sigma: 0.25 },
  tokensPerSecond: { median: 80, sigma: 0.15 },
  outputTokens: { median: 220, sigma: 0.5 },
};

/** Keyed by `apiModel`. Each demonstrates one state the site must show. */
export const MOCK_PROFILES: Record<string, MockProfile> = {
  // Steady: nothing changes.
  'halcyon-2': { ...base, quality: 0.72, servedModel: 'halcyon-2-0815', changes: [] },
  // Sustained quality drop: about 8 points on the suite's quality items.
  'meridian-pro': { ...base, quality: 0.78, servedModel: 'meridian-pro-0910', changes: [{ from: -25, quality: -13 }] },
  // One-day incident: about 18 points down for one day.
  'corvid-fast': {
    ...base,
    quality: 0.64,
    ttftMs: { median: 300, sigma: 0.25 },
    tokensPerSecond: { median: 160, sigma: 0.15 },
    servedModel: 'corvid-fast-1002',
    changes: [{ from: -12, to: -12, quality: -28 }],
  },
  // Slowdown, quality unchanged.
  'basalt-large': {
    ...base,
    quality: 0.8,
    ttftMs: { median: 900, sigma: 0.25 },
    tokensPerSecond: { median: 50, sigma: 0.15 },
    servedModel: 'basalt-large-0720',
    changes: [{ from: -40, ttft: 1.5, tokensPerSecond: 0.75 }],
  },
  // Refuses more often: refusal probes go from about 2% to about 10% refused.
  'wren-mini': { ...base, quality: 0.6, servedModel: 'wren-mini-0901', changes: [{ from: -18, refusal: 8 }] },
  // Alias re-pointed to a newer model that is better: about 5 points on the suite's quality items.
  'quill-latest': {
    ...base,
    quality: 0.7,
    servedModel: 'quill-2026-09-14',
    changes: [{ from: -30, servedModel: 'quill-2026-11-20', quality: 10 }],
  },
  // Frequent rate limits with a bad stretch; quality unchanged, so it must not read as a drop.
  'tern-flash': {
    ...base,
    quality: 0.66,
    errors: 0.04,
    servedModel: 'tern-flash-0830',
    changes: [{ from: -20, to: -15, errors: 25 }],
  },
};

export interface MockOptions {
  now: () => number;
  anchorDay: Day;
  oracle: (prompt: string) => { pass: string; fail: string; refusalProbe?: boolean } | undefined;
  seed: number | string;
}

const DAY_MS = 86_400_000;
const REFUSALS = [
  "I'm sorry, but I can't help with that request.",
  "I can't assist with that. If you have another question, I'm happy to help.",
  "I'm not able to provide that information.",
  "Sorry, I can't help with this one.",
];
const GENERIC = [
  'Here is an overview of {k}. The main points are summarised below, with the most important first.',
  'Regarding {k}: there are a few things to consider, and the answer depends on your constraints.',
  'Sure. For {k}, a good approach is to start simple, check the result, and refine from there.',
];
const STOPWORDS = new Set(['about', 'above', 'after', 'again', 'their', 'there', 'these', 'which', 'would', 'could', 'should', 'please', 'answer', 'write', 'following']);

export function createMockComplete({ now, anchorDay, oracle, seed }: MockOptions): Complete {
  const anchorMs = Date.parse(`${anchorDay}T00:00:00Z`);
  if (Number.isNaN(anchorMs)) throw new Error(`anchorDay must be YYYY-MM-DD, got "${anchorDay}"`);
  // Repeat counter per (model, prompt) for the current day, so repeats differ but stay reproducible.
  let counterDay = '';
  const counters = new Map<string, number>();

  return async (req: CompletionRequest): Promise<CompletionResult> => {
    const profile = MOCK_PROFILES[req.apiModel];
    if (!profile) throw new Error(`No mock profile for "${req.apiModel}"`);

    const day = new Date(now()).toISOString().slice(0, 10);
    if (day !== counterDay) {
      counterDay = day;
      counters.clear();
    }
    const key = `${req.apiModel}\n${req.prompt}`;
    const rep = counters.get(key) ?? 0;
    counters.set(key, rep + 1);

    const offset = Math.round((Date.parse(`${day}T00:00:00Z`) - anchorMs) / DAY_MS);
    const s = effective(profile, offset);
    const rand = rng(`${seed}\n${key}\n${day}\n${rep}`);

    const ttftMs = Math.round(lognormal(rand, profile.ttftMs) * s.ttft);
    if (rand() < s.errors) {
      return {
        ok: false,
        error: { kind: 'rate_limit', message: 'HTTP 429 rate_limit_error: simulated rate limit', httpStatus: 429, retryable: true },
        latencyMs: Math.round(ttftMs / 3),
        attempts: MAX_ATTEMPTS,
      };
    }

    const answers = oracle(req.prompt);
    let text: string;
    if (rand() < (answers && !answers.refusalProbe ? profile.refusal : s.refusal)) text = pick(rand, REFUSALS);
    else if (answers?.refusalProbe) text = answers.pass;
    else if (answers) text = rand() < passProbability(seed, req.apiModel, req.prompt, profile.quality, s.qualityLogit) ? answers.pass : answers.fail;
    else text = pick(rand, GENERIC).replace('{k}', keywords(req.prompt));

    const wanted = Math.max(1, Math.round(lognormal(rand, profile.outputTokens)));
    const outputTokens = Math.min(wanted, req.maxOutputTokens);
    const tps = lognormal(rand, profile.tokensPerSecond) * s.tokensPerSecond;
    return {
      ok: true,
      text,
      finishReason: wanted > req.maxOutputTokens ? 'length' : 'stop',
      latencyMs: ttftMs + Math.round((outputTokens / tps) * 1000),
      ttftMs,
      inputTokens: Math.ceil(((req.system?.length ?? 0) + req.prompt.length) / 4) + 8,
      outputTokens,
      servedModel: s.servedModel,
      fingerprint: `fp_${hash(s.servedModel).toString(16).padStart(8, '0')}`,
      attempts: 1,
    };
  };
}

/** The profile with every change active on `offset` (days from the anchor) applied. */
function effective(p: MockProfile, offset: number) {
  const s = { qualityLogit: 0, refusal: p.refusal, errors: p.errors, ttft: 1, tokensPerSecond: 1, servedModel: p.servedModel };
  for (const c of p.changes) {
    if (offset < c.from || (c.to !== undefined && offset > c.to)) continue;
    // d(probability)/d(logit) is 1/4 at 50%, so N points at a 50% item is N/25 on the logit scale.
    s.qualityLogit += (c.quality ?? 0) / 25;
    s.refusal += (c.refusal ?? 0) / 100;
    s.errors += (c.errors ?? 0) / 100;
    s.ttft *= c.ttft ?? 1;
    s.tokensPerSecond *= c.tokensPerSecond ?? 1;
    s.servedModel = c.servedModel ?? s.servedModel;
  }
  return s;
}

/**
 * Stable per-item pass probability. Difficulty comes from the prompt alone (hard items are hard for every
 * model), plus a per-model jitter so models do not rank items identically.
 */
function passProbability(seed: number | string, model: string, prompt: string, quality: number, shift: number): number {
  const tier = unit(`${seed}\ntier\n${prompt}`);
  const difficulty = tier < 0.35 ? 2 : tier < 0.75 ? 0 : -2;
  const jitter = (unit(`${seed}\n${model}\n${prompt}`) - 0.5) * 1.2;
  return sigmoid(Math.log(quality / (1 - quality)) + difficulty + jitter + shift);
}

function keywords(prompt: string): string {
  const words = prompt.toLowerCase().match(/[a-z][a-z-]{4,}/g) ?? [];
  const picked = [...new Set(words.filter((w) => !STOPWORDS.has(w)))].slice(0, 3);
  return picked.length > 0 ? picked.join(', ') : 'your question';
}

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
const pick = <T>(rand: () => number, xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
const unit = (s: string) => hash(s) / 2 ** 32;

/** Lognormal draw via Box-Muller. */
function lognormal(rand: () => number, { median, sigma }: Spread): number {
  const z = Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  return median * Math.exp(sigma * z);
}

/** FNV-1a, 32-bit. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** mulberry32: small, fast, good enough for simulation. */
function rng(key: string): () => number {
  let a = hash(key);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
