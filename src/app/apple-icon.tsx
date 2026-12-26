import { ImageResponse } from 'next/og';
import { BrandMark } from './_og/BrandMark';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

/**
 * The brand mark as a PNG: Google's favicon page lists PNG and does not list SVG. The flex box is as the
 * app-icons docs show.
 */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ display: 'flex', width: '100%', height: '100%' }}>
        <BrandMark size={size.width} />
      </div>
    ),
    size,
  );
}
