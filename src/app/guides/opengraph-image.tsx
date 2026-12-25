import { OG_SIZE, shareImage } from '../_og/og';

export const alt = 'Guides to measuring AI model change';
export const size = OG_SIZE;
export const contentType = 'image/png';

/** The page's own heading and lede, word for word, so a shared link says what the page says. */
export default function Image() {
  return shareImage({
    title: 'Guides',
    sentence: 'Plain-language explanations of how to measure whether an AI model changed.',
  });
}
