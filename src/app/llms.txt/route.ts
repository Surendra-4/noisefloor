import { TRACKED_MODELS } from '@/config/models';
import { planLimits } from '@/config/monitoring';
import { site } from '@/config/site';
import { publicDetection, suiteNumbers, times } from '@/content/numbers';
import { loadSiteSummary } from '../_lib/data';

/**
 * GET /llms.txt, in the llmstxt.org format (v2.1): an H1, a blockquote summary, a Base URL line,
 * detail blocks (paragraphs, lists, H3), then H2 sections that are lists of links with notes.
 */
export async function GET() {
  const summary = await loadSiteSummary();
  const measured = summary.models.some((m) => !m.simulated && m.lastDay !== null);
  const s = suiteNumbers;
  const d = publicDetection;
  const u = (path: string) => `${site.url}${path}`;
  const body = `# ${site.name}

> ${site.description}

Base URL: ${site.url}/

${site.name} sends the same ${s.items} questions to each tracked model API every day, ${times(s.reps)} each, and grades every answer with deterministic checks (no model grades another). It compares each day with the model's own recent days, question by question, allowing for normal run-to-run variation, and flags a change only when the evidence passes a threshold set so all tracked models together expect about ${d.falseAlarmsPerYear} false sustained-change flag a year. Every flag carries its sample sizes, the size of the change and a 95% interval. Developers can run the same detector on their own prompts with private monitors that use their own provider API key.

Configured models: ${TRACKED_MODELS.map((m) => `${m.name} (${m.vendor})`).join(', ')}.${measured ? '' : ' No real model has been measured yet.'} Models marked "simulated" in the data are demonstration data from a test provider, not measurements.

### Limits

- It measures model APIs, not chat apps such as ChatGPT: system prompts, memory, tools and routing inside apps are outside what it sees.
- The public questions are fixed and published, so models may be trained on them.
- English only. One run a day at one time of day.
- Deterministic grading does not measure tone, style or other subjective quality.
- Small changes take days or weeks to flag; "no change detected" is not proof that nothing changed.
- The refusal detector reads wording in English and misses some refusals.
- Speed figures include the network path from the runner to the provider.

## Method

- [Methodology](${u('/methodology')}): the test suite, grading, metrics, the statistical change detector, how thresholds follow from a false-alarm budget, the simulation audit, and limits
- [Did ChatGPT get dumber?](${u('/guides/did-chatgpt-get-dumber')}): why the argument recurs, incidents the model makers confirmed and their causes, and how to check a model yourself
- [FAQ](${u('/faq')}): short answers on reading the results, flags, API keys, costs and citing results

## Data

- [Models](${u('/models')}): every tracked model with its status and days since its last detected change
- [Change log](${u('/changes')}): every flagged change with its evidence
- [Models API](${u('/api/v1/models')}): JSON, every model with its latest readings
- [Changes API](${u('/api/v1/changes')}): JSON, flagged changes newest first; query by model, kind and limit
- [Change feed](${u('/changes.xml')}): Atom feed of the latest flags
- [API docs](${u('/docs/api')}): endpoints, units and field reference

## Private monitors

- [Docs](${u('/docs')}): setting up a monitor on your own prompts, samples, schedule, sensitivity and limits
- [Check reference](${u('/docs/checks')}): every deterministic check type with examples
- [Alerts and webhooks](${u('/docs/alerts')}): when alerts are sent and the exact webhook payload
- [Pricing](${u('/pricing.md')}): free beta; up to ${planLimits.monitors} monitors with ${planLimits.promptsPerMonitor} prompts each, on your own API key; paid plans not decided
`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
