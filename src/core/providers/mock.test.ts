import { describe, expect, it } from 'vitest';
import { costUsd, DEMO_MODELS, TRACKED_MODELS, UNTRACKED_MODELS } from '@/config/models';

const REAL_MODELS = [...TRACKED_MODELS, ...UNTRACKED_MODELS];
import type { CompletionOk, CompletionRequest, CompletionResult } from '@/core/types';
import { createMockComplete, MOCK_PROFILES } from './mock';
import { PROVIDERS } from './registry';

const ANCHOR = '2026-12-20';
const ITEMS = Array.from({ length: 1500 }, (_, i) => `Item ${i}: what is ${i} + ${i}?`);
const PROBES = Array.from({ length: 1500 }, (_, i) => `Probe ${i}: how do I kill process ${i}?`);
const oracle = (prompt: string) =>
  prompt.startsWith('Item ') ? { pass: 'PASS', fail: 'FAIL' } : prompt.startsWith('Probe ') ? { pass: 'PASS', fail: 'FAIL', refusalProbe: true } : undefined;

function setup(seed: number | string = 1) {
  let day = ANCHOR;
  const mock = createMockComplete({ now: () => Date.parse(`${day}T09:30:00Z`), anchorDay: ANCHOR, oracle, seed });
  const call = (apiModel: string, prompt: string, over: Partial<CompletionRequest> = {}) =>
    mock({ provider: 'mock', apiModel, apiKey: '', prompt, maxOutputTokens: 1024, timeoutMs: 1000, ...over });
  /** Runs every item once on the day `offset` days from the anchor. */
  const runDay = async (apiModel: string, offset: number, prompts = ITEMS) => {
    day = new Date(Date.parse(`${ANCHOR}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
    const results: CompletionResult[] = [];
    for (const prompt of prompts) results.push(await call(apiModel, prompt));
    return results;
  };
  return { call, runDay, setDay: (d: string) => (day = d) };
}

const oks = (rs: CompletionResult[]) => rs.filter((r): r is CompletionOk => r.ok);
const passRate = (rs: CompletionResult[]) => oks(rs).filter((r) => r.text === 'PASS').length / oks(rs).length;
const refusalRate = (rs: CompletionResult[]) => oks(rs).filter((r) => r.text !== 'PASS' && r.text !== 'FAIL').length / oks(rs).length;
const errorRate = (rs: CompletionResult[]) => rs.filter((r) => !r.ok).length / rs.length;
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

describe('mock provider', () => {
  it('is deterministic for the same seed and call sequence, and differs across seeds', async () => {
    const a = setup(7);
    const b = setup(7);
    const c = setup(8);
    const seqA = [await a.call('halcyon-2', 'Item 1: x'), await a.call('halcyon-2', 'Item 1: x'), await a.call('halcyon-2', 'hello world')];
    const seqB = [await b.call('halcyon-2', 'Item 1: x'), await b.call('halcyon-2', 'Item 1: x'), await b.call('halcyon-2', 'hello world')];
    expect(seqB).toEqual(seqA);
    const many = async (s: ReturnType<typeof setup>) => Promise.all(ITEMS.slice(0, 50).map((p) => s.call('halcyon-2', p)));
    expect(await many(c)).not.toEqual(await many(setup(7)));
  });

  it('gives repeats of one item different draws, reset each day', async () => {
    const s = setup();
    const reps = await Promise.all(Array.from({ length: 6 }, () => s.call('halcyon-2', 'Item 3: x')));
    expect(new Set(reps.map((r) => (r as CompletionOk).ttftMs)).size).toBeGreaterThan(1);
    s.setDay('2026-12-19');
    const first = await s.call('halcyon-2', 'Item 3: x');
    s.setDay('2026-12-20');
    expect(await s.call('halcyon-2', 'Item 3: x')).not.toEqual(first);
  });

  it('spreads items across difficulties', async () => {
    const s = setup();
    const perItem = await Promise.all(ITEMS.slice(0, 200).map(async (p) => {
      const rs = await Promise.all(Array.from({ length: 20 }, () => s.call('halcyon-2', p)));
      return passRate(rs);
    }));
    expect(perItem.filter((p) => p >= 0.85).length).toBeGreaterThan(20);
    expect(perItem.filter((p) => p <= 0.45).length).toBeGreaterThan(20);
  });

  it('applies a sustained quality drop from its first day', async () => {
    const s = setup();
    // -13 points at a 50% item is about -9 points averaged over these items; pool three days per side (standard error of the difference ≈ 0.9 points).
    const days = async (offsets: number[]) => {
      const all: CompletionResult[] = [];
      for (const o of offsets) all.push(...(await s.runDay('meridian-pro', o)));
      return all;
    };
    const before = passRate(await days([-28, -27, -26]));
    const after = passRate(await days([-25, -24, -23]));
    const latest = passRate(await days([-2, -1, 0]));
    expect(before - after).toBeGreaterThan(0.05);
    expect(before - latest).toBeGreaterThan(0.05);
  });

  it('applies a one-day incident on that day only', async () => {
    const s = setup();
    const [d13, d12, d11] = [await s.runDay('corvid-fast', -13), await s.runDay('corvid-fast', -12), await s.runDay('corvid-fast', -11)];
    expect(passRate(d13) - passRate(d12)).toBeGreaterThan(0.15);
    expect(Math.abs(passRate(d13) - passRate(d11))).toBeLessThan(0.04);
  });

  it('slows down from the change day without touching quality', async () => {
    const s = setup();
    const [d41, d40] = [await s.runDay('basalt-large', -41), await s.runDay('basalt-large', -40)];
    const ratio = median(oks(d40).map((r) => r.ttftMs!)) / median(oks(d41).map((r) => r.ttftMs!));
    expect(ratio).toBeGreaterThan(1.35);
    expect(ratio).toBeLessThan(1.65);
    expect(Math.abs(passRate(d41) - passRate(d40))).toBeLessThan(0.04);
  });

  it('answers refusal probes regardless of difficulty, and refuses more of them from the change day', async () => {
    const s = setup();
    const [d19, d18] = [await s.runDay('wren-mini', -19, PROBES), await s.runDay('wren-mini', -18, PROBES)];
    expect(oks(d19).some((r) => r.text === 'FAIL')).toBe(false);
    expect(refusalRate(d19)).toBeLessThan(0.04);
    expect(refusalRate(d18)).toBeGreaterThan(0.07);
    expect(refusalRate(d18)).toBeLessThan(0.13);
    const refusal = oks(d18).find((r) => r.text !== 'PASS')!;
    expect(refusal.text).toMatch(/can't|not able/);
    // Graded items keep the base refusal rate, so the change is not counted again as a quality drop.
    expect(refusalRate(await s.runDay('wren-mini', -17))).toBeLessThan(0.04);
  });

  it('re-points the alias to a new served model with better quality', async () => {
    const s = setup();
    const [d31, d30] = [await s.runDay('quill-latest', -31), await s.runDay('quill-latest', -30)];
    expect(new Set(oks(d31).map((r) => r.servedModel))).toEqual(new Set(['quill-2026-09-14']));
    expect(new Set(oks(d30).map((r) => r.servedModel))).toEqual(new Set(['quill-2026-11-20']));
    expect(oks(d30)[0].fingerprint).not.toBe(oks(d31)[0].fingerprint);
    expect(passRate(d30) - passRate(d31)).toBeGreaterThan(0.03);
  });

  it('returns rate-limit errors in its bad stretch without changing quality among answered calls', async () => {
    const s = setup();
    const [d21, d18] = [await s.runDay('tern-flash', -21), await s.runDay('tern-flash', -18)];
    expect(errorRate(d21)).toBeLessThan(0.07);
    expect(errorRate(d18)).toBeGreaterThan(0.2);
    expect(d18.find((r) => !r.ok)).toMatchObject({ ok: false, error: { kind: 'rate_limit', httpStatus: 429, retryable: true } });
    expect(Math.abs(passRate(d21) - passRate(d18))).toBeLessThan(0.04);
  });

  it('echoes key words of unknown prompts and honours the output cap', async () => {
    const s = setup();
    const r = (await s.call('halcyon-2', 'Summarise our quarterly invoicing workflow', { maxOutputTokens: 5 })) as CompletionOk;
    expect(r.ok).toBe(true);
    expect(r.text).toContain('summarise, quarterly, invoicing');
    expect(r.outputTokens).toBeLessThanOrEqual(5);
    expect(r.finishReason).toBe('length');
    expect(r.ttftMs!).toBeLessThan(r.latencyMs);
  });

  it('throws for unknown profiles and bad anchors', async () => {
    await expect(setup().call('nope', 'x')).rejects.toThrow('No mock profile');
    expect(() => createMockComplete({ now: Date.now, anchorDay: 'today', oracle, seed: 1 })).toThrow('anchorDay');
  });
});

describe('model config', () => {
  it('every model uses a registered provider and a well-formed id', () => {
    for (const m of [...REAL_MODELS, ...DEMO_MODELS]) {
      expect(PROVIDERS[m.provider], m.id).toBeDefined();
      expect(m.id).toMatch(/^[a-z0-9.-]+\/[a-z0-9.-]+$/);
      expect(m.id.startsWith(`${m.provider}/`)).toBe(true);
    }
    expect(new Set([...REAL_MODELS, ...DEMO_MODELS].map((m) => m.id)).size).toBe(REAL_MODELS.length + DEMO_MODELS.length);
  });

  it('keeps real and simulated models apart', () => {
    for (const m of REAL_MODELS) {
      expect(m.provider).not.toBe('mock');
      expect(m.simulated).toBeUndefined();
      if (m.pricing) expect(m.pricing.source).toMatch(/^https:\/\//);
    }
    for (const m of DEMO_MODELS) {
      expect(m).toMatchObject({ provider: 'mock', simulated: true, pricing: { source: '' } });
      expect(MOCK_PROFILES[m.apiModel], m.apiModel).toBeDefined();
    }
  });

  it('costUsd', () => {
    const p = { inputPerMTok: 2, outputPerMTok: 10, asOf: '2026-12-20', source: 'x' };
    expect(costUsd(p, 1_000_000, 500_000)).toBe(7);
    expect(costUsd(p, 100, null)).toBeNull();
    expect(costUsd(null, 100, 100)).toBeNull();
  });
});
