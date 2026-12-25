import { site } from '@/config/site';
import { OG_SIZE, shareImage } from '../_og/og';

export const alt = `${site.name} FAQ: results, flags, monitors and data`;
export const size = OG_SIZE;
export const contentType = 'image/png';

/** The page's own heading and lede, word for word, so a shared link says what the page says. */
export default function Image() {
  return shareImage({
    title: 'FAQ',
    sentence: 'Each answer starts with the short version. The methodology has the full detail.',
  });
}
