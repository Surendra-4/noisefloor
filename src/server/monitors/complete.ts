import 'server-only';
import { complete, type Complete } from '@/core/providers';
import { createMockComplete, MOCK_PROFILES } from '@/core/providers/mock';
import type { CompletionResult } from '@/core/types';

const refuse = (message: string, kind: 'bad_request' | 'not_found'): CompletionResult => ({
  ok: false,
  error: { kind, message, httpStatus: null, retryable: false },
  latencyMs: 0,
  attempts: 1,
});

/**
 * The `Complete` monitors run with: provider `mock` goes to the simulated provider when
 * ALLOW_MOCK_PROVIDER=1, everything else to the real APIs. A mock request that cannot be served
 * comes back as a provider error, so the run fails with a reason the user can read.
 */
export function createMonitorComplete(now: () => Date): Complete {
  const mock =
    process.env.ALLOW_MOCK_PROVIDER === '1'
      ? createMockComplete({ now: () => now().getTime(), anchorDay: now().toISOString().slice(0, 10), oracle: () => undefined, seed: 'monitors' })
      : null;
  return async (req) => {
    if (req.provider !== 'mock') return complete(req);
    if (!mock) return refuse('The simulated provider is turned off on this server.', 'bad_request');
    if (!MOCK_PROFILES[req.apiModel]) return refuse(`No simulated model is called "${req.apiModel}". Try one of: ${Object.keys(MOCK_PROFILES).join(', ')}.`, 'not_found');
    return mock(req);
  };
}
