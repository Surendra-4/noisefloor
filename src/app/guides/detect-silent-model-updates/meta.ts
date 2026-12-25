/** The guide's names in one place: the page, its share image and the guides index read them. */
export const GUIDE = {
  path: '/guides/detect-silent-model-updates',
  /** The document title, used as written (no brand suffix). */
  title: 'How to detect silent model updates in an LLM API',
  description:
    'A silent model update changes a hosted model’s answers with no new name and no notice. Detect one with fixed prompts, repeated runs and a false-alarm budget.',
  h1: 'How to detect a silent model update',
  lede: 'A hosted model can start answering differently under the same name, with no notice. How to catch it with fixed prompts, repeated runs and a false-alarm budget.',
} as const;
