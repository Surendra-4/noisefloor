/**
 * Every outside source the reading pages cite. Each entry was opened on 2026-12-20, except those marked
 * "opened 2026-12-25", which were added for the three newer guides and the glossary; quotes used on the
 * pages were checked word for word against the live page on the day it was opened. Journal details come
 * from Crossref; arXiv details from the arXiv API.
 */

export interface Source {
  /** Title as the source gives it. */
  title: string;
  /** Authors or publishing organisation. */
  by: string;
  /** Where it appeared, if not the publisher's own site. */
  venue?: string;
  /** Publication or update date as the source shows it; omitted where the page shows none. */
  date?: string;
  url: string;
}

const s = <T extends Record<string, Source>>(sources: T) => sources;

export const SOURCES = s({
  // The 2023 study and its critique
  chen2023: {
    title: 'How is ChatGPT’s behavior changing over time?',
    by: 'Lingjiao Chen, Matei Zaharia, James Zou',
    venue: 'arXiv:2307.09009 (v3)',
    date: '31 Oct 2023',
    url: 'https://arxiv.org/abs/2307.09009',
  },
  chen2023v1: {
    title: 'How is ChatGPT’s behavior changing over time? (first version)',
    by: 'Lingjiao Chen, Matei Zaharia, James Zou',
    venue: 'arXiv:2307.09009v1',
    date: '18 Jul 2023',
    url: 'https://arxiv.org/abs/2307.09009v1',
  },
  chen2024hdsr: {
    title: 'How Is ChatGPT’s Behavior Changing over Time?',
    by: 'Lingjiao Chen, Matei Zaharia, James Zou',
    venue: 'Harvard Data Science Review 6(2)',
    date: '12 Mar 2024',
    url: 'https://doi.org/10.1162/99608f92.5317da47',
  },
  narayanan2023: {
    title: 'Is GPT-4 getting worse over time?',
    by: 'Arvind Narayanan, Sayash Kapoor',
    venue: 'AI Snake Oil (now Normal Technology)',
    date: '19 Jul 2023',
    url: 'https://www.normaltech.ai/p/is-gpt-4-getting-worse-over-time',
  },

  // Vendor accounts of incidents
  anthropicSep2025: {
    title: 'A postmortem of three recent issues',
    by: 'Anthropic',
    date: '17 Sep 2025',
    url: 'https://www.anthropic.com/engineering/a-postmortem-of-three-recent-issues',
  },
  anthropicApr2026: {
    title: 'An update on recent Claude Code quality reports',
    by: 'Anthropic',
    date: '23 Apr 2026',
    url: 'https://www.anthropic.com/engineering/april-23-postmortem',
  },
  openaiSycophancy: {
    title: 'Sycophancy in GPT-4o: What happened and what we’re doing about it',
    by: 'OpenAI',
    date: '29 Apr 2025',
    url: 'https://openai.com/index/sycophancy-in-gpt-4o/',
  },
  openaiSycophancy2: {
    title: 'Expanding on what we missed with sycophancy',
    by: 'OpenAI',
    date: '2 May 2025',
    url: 'https://openai.com/index/expanding-on-sycophancy/',
  },
  openaiJan2024: {
    title: 'New embedding models and API updates',
    by: 'OpenAI',
    date: '25 Jan 2024',
    url: 'https://openai.com/index/new-embedding-models-and-api-updates/',
  },
  googleMay2025: {
    title: 'Gemini 2.5 Pro Preview: even better coding performance',
    by: 'Google for Developers',
    date: '6 May 2025',
    url: 'https://developers.googleblog.com/en/gemini-2-5-pro-io-improved-coding-performance/',
  },

  // How vendors say model ids behave
  openaiSnapshots: {
    title: 'GPT-4o model page',
    by: 'OpenAI API documentation',
    url: 'https://developers.openai.com/api/docs/models/gpt-4o',
  },
  openaiDeprecations: {
    title: 'Deprecations',
    by: 'OpenAI API documentation',
    url: 'https://developers.openai.com/api/docs/deprecations',
  },
  anthropicModelIds: {
    title: 'Model IDs and versioning',
    by: 'Claude API documentation',
    url: 'https://platform.claude.com/docs/en/about-claude/models/model-ids-and-versions',
  },
  anthropicDeprecations: {
    title: 'Model deprecations',
    by: 'Claude API documentation',
    url: 'https://platform.claude.com/docs/en/about-claude/model-deprecations',
  },
  googleModels: {
    title: 'Models',
    by: 'Gemini API documentation',
    url: 'https://aistudio.google.com/docs/models',
  },
  vertexVersions: {
    title: 'Model versions and lifecycle',
    by: 'Google Cloud Vertex AI documentation',
    url: 'https://docs.cloud.google.com/vertex-ai/generative-ai/docs/learn/model-versions',
  },

  // Run-to-run variation
  anthropicGlossary: {
    title: 'Glossary (temperature)',
    by: 'Claude API documentation',
    url: 'https://platform.claude.com/docs/en/about-claude/glossary',
  },
  anthropicMigration: {
    title: 'Migrating to API version 2026-10-21',
    by: 'Claude API documentation',
    url: 'https://platform.claude.com/docs/en/api/migration-2026-10-21',
  },
  openaiSeed: {
    title: 'Create chat completion (seed, system_fingerprint)',
    by: 'OpenAI API reference',
    url: 'https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create',
  },
  vertexParams: {
    title: 'Content generation parameters',
    by: 'Google Cloud Vertex AI documentation',
    url: 'https://docs.cloud.google.com/vertex-ai/generative-ai/docs/multimodal/content-generation-parameters',
  },
  geminiText: {
    title: 'Text generation',
    by: 'Gemini API documentation',
    url: 'https://aistudio.google.com/docs/text-generation',
  },
  thinkingMachines: {
    title: 'Defeating Nondeterminism in LLM Inference',
    by: 'Horace He and Thinking Machines Lab',
    date: '10 Sep 2025',
    url: 'https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/',
  },
  // opened 2026-12-25
  atil2025: {
    title: 'Non-Determinism of “Deterministic” LLM Settings',
    // Thirteen authors; "et al." would print as "et al.." in the reference list, which adds its own full stop.
    by: 'Berk Atil and colleagues',
    venue: 'arXiv:2408.04667',
    date: '2 Apr 2025 (v5)',
    url: 'https://arxiv.org/abs/2408.04667',
  },
  // opened 2026-12-25
  wang2025: {
    title: 'Measuring all the noises of LLM Evals',
    by: 'Sida I. Wang',
    venue: 'arXiv:2512.21326',
    date: '13 Oct 2026 (v3)',
    url: 'https://arxiv.org/abs/2512.21326',
  },

  // Other public trackers (described from their own pages)
  aiStupidLevel: {
    title: 'How we test AI models and detect drift',
    by: 'AI Stupid Level',
    url: 'https://aistupidlevel.info/methodology',
  },
  marginLab: {
    title: 'Claude Code Opus 5.5 High Performance Tracker',
    by: 'MarginLab',
    url: 'https://marginlab.ai/trackers/claude-code/',
  },
  dailyBench: {
    title: 'daily-bench',
    by: 'Jacob Phillips',
    url: 'https://github.com/jacobphillips99/daily-bench',
  },
  livenerf: {
    title: 'livenerf',
    by: 'ninjahawk',
    url: 'https://github.com/ninjahawk/livenerf',
  },
  isItNerfed: {
    title: 'IsItNerfed?',
    by: 'IsItNerfed',
    url: 'https://isitnerfed.org/',
  },

  // Research on detecting model change
  kubler2026: {
    title: 'When LLMs get significantly worse: A statistical approach to detect model degradations',
    by: 'Jonas Kübler, Kailash Budhathoki, Matthäus Kleindessner, Xiong Zhou, Junming Yin, Ashish Khetan, George Karypis',
    venue: 'ICLR 2026; arXiv:2602.10144',
    date: '6 May 2026 (v2)',
    url: 'https://arxiv.org/abs/2602.10144',
  },
  gao2025: {
    title: 'Model Equality Testing: Which Model Is This API Serving?',
    by: 'Irena Gao, Percy Liang, Carlos Guestrin',
    venue: 'ICLR 2025; arXiv:2410.20247',
    date: '8 Apr 2025 (v2)',
    url: 'https://arxiv.org/abs/2410.20247',
  },
  cai2025: {
    title: 'Are You Getting What You Pay For? Auditing Model Substitution in LLM APIs',
    by: 'Will Cai, Tianneng Shi, Xuandong Zhao, Dawn Song',
    venue: 'arXiv:2504.04715',
    date: '29 Sep 2025 (revised)',
    url: 'https://arxiv.org/abs/2504.04715',
  },
  dima2025: {
    title: 'You’ve Changed: Detecting Modification of Black-Box Large Language Models',
    by: 'Alden Dima, James Foulds, Shimei Pan, Philip Feldman',
    venue: 'arXiv:2504.12335',
    date: '14 Apr 2025',
    url: 'https://arxiv.org/abs/2504.12335',
  },
  zhu2025: {
    title: 'Auditing Black-Box LLM APIs with a Rank-Based Uniformity Test',
    by: 'Xiaoyuan Zhu et al.',
    venue: 'arXiv:2506.06975',
    date: '9 Apr 2026 (v5)',
    url: 'https://arxiv.org/abs/2506.06975',
  },
  miller2024: {
    title: 'Adding Error Bars to Evals: A Statistical Approach to Language Model Evaluations',
    by: 'Evan Miller',
    venue: 'arXiv:2411.00640',
    date: '1 Nov 2024',
    url: 'https://arxiv.org/abs/2411.00640',
  },
  // opened 2026-12-25
  chauvin2026: {
    title: 'Log Probability Tracking of LLM APIs',
    by: 'Timothée Chauvin, Erwan Le Merrer, François Taïani, Gilles Tredan',
    venue: 'ICLR 2026; arXiv:2512.03816',
    date: '27 Feb 2026 (v2)',
    url: 'https://arxiv.org/abs/2512.03816',
  },

  // Refusals and model drift, for the glossary
  // opened 2026-12-25
  cui2025: {
    title: 'OR-Bench: An Over-Refusal Benchmark for Large Language Models',
    by: 'Justin Cui, Wei-Lin Chiang, Ion Stoica, Cho-Jui Hsieh',
    venue: 'ICML 2025; arXiv:2405.20947',
    date: '15 Jun 2025 (v5)',
    url: 'https://arxiv.org/abs/2405.20947',
  },
  // opened 2026-12-25
  ibmModelDrift: {
    title: 'What Is Model Drift?',
    by: 'IBM',
    date: '16 Jul 2024',
    url: 'https://www.ibm.com/think/topics/model-drift',
  },

  // Statistical method references
  wilson1927: {
    title: 'Probable Inference, the Law of Succession, and Statistical Inference',
    by: 'E. B. Wilson',
    venue: 'Journal of the American Statistical Association 22(158), 209–212',
    date: '1927',
    url: 'https://doi.org/10.1080/01621459.1927.10502953',
  },
  hoeffding1956: {
    title: 'On the Distribution of the Number of Successes in Independent Trials',
    by: 'W. Hoeffding',
    venue: 'The Annals of Mathematical Statistics 27(3), 713–721',
    date: '1956',
    url: 'https://doi.org/10.1214/aoms/1177728178',
  },
  newcombe1998: {
    title: 'Interval estimation for the difference between independent proportions: comparison of eleven methods',
    by: 'R. G. Newcombe',
    venue: 'Statistics in Medicine 17(8), 873–890',
    date: '1998',
    url: 'https://doi.org/10.1002/(SICI)1097-0258(19980430)17:8%3C873::AID-SIM779%3E3.0.CO;2-I',
  },
  mcnemar1947: {
    title: 'Note on the Sampling Error of the Difference Between Correlated Proportions or Percentages',
    by: 'Q. McNemar',
    venue: 'Psychometrika 12(2), 153–157',
    date: '1947',
    url: 'https://doi.org/10.1007/BF02295996',
  },
  cochran1954: {
    title: 'Some Methods for Strengthening the Common χ² Tests',
    by: 'W. G. Cochran',
    venue: 'Biometrics 10(4), 417–451',
    date: '1954',
    url: 'https://doi.org/10.2307/3001616',
  },
  mantel1959: {
    title: 'Statistical Aspects of the Analysis of Data From Retrospective Studies of Disease',
    by: 'N. Mantel, W. Haenszel',
    venue: 'Journal of the National Cancer Institute 22(4), 719–748',
    date: '1959',
    url: 'https://doi.org/10.1093/jnci/22.4.719',
  },
  mehta1985: {
    title: 'Computing an Exact Confidence Interval for the Common Odds Ratio in Several 2×2 Contingency Tables',
    by: 'C. R. Mehta, N. R. Patel, R. Gray',
    venue: 'Journal of the American Statistical Association 80(392), 969–973',
    date: '1985',
    url: 'https://doi.org/10.1080/01621459.1985.10478212',
  },
  mccullagh1989: {
    title: 'Generalized Linear Models (2nd edition)',
    by: 'P. McCullagh, J. A. Nelder',
    venue: 'Chapman and Hall',
    date: '1989',
    url: 'https://doi.org/10.1007/978-1-4899-3242-6',
  },
  page1954: {
    title: 'Continuous Inspection Schemes',
    by: 'E. S. Page',
    venue: 'Biometrika 41(1/2), 100–115',
    date: '1954',
    url: 'https://doi.org/10.1093/biomet/41.1-2.100',
  },
  siegmund1985: {
    title: 'Sequential Analysis',
    by: 'D. Siegmund',
    venue: 'Springer Series in Statistics, Springer, New York',
    date: '1985',
    url: 'https://doi.org/10.1007/978-1-4757-1862-1',
  },
  hinkley1970: {
    title: 'Inference about the change-point in a sequence of random variables',
    by: 'D. V. Hinkley',
    venue: 'Biometrika 57(1), 1–17',
    date: '1970',
    url: 'https://doi.org/10.1093/biomet/57.1.1',
  },
  hawkins1987: {
    title: 'Self-Starting Cusum Charts for Location and Scale',
    by: 'D. M. Hawkins',
    venue: 'The Statistician 36(4), 299',
    date: '1987',
    url: 'https://doi.org/10.2307/2348827',
  },
  huber1981: {
    title: 'Robust Statistics',
    by: 'P. J. Huber',
    venue: 'Wiley',
    date: '1981',
    url: 'https://doi.org/10.1002/0471725250',
  },
});

export type SourceId = keyof typeof SOURCES;
