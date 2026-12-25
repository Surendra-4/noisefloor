import 'server-only';
import { z } from 'zod';
import { planLimits } from '@/config/monitoring';
import { checksSchema } from '@/core/suite/checks';
import { keyProviders } from '@/server/accounts/keys';

export const SCHEDULES = ['hourly', 'daily', 'manual'] as const;
export const SENSITIVITIES = ['low', 'medium', 'high'] as const;

const promptInputSchema = z.object({
  /** An existing prompt's id when editing; absent for a new prompt. */
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1, { error: 'Name the prompt.' }).max(80, { error: 'Keep the prompt name under 80 characters.' }),
  prompt: z
    .string()
    .trim()
    .min(1, { error: 'Enter the prompt text.' })
    .max(planLimits.maxPromptChars, { error: `Keep the prompt under ${planLimits.maxPromptChars} characters.` }),
  checks: checksSchema,
});

/** A monitor's full configuration, as created or saved from the form. Prompt order is display order. */
export const monitorInputSchema = z.object({
  name: z.string().trim().min(1, { error: 'Name the monitor.' }).max(80, { error: 'Keep the name under 80 characters.' }),
  provider: z.string().refine((id) => keyProviders.some((p) => p.id === id), { error: 'Choose a supported provider.' }),
  apiModel: z.string().trim().min(1, { error: 'Enter the model name the API expects.' }).max(200, { error: 'That model name is too long.' }),
  keyId: z.string().min(1, { error: 'Choose an API key.' }),
  system: z
    .string()
    .trim()
    .max(planLimits.maxPromptChars, { error: `Keep the system prompt under ${planLimits.maxPromptChars} characters.` })
    .optional()
    .transform((s) => s || null),
  maxOutputTokens: z.coerce
    .number<string | number>()
    .int({ error: 'Use a whole number.' })
    .min(1, { error: 'Allow at least 1 output token.' })
    .max(planLimits.maxOutputTokens, { error: `The limit is ${planLimits.maxOutputTokens} output tokens.` }),
  samplesPerPrompt: z.coerce
    .number<string | number>()
    .int({ error: 'Use a whole number.' })
    .min(1, { error: 'Send each prompt at least once.' })
    .max(planLimits.maxSamplesPerPrompt, { error: `The limit is ${planLimits.maxSamplesPerPrompt} samples per prompt.` }),
  schedule: z.enum(SCHEDULES, { error: 'Choose a schedule.' }),
  sensitivity: z.enum(SENSITIVITIES, { error: 'Choose a sensitivity.' }),
  prompts: z
    .array(promptInputSchema)
    .min(1, { error: 'Add at least one prompt.' })
    .max(planLimits.promptsPerMonitor, { error: `A monitor can have up to ${planLimits.promptsPerMonitor} prompts.` }),
});

export type MonitorInput = z.output<typeof monitorInputSchema>;
