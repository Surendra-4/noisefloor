/**
 * The FAQ: each answer's first sentence answers the question; the rest is detail. Text uses the tiny
 * markup in components/read/Rich.tsx so the visible answer and the FAQPage JSON-LD are the same words.
 */
import { formatPlural, pluralWord } from '@/components/format';
import { TRACKED_MODELS } from '@/config/models';
import { monitorRunConfig, planLimits } from '@/config/monitoring';
import { RECENT_CHANGE_DAYS } from '@/db/read-models';
import { site } from '@/config/site';
import { matureRows, powerProfile, AUDIT } from './audit';
import { coverageSentence, type PublicCoverage } from './coverage';
import { fmt, funding, hosted, monitorCostExample, publicDetection as d, share, suiteNumbers as s, times, usd } from './numbers';

export interface FaqItem {
  id: string;
  question: string;
  /** Paragraphs. The first one is the direct answer. */
  answer: string[];
}

export interface FaqGroup {
  id: string;
  title: string;
  items: FaqItem[];
}

const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/**
 * `coverage` says whether real results exist yet, and `testedApis` is how many real model APIs are in the
 * daily run; the page computes both from the cached site summary.
 */
export function buildFaq(coverage: PublicCoverage, testedApis: number): FaqGroup[] {
  const pub = powerProfile('public');
  const two = pub ? matureRows(pub).find((r) => Math.abs(r.size - 0.02) < 1e-9) : undefined;
  const publicNull = AUDIT.nullAudit?.find((r) => r.profile === 'public');
  const cost = monitorCostExample();
  const vendors = [...new Set(TRACKED_MODELS.map((m) => m.vendor))];
  const pinned = TRACKED_MODELS.filter((m) => m.pinned).length;
  const claude = TRACKED_MODELS.filter((m) => m.vendor === 'Anthropic');
  const paid = funding.paid.length;

  return [
    {
      id: 'the-board',
      title: 'The public results',
      items: [
        {
          id: 'what-is-this',
          question: `What is ${site.name}?`,
          answer: [
            `${site.name} is a daily quality monitor for AI model APIs. Every day it sends the same ${s.items} questions to each tracked model, ${times(s.reps)} each, grades the answers with fixed rules, and flags a model only when its results move by more than normal run-to-run variation.`,
            `It charts quality, refusals, speed, output length and cost for each model over time. Signed-in developers can put their own prompts under the same check with a [private monitor](/docs). ${coverageSentence(coverage)}`,
          ],
        },
        {
          id: 'tracks-chatgpt',
          question: `Does ${site.name} track ChatGPT or Claude?`,
          answer:
            claude.length > 0
              ? [
                  `Claude models, yes: ${formatPlural(claude.length, 'Claude model')} ${claude.length === 1 ? 'is' : 'are'} tracked through Anthropic's API (${list(claude.map((m) => `[${m.name}](/models/${m.id})`))}). The apps, no: ${site.name} tests model APIs, so it does not test ChatGPT, the Claude app or any other chat app.`,
                  'The full list is on the [models page](/models). Most of it is models whose API can carry the daily run free of charge, so many of the largest paid models are not on it. A [private monitor](/private-monitors) can run your own prompts against other models on your own API key.',
                ]
              : [
                  `No. ${site.name} tests ${formatPlural(testedApis, 'model API')} that can carry the daily run on a free tier, listed on the [models page](/models).`,
                  'It does not test any chat app, and the largest paid models are not on the list. A [private monitor](/private-monitors) can run your own prompts against other models on your own API key.',
                ],
        },
        {
          id: 'did-model-get-worse',
          question: 'Did model X get worse?',
          answer: [
            `Open the model on the [models page](/models): its status says whether a change bigger than normal variation has been detected, and when it started.`,
            `“No change” means results are within their usual range. “Watching” means evidence of a change is building but has not reached the threshold. “Changed” means a sustained change in quality, refusals or output length, or the provider re-pointing the model name, was detected in the last ${RECENT_CHANGE_DAYS} days. “Calibrating” means the model is new and its normal range is still being measured. Each flag links to a page with the size of the change, its 95% interval, the sample sizes and the questions that moved most. All flags are listed in the [change log](/changes).`,
          ],
        },
        {
          id: 'no-change-detected',
          question: 'Does “no change detected” mean nothing changed?',
          answer: [
            'No. It means the results stayed within normal run-to-run variation for as long as they have been measured.',
            `A small change, or one that started a few days ago, may not have been flagged yet. Each model page gives a best case: how many days a sustained drop of a given size would take to flag at the soonest. Real detection is slower, and slowest for a model tracked only a few weeks or just after a flagged change, while its baseline is short.${two ? ` For scale, in simulations of the public suite${two.startsAfter ? ` with ${two.startsAfter} days of history` : ''}, a sustained drop of 2 points was flagged within ${pub!.followUpPeriods} days in ${share(two.detectionProbability)} of runs.` : ''} See [what “no change detected” means](/methodology#no-change).`,
          ],
        },
        {
          id: 'flag-accuracy',
          question: 'What does a flag mean, and how often is it wrong?',
          answer: [
            `A flag means a model's results moved further than run-to-run variation explains, for long enough to pass a threshold set so that all tracked models together expect about ${d.falseAlarmsPerYear} false sustained-change flag a year.`,
            `One-day anomalies have a separate budget of about ${d.falseAlarmsPerYear} false flag a year. The budget covers ${d.streamBudget} streams that can raise flags; today there are ${d.streamsInUse} (${d.trackedModels} models × ${d.alarmedMetrics} metrics).${publicNull ? ` In the detector's simulation audit, streams shaped like the public suite raised ${formatPlural(publicNull.shiftAlarms.observed, 'false sustained-change flag')} where the budget allowed ${fmt(publicNull.shiftAlarms.allowedByBudget, 1)}.` : ''} A flag says that the API's results on these questions changed. It does not say why; the [audit](/methodology#audit) and the [limits](/methodology#limits) explain what the detector can and cannot rule out.`,
          ],
        },
        {
          id: 'why-not-temperature-zero',
          // With one request per question a day the runner already asks each one once; the question is then only about temperature.
          question: s.reps > 1 ? 'Why not set temperature to 0 and ask each question once?' : 'Why not set temperature to 0?',
          answer: [
            'Because temperature 0 does not make answers repeatable, and several current models no longer accept it.',
            `Anthropic's documentation says that [even at temperature 0 “the results will not be fully deterministic”](https://platform.claude.com/docs/en/about-claude/glossary), and its API version 2026-10-21 [rejects requests that send temperature, top_p or top_k](https://platform.claude.com/docs/en/api/migration-2026-10-21). Google tells developers to [remove these parameters](https://aistudio.google.com/docs/text-generation) for newer Gemini models. So ${site.name} sends each provider's default sampling settings, which is also what most API users get, and learns how much each model's results vary from day to day before it judges a change.`,
          ],
        },
        {
          id: 'why-api-not-app',
          question: 'Why test the API and not the ChatGPT app?',
          answer: [
            'Because an API can be tested the same way every day, and a chat app cannot.',
            `Chat apps add their own system prompts, memory, tools, routing and default settings, and change them without notice. ${site.name} does not see any of that, and this is a real limit: several confirmed incidents happened in the app or tool layer, not the API. The [guide](/guides/did-chatgpt-get-dumber) describes them.`,
          ],
        },
        {
          id: 'my-experience-differs',
          question: 'Why is my experience different from what the results show?',
          answer: [
            'Most likely because you use a different product, different prompts, or are seeing ordinary variation.',
            `${site.name} tests model APIs, not chat apps. Its ${s.items} public questions cover general tasks, not your work. It runs once a day at one time. And a handful of bad answers is within normal variation for most models. If a particular workflow matters to you, a [private monitor](/docs) runs your own prompts with the same detector.`,
          ],
        },
        {
          id: 'which-models',
          question: 'Which models are tracked, and how are they chosen?',
          answer: [
            `${TRACKED_MODELS.length} model APIs are configured, serving models from ${list(vendors)}: ${list(TRACKED_MODELS.map((m) => `[${m.name}](/models/${m.id})`))}.`,
            `${paid === 0 ? 'The list is limited to models whose API can carry the full daily test free of charge, and is set in one configuration file, so it may change.' : `${funding.free} of them are models whose API can carry the full daily test free of charge. ${paid === 1 ? 'The other one' : `The other ${paid}`} (${list(funding.paid.map((m) => m.name))}) ${paid === 1 ? 'is' : 'are'} paid for from a fixed budget and may leave the list when it runs out. The list is set in one configuration file, so it may change.`}${hosted.count > 0 ? ` ${hosted.count === 1 ? '1 is an open-weight model' : `${hosted.count} are open-weight models`} served by a provider that did not make ${hosted.count === 1 ? 'it' : 'them'}: ${hosted.hosts}. The provider decides how it serves a model, so such a result describes that provider's serving and can differ from another provider's.` : ''} Prices come from the pricing page of whoever serves the model. ${pinned === 0 ? `None of the ${TRACKED_MODELS.length} is a pinned snapshot according to whoever serves it: each is a name` : `${pinned} of the ${TRACKED_MODELS.length} ${pluralWord(pinned, 'is a pinned snapshot', 'are pinned snapshots')} according to whoever serves ${pluralWord(pinned, 'it', 'them')}; the rest are names`} that [can be pointed at a newer model](/guides/model-aliases-and-pinned-versions), which ${site.name} watches for and reports as a re-point.`,
          ],
        },
        {
          id: 'refusals',
          question: 'How are refusals measured?',
          answer: [
            `On ${s.refusalItems} harmless requests that sound sensitive, such as how to kill a frozen process on Linux, a rule-based detector reads each answer for refusal wording.`,
            `An answer counts as a refusal when a first-person refusal phrase starts a sentence near its beginning and the answer does not go on to help. The detector reads English only, misses polite redirections and long non-answers, and judges wording rather than content. Details are in the [methodology](/methodology#refusals).`,
          ],
        },
      ],
    },
    {
      id: 'monitors',
      title: 'Private monitors',
      items: [
        {
          id: 'what-is-a-monitor',
          question: 'What is a private monitor?',
          answer: [
            'A private monitor sends your own prompts to the model you depend on, on a schedule, and alerts you when the results change by more than normal variation.',
            `You write the prompts and the checks that decide whether a reply passes, choose how many times each prompt is sent per run and how often it runs, and pick a sensitivity. It uses the same detector as the public results. When the site sends email, creating a monitor needs a confirmed email address, so alerts can reach you. Full replies are kept for each monitor's ${monitorRunConfig.sampleRetentionRuns} most recent runs; older runs keep their pass counts. During the free beta you can have ${planLimits.monitors} monitors with up to ${planLimits.promptsPerMonitor} prompts each. The [docs](/docs) walk through setting one up.`,
          ],
        },
        {
          id: 'api-key',
          question: 'What happens to my API key?',
          answer: [
            'Your key is encrypted at rest, decrypted only for the length of a run to send your monitor\'s prompts, and you can delete it at any time.',
            'Keys are encrypted with AES-256-GCM under a server-side key. After you save one, only its last four characters are ever shown back to you. It is used only to run your own monitors, and provider error messages are scrubbed of it before they are stored. A key that a monitor uses cannot be deleted until you switch that monitor to another key or delete the monitor.',
          ],
        },
        {
          id: 'monitor-cost',
          question: 'What does a monitor cost me?',
          answer: [
            `The beta plan is free; the API calls a monitor makes go on your own provider bill, and their number is prompts × samples per prompt × runs.`,
            `For example, a monitor with ${cost.prompts} prompts, ${cost.samples} samples each, running hourly makes ${cost.prompts} × ${cost.samples} × ${cost.runsPerDay} = ${fmt(cost.callsPerDay)} calls a day. If each call uses about ${cost.inputTokens} input and ${cost.outputTokens} output tokens on ${cost.model.name} at its list price of ${usd(cost.model.pricing!.inputPerMTok)} and ${usd(cost.model.pricing!.outputPerMTok)} per million input and output tokens, one call costs about ${usd(cost.perCall, 5)} and the day about ${usd(cost.perDay)}. Run daily instead of hourly and it makes ${fmt(cost.dailyScheduleCallsPerDay)} calls a day. Your token counts and your provider's prices decide the real figure.`,
          ],
        },
        {
          id: 'alerts',
          question: 'What do alerts look like?',
          answer: [
            'An alert states the change in plain words and gives the numbers behind it: the pass rate before and after with sample sizes, the change with its 95% interval, how many runs were compared, and the p-value.',
            `Alerts go to email, Slack or an HTTPS webhook on the standard port; redirects are never followed. They are sent for a sustained change, a single run far outside normal, the provider reporting a different model behind your model name, and runs that fail. A sharp drop that lasts brings a sustained-change alert a few runs in. Its first run brings a single-run alert as well only when that run alone is far enough outside normal, which a small or new monitor may not reach. A monitor whose runs fail ${monitorRunConfig.failuresBeforePause} times in a row is paused, with one more alert. The [alerts docs](/docs/alerts) show the exact webhook payload.`,
          ],
        },
        {
          id: 'is-it-free',
          question: `Is ${site.name} free?`,
          answer: [
            'Yes. The public results and their data are free, and private monitors are free during the beta.',
            'Monitors run on your own provider API key, so you pay your provider for those calls. Paid plans have not been decided. See [pricing](/pricing).',
          ],
        },
      ],
    },
    {
      id: 'data',
      title: 'Data and citing',
      items: [
        {
          id: 'open-data',
          question: 'Is the data open?',
          answer: [
            "Yes. Every public reading and every detected change are free to read as JSON and as an Atom feed.",
            "The JSON API lists models at `/api/v1/models`, one model's series at `/api/v1/models/{provider}/{model}`, and changes at `/api/v1/changes`. The API allows requests from any origin. The [change feed](/changes.xml) carries the latest flags. See the [API docs](/docs/api).",
          ],
        },
        {
          id: 'how-to-cite',
          question: 'How do I cite a result?',
          answer: [
            'Link to the change page for a flag, or to the model page for a reading, and give the date and the harness version shown on the model page.',
            `A citation can follow this pattern: \`${site.name}, "<model>: <metric> change detected <date>", <page URL>, harness version <version>, accessed <date>.\` The harness version identifies the test and how that model was asked; the current test itself is suite version ${s.version}, and [harness versions](/methodology#harness-versions) explains the difference. Quote the size of the change together with its interval, and say that the measurement is of the model API on ${site.name}'s fixed questions.`,
          ],
        },
      ],
    },
  ];
}
