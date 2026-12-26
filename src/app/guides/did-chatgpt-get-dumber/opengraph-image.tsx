import { OG_SIZE, shareImage } from '../../_og/og';
import { GUIDE } from './meta';

export const alt = GUIDE.title;
export const size = OG_SIZE;
export const contentType = 'image/png';

/** The guide's own heading and lede, so a shared link says what the page says. */
export default function Image() {
  return shareImage({ title: GUIDE.h1, sentence: GUIDE.lede });
}
