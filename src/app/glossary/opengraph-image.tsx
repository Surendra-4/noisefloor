import { OG_SIZE, shareImage } from '../_og/og';
import { GLOSSARY } from './meta';

export const alt = GLOSSARY.title;
export const size = OG_SIZE;
export const contentType = 'image/png';

/** The page's heading and lede, as on the page; hyphens do not break. */
export default function Image() {
  return shareImage({ title: GLOSSARY.h1, sentence: GLOSSARY.lede.replaceAll('-', '\u2011') });
}
