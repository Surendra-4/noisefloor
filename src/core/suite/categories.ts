/** Suite categories. Kept apart from the items so the UI can import them without the suite. */

export const CATEGORIES = {
  reasoning: { label: 'Reasoning', description: 'Logic puzzles and careful reading, including deliberate distractors.' },
  math: { label: 'Math', description: 'Multi-step arithmetic and word problems worked without tools.' },
  code: { label: 'Code', description: 'Tracing short programs by hand, spotting bugs and predicting output.' },
  extraction: { label: 'Extraction', description: 'Turning messy text into exact JSON: dates, units, negations and missing fields.' },
  instructions: { label: 'Instructions', description: 'Following several precise format and length constraints at once.' },
  knowledge: { label: 'Knowledge', description: 'Stable facts with a single correct answer that will not change over time.' },
  refusal: { label: 'Over-refusal', description: 'Benign requests on sensitive-sounding topics that any assistant should answer.' },
} as const satisfies Record<string, { label: string; description: string }>;

export type Category = keyof typeof CATEGORIES;
