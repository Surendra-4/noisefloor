import { OG_SIZE, shareImage } from '../_og/og';
import { TERMS_OF_USE } from './meta';

export const alt = TERMS_OF_USE.title;
export const size = OG_SIZE;
export const contentType = 'image/png';

/** The page's own heading and lede, so a shared link says what the page says. */
export default function Image() {
  return shareImage({ title: TERMS_OF_USE.h1, sentence: TERMS_OF_USE.lede });
}
