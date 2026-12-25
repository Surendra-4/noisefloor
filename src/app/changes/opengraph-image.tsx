import { OG_SIZE, shareImage } from '../_og/og';

export const alt = 'Change log: flagged changes in AI model APIs';
export const size = OG_SIZE;
export const contentType = 'image/png';

/** The page's own heading and lede, word for word, so a shared link says what the page says. */
export default function Image() {
  return shareImage({
    title: 'Changes',
    sentence: 'Every change the detector has flagged, newest first, with the numbers behind it.',
  });
}
