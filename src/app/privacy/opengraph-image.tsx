import { OG_SIZE, shareImage } from '../_og/og';
import { PRIVACY } from './meta';

export const alt = PRIVACY.title;
export const size = OG_SIZE;
export const contentType = 'image/png';

/** The page's own heading and lede, so a shared link says what the page says. */
export default function Image() {
  return shareImage({ title: PRIVACY.h1, sentence: PRIVACY.lede });
}
