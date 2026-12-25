/** Site identity. Rename the product here; nothing else hard-codes the name. */
export const site = {
  name: 'Noisefloor',
  tagline: 'A daily quality monitor for AI models',
  description:
    'Noisefloor runs a fixed set of tests against AI model APIs every day and flags a change only when it is bigger than normal run-to-run variation.',
  /** Canonical origin, no trailing slash. Set NEXT_PUBLIC_SITE_URL in production. */
  url: (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, ''),
  /** Public source repository; shown on the methodology page when set. */
  repoUrl: process.env.NEXT_PUBLIC_REPO_URL || null,
  /** Contact address shown in the footer and used as the reply-to on emails. */
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL || null,
} as const;
