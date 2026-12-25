import { OG_SIZE, shareImage } from '../../_og/og';

export const alt = 'Did ChatGPT get dumber? How to tell a real change from noise';
export const size = OG_SIZE;
export const contentType = 'image/png';

/** The page's own heading and lede, word for word, so a shared link says what the page says. */
export default function Image() {
  return shareImage({
    title: 'Did ChatGPT get dumber?',
    sentence: 'How to tell a real model change from noise: what is known, what model makers have confirmed, and how to check for yourself.',
  });
}
