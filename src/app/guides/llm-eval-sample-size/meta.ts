/** The guide's names in one place: the page, its share image and the guides index read them. */
export const GUIDE = {
  path: '/guides/llm-eval-sample-size',
  /** The document title, used as written (no brand suffix). */
  title: 'How many samples does an LLM eval need? Error bars explained',
  description:
    'Why eval scores move from run to run, how wide the error bar on a pass rate is, and how many answers it takes to see a drop of a given size.',
  h1: 'How many samples does an LLM eval need?',
  lede: 'Eval scores move from run to run even when the model has not changed. How wide the error bar on a pass rate is, and how many answers it takes to see a real drop.',
} as const;
