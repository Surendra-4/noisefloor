import { OG_SIZE, shareImage } from '../_og/og';

export const alt = 'Private LLM monitors: alerts when your model API changes';
export const size = OG_SIZE;
export const contentType = 'image/png';

/** The page's H1 and lede, word for word (page.tsx). */
export default function Image() {
  return shareImage({
    title: 'Private monitors for your own prompts',
    sentence: 'Free during the beta. You need an account and an API key from one of the supported providers, and setup takes a few minutes.',
  });
}
