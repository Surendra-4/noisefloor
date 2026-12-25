import { OG_SIZE, shareImage } from '../_og/og';

export const alt = 'Docs: set up a private monitor';
export const size = OG_SIZE;
export const contentType = 'image/png';

/** The page's own heading and lede, word for word, so a shared link says what the page says. */
export default function Image() {
  return shareImage({
    title: 'Docs',
    sentence: "Put the prompts your product depends on under daily or hourly watch, on your own API key, and hear when the model's behaviour on them changes.",
  });
}
