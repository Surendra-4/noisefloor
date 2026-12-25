import { runConfig } from '@/config/monitoring';
import { createMockComplete } from '@/core/providers/mock';
import { CORE_SUITE } from '@/core/suite';
import type { Day, ModelSpec } from '@/core/types';
import type { Db } from '@/db/client';
import { runModel } from './runner';

const DAY_MS = 86_400_000;

/**
 * Simulated history through the real runner: `days` days ending on `endDay`, served by the mock
 * provider with its dated profile changes anchored at `endDay`. Used by the demo seed and the tests.
 */
export async function simulateHistory(db: Db, { specs, days, endDay }: { specs: readonly ModelSpec[]; days: number; endDay: Day }): Promise<void> {
  const answers = new Map(CORE_SUITE.items.map((i) => [i.prompt, { pass: i.reference, fail: i.wrong, refusalProbe: i.category === 'refusal' }]));
  let clock = 0;
  const mock = createMockComplete({ now: () => clock, anchorDay: endDay, oracle: (prompt) => answers.get(prompt), seed: 1 });
  const firstMs = Date.parse(`${endDay}T00:00:00Z`) - (days - 1) * DAY_MS;
  for (let i = 0; i < days; i++) {
    // In order: the mock's repeat counter resets when the simulated day changes.
    clock = firstMs + i * DAY_MS + 6 * 3_600_000;
    const day = new Date(clock).toISOString().slice(0, 10);
    await Promise.all(specs.map((spec) => runModel(db, { spec, complete: mock, apiKey: 'simulated', day, reps: runConfig.repsPerItem, trigger: 'demo', now: () => clock })));
  }
}
