import { OG_SIZE, shareImage } from '../../_og/og';
import { GUIDE } from './meta';

export const alt = GUIDE.title;
export const size = OG_SIZE;
export const contentType = 'image/png';

/**
 * The guide's heading and lede, as on the page. The heading's last two words are held together (a balanced
 * two-line heading otherwise came out clipped, "How many samples does an LLM…"), and hyphens do not break.
 */
export default function Image() {
  return shareImage({ title: GUIDE.h1.replace(/ (\S+)$/, '\u00a0$1'), sentence: GUIDE.lede.replaceAll('-', '\u2011') });
}
