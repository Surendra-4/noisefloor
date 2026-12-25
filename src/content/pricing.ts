import { planLimits } from '@/config/monitoring';
import { fmt } from './numbers';

/** The beta plan's limits, in the order a developer meets them. Read by /pricing and /pricing.md. */
export const PLAN_ROWS: Array<[string, string]> = [
  ['Private monitors', String(planLimits.monitors)],
  ['Prompts per monitor', String(planLimits.promptsPerMonitor)],
  ['Samples per prompt per run', `up to ${planLimits.maxSamplesPerPrompt}`],
  ['Schedules', 'hourly, daily or by hand'],
  ['Characters per prompt', fmt(planLimits.maxPromptChars)],
  ['Output tokens per reply', fmt(planLimits.maxOutputTokens)],
  ['Stored provider API keys', String(planLimits.providerKeys)],
  ['Alert channels (email, Slack, webhook)', String(planLimits.alertChannels)],
];
