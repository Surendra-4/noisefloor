/** Site identity. Rename the product here; nothing else hard-codes the name. */
export const site = {
  name: 'Noisefloor',
  tagline: 'A daily quality monitor for AI models',
  description:
    'Noisefloor runs a fixed set of tests against AI model APIs every day and flags a change only when it is bigger than normal run-to-run variation.',
  /** Canonical origin, no trailing slash. Set NEXT_PUBLIC_SITE_URL in production. */
  url: (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, ''),
  /** Public source repository; linked from the footer, the about page and the methodology page when set. */
  repoUrl: process.env.NEXT_PUBLIC_REPO_URL || null,
  /** The person or organisation that runs the site, named on the about, privacy and terms pages when set. */
  operatorName: process.env.NEXT_PUBLIC_OPERATOR_NAME || null,
  /** A public page about whoever runs the site, such as a profile; the about page links their name to it. */
  operatorUrl: process.env.NEXT_PUBLIC_OPERATOR_URL || null,
  /** Contact address shown in the footer and used as the reply-to on emails. */
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL || null,
  /**
   * The project's public issue tracker. Where there is no contact address, the about, privacy and terms pages
   * offer it as the way to get in touch, and say that anyone can read what is posted there.
   */
  issuesUrl: process.env.NEXT_PUBLIC_ISSUES_URL || null,
  /** Licence of the code and the published data, as a URL; emitted in Dataset markup and named on the about and terms pages when set. */
  dataLicenceUrl: process.env.NEXT_PUBLIC_DATA_LICENCE_URL || null,
  /** That licence's name as its own text gives it; without it the pages say "this licence". */
  dataLicenceName: process.env.NEXT_PUBLIC_DATA_LICENCE_NAME || null,
  /** Search engine verification values; the owner gets them from each webmaster tool. */
  googleVerification: process.env.GOOGLE_SITE_VERIFICATION || null,
  bingVerification: process.env.BING_SITE_VERIFICATION || null,
} as const;
