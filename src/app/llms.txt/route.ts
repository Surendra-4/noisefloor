import { formatDay, formatPlural } from '@/components/format';
import { indexedModels } from '@/components/models/reading';
import { TRACKED_MODELS } from '@/config/models';
import { detectConfig, planLimits } from '@/config/monitoring';
import { site } from '@/config/site';
import { publicCoverage } from '@/content/coverage';
import { funding, publicDetection, suiteNumbers, times } from '@/content/numbers';
import { loadChanges, loadSiteSummary } from '../_lib/data';
import { projectLinks } from '../_lib/project-links';

/**
 * GET /llms.txt, in the llmstxt.org format (v2.1): an H1, a blockquote summary, a Base URL line,
 * detail blocks (paragraphs, lists, H3), then H2 sections that are lists of links with notes.
 */
export async function GET() {
  const [summary, changes] = await Promise.all([loadSiteSummary(), loadChanges()]);
  const coverage = publicCoverage(summary);
  const s = suiteNumbers;
  const d = publicDetection;
  const u = (path: string) => `${site.url}${path}`;
  const flagged = changes.filter((c) => !c.simulated).length;
  const status =
    coverage.latestDay && coverage.since
      ? `As of ${formatDay(coverage.latestDay)}: ${formatPlural(coverage.trackedModels, 'model API')} tracked, ${formatPlural(flagged, 'change')} flagged. Tracking began on ${formatDay(coverage.since)}; each model's page gives its own first day. The detector needs ${detectConfig.minBaselineRate} valid days for a model before it can flag a change.\n\n`
      : '';
  const models = indexedModels(summary.models);
  const simulated = summary.hasSimulated
    ? ' Models marked "simulated" in the data are demonstration data from a test provider, not measurements.'
    : '';
  // The public repository and the licence, when the owner has set them.
  const project = projectLinks(site);
  const body = `# ${site.name}

> ${site.description}

Base URL: ${site.url}/

${site.name} sends the same ${s.items} questions to each tracked model API every day, ${times(s.reps)} each, and grades every answer with deterministic checks (no model grades another). It compares each day with the model's own recent days, question by question, allowing for normal run-to-run variation, and flags a change only when the evidence passes a threshold set so all tracked models together expect about ${d.falseAlarmsPerYear} false sustained-change flag a year. Every flag carries its sample sizes, the size of the change and a 95% interval. Developers can run the same detector on their own prompts with private monitors that use their own provider API key.

${status}Configured models: ${TRACKED_MODELS.map((m) => `${m.name} (${m.vendor})`).join(', ')}.${coverage.measured ? '' : ' No real model has been measured yet.'}${simulated}

### Limits

- It measures model APIs, not chat apps such as ChatGPT: system prompts, memory, tools and routing inside apps are outside what it sees.
- ${funding.paid.length === 0 ? 'The tracked list is limited to model APIs that can carry the daily run free of charge, so the largest paid models are not on it.' : `Most of the tracked list is model APIs that can carry the daily run free of charge. ${formatPlural(funding.paid.length, 'model')} (${funding.paid.map((m) => m.name).join(', ')}) ${funding.paid.length === 1 ? 'is' : 'are'} paid for from a fixed budget and may leave the list when it runs out.`}
- The public questions are fixed and published, so models may be trained on them.
- English only. One run a day at one time of day.
- Deterministic grading does not measure tone, style or other subjective quality.
- Small changes take days or weeks to flag; "no change detected" is not proof that nothing changed.
- The refusal detector reads wording in English and misses some refusals.
- Speed figures include the network path from the runner to the provider.

## Method

- [Methodology](${u('/methodology')}): the test suite, grading, metrics, the statistical change detector, how thresholds follow from a false-alarm budget, the simulation audit, and limits
- [Did ChatGPT get dumber?](${u('/guides/did-chatgpt-get-dumber')}): why the argument recurs, incidents the model makers confirmed and their causes, and how to check a model yourself
- [How to detect a silent model update](${u('/guides/detect-silent-model-updates')}): fixed prompts, repeated runs, a baseline and a false-alarm budget, step by step
- [Model aliases and pinned snapshots](${u('/guides/model-aliases-and-pinned-versions')}): what model makers say about changing the model behind a name, and what each tracked API id reports serving
- [How many samples does an LLM eval need?](${u('/guides/llm-eval-sample-size')}): the error bar on a pass rate, and how many answers it takes to see a drop of a given size
- [Glossary](${u('/glossary')}): plain definitions of the terms the site uses, from silent model update to time to first token
- [FAQ](${u('/faq')}): short answers on reading the results, flags, API keys, costs and citing results
- [About](${u('/about')}): what ${site.name} is, how tracked models are chosen and how to cite a result

## Data

- [Models](${u('/models')}): every tracked model with its status and days since its last detected change
- [All models as Markdown](${u('/models.md')}): the latest reading of every model in one table
- [Change log](${u('/changes')}): every flagged change with its evidence
- [Models API](${u('/api/v1/models')}): JSON, every model with its latest readings
- [Changes API](${u('/api/v1/changes')}): JSON, flagged changes newest first; query by model, kind and limit
- [Change feed](${u('/changes.xml')}): Atom feed of the latest flags
- [API docs](${u('/docs/api')}): endpoints, units and field reference
${
  models.length > 0
    ? `
## Models

${models.map((m) => `- [${m.name}](${u(`/models/${m.id}`)}): ${m.vendor}; JSON at ${u(`/api/v1/models/${m.id}`)}`).join('\n')}
`
    : ''
}
## Private monitors

- [Private monitors](${u('/private-monitors')}): what a monitor does, which providers it can call, how often it raises a false alarm and what it costs
- [Docs](${u('/docs')}): setting up a monitor on your own prompts, samples, schedule, sensitivity and limits
- [Check reference](${u('/docs/checks')}): every deterministic check type with examples
- [Alerts and webhooks](${u('/docs/alerts')}): when alerts are sent and the exact webhook payload
- [Pricing](${u('/pricing.md')}): free beta; up to ${planLimits.monitors} monitors with ${planLimits.promptsPerMonitor} prompts each, on your own API key; paid plans not decided

## Policies

- [Privacy policy](${u('/privacy')}): what the site records about visitors and account holders, who else handles it, how long it is kept and how to delete an account
- [Terms of use](${u('/terms')}): what the readings are and are not, private monitors on your own key, acceptable use
${project.length > 0 ? `\n## Project\n\n${project.join('\n')}\n` : ''}`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
