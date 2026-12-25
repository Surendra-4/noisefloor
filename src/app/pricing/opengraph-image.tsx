import { site } from '@/config/site';
import { OG_SIZE, shareImage } from '../_og/og';

export const alt = `${site.name} pricing: free in beta, on your own API key`;
export const size = OG_SIZE;
export const contentType = 'image/png';

/** The page's own heading and lede, word for word, so a shared link says what the page says. */
export default function Image() {
  return shareImage({
    title: 'Pricing',
    sentence: "Free during the beta. You bring your own model API key and pay your provider for your monitor's calls.",
  });
}
