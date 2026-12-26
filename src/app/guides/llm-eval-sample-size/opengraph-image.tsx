import { OG_SIZE, shareImage } from '../../_og/og';
import { GUIDE } from './meta';

export const alt = GUIDE.title;
export const size = OG_SIZE;
export const contentType = 'image/png';

/** The guide's own heading and lede; the heading's last two words stay on one line. */
export default function Image() {
  return shareImage({ title: GUIDE.h1.replace(/ (\S+)$/, '\u00a0$1'), sentence: GUIDE.lede });
}
