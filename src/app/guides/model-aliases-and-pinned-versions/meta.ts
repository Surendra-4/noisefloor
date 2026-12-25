/** The guide's names in one place: the page, its share image and the guides index read them. */
export const GUIDE = {
  path: '/guides/model-aliases-and-pinned-versions',
  /** The document title, used as written (no brand suffix). */
  title: 'Model aliases vs pinned snapshots in LLM APIs',
  description:
    'What a model alias is, what OpenAI, Anthropic and Google say about changing the model behind a name, and what each tracked API id reports serving today.',
  h1: 'Model aliases and pinned snapshots',
  lede: 'Some API model names can be pointed at a newer model and some cannot. What the model makers promise, why a pinned name can still change, and what each tracked model id reports serving.',
} as const;
