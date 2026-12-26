import { OG_SIZE, shareImage } from '../_og/og';
import { PAGE } from './meta';

export const alt = PAGE.title;
export const size = OG_SIZE;
export const contentType = 'image/png';

/** The page's own heading and lede, so a shared link says what the page says. */
export default function Image() {
  return shareImage({ title: PAGE.h1, sentence: PAGE.lede });
}
