import { site } from '@/config/site';
import { OG_SIZE, shareImage } from '../_og/og';

export const alt = 'AI model API quality and speed, tested daily';
export const size = OG_SIZE;
export const contentType = 'image/png';

/** The page's own heading and lede, word for word, so a shared link says what the page says. */
export default function Image() {
  return shareImage({
    title: 'Models',
    sentence: `Every model ${site.name} sends its test suite to each day, with its latest readings.`,
  });
}
