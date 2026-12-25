import { OG_SIZE, shareImage } from '../_og/og';

export const alt = 'Methodology: telling a model change from noise';
export const size = OG_SIZE;
export const contentType = 'image/png';

/** The page's own heading and lede, word for word, so a shared link says what the page says. */
export default function Image() {
  return shareImage({
    title: 'Methodology',
    sentence: 'How the questions are sent and graded, and how the detector decides that a model changed rather than wobbled.',
  });
}
