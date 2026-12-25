import 'server-only';
import type { MonitorFormProps } from '@/components/app/monitor-form/MonitorForm';
import { DEMO_MODELS, TRACKED_MODELS, UNTRACKED_MODELS } from '@/config/models';
import { monitorDetectConfig, monitorSensitivity, planLimits } from '@/config/monitoring';
import { MOCK_PROFILES } from '@/core/providers/mock';
import type { Db } from '@/db/client';
import { keyProviders, listProviderKeys } from '@/server/accounts/keys';

/** Everything the monitor form needs besides the monitor itself, for one user. */
export async function monitorFormProps(db: Db, userId: string): Promise<Omit<MonitorFormProps, 'monitor'>> {
  const keys = await listProviderKeys(db, userId);
  return {
    keys: keys.map(({ id, provider, label, last4 }) => ({ id, provider, label, last4 })),
    providers: keyProviders.map(({ id, label, keysUrl }) => ({ id, label, keysUrl, modelHint: modelHint(id, label) })),
    limits: {
      promptsPerMonitor: planLimits.promptsPerMonitor,
      maxSamplesPerPrompt: planLimits.maxSamplesPerPrompt,
      maxOutputTokens: planLimits.maxOutputTokens,
      maxPromptChars: planLimits.maxPromptChars,
    },
    falseAlarms: monitorSensitivity,
    minBaseline: monitorDetectConfig.minBaseline,
  };
}

function modelHint(provider: string, label: string): string {
  if (provider === 'mock') return `One of the simulated models: ${Object.keys(MOCK_PROFILES).join(', ')}.`;
  // An id checked against the provider's own pages (src/config/models.ts), so the example is a real one.
  const example = [...TRACKED_MODELS, ...UNTRACKED_MODELS, ...DEMO_MODELS].find((m) => m.provider === provider)?.apiModel;
  return `The model name exactly as the ${label} API expects it${example ? `, e.g. ${example}` : ''}. ${label}’s model documentation lists them.`;
}
