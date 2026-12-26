import { OG_SIZE, shareImage } from '../_og/og';
import { GLOSSARY } from './meta';

export const alt = GLOSSARY.title;
export const size = OG_SIZE;
export const contentType = 'image/png';

/** The page's own heading and lede, so a shared link says what the page says. */
export default function Image() {
  return shareImage({ title: GLOSSARY.h1, sentence: GLOSSARY.lede });
}
