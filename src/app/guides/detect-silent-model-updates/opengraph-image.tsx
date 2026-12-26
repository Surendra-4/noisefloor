import { OG_SIZE, shareImage } from '../../_og/og';
import { GUIDE } from './meta';

export const alt = GUIDE.title;
export const size = OG_SIZE;
export const contentType = 'image/png';

/** The guide's own heading and lede; a no-break hyphen keeps "false-alarm" on one line. */
export default function Image() {
  return shareImage({ title: GUIDE.h1, sentence: GUIDE.lede.replaceAll('-', '\u2011') });
}
