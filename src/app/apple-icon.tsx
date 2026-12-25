import { ImageResponse } from 'next/og';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

/**
 * The brand mark (src/app/icon.svg) as a PNG: Google's favicon page lists PNG and does not list SVG. Same
 * drawing as `BrandMark` in ./_og/og.tsx, inside a flex box as the app-icons docs show.
 */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ display: 'flex', width: '100%', height: '100%' }}>
        <svg width="180" height="180" viewBox="0 0 24 24">
          <rect width="24" height="24" rx="6" fill="#0F172A" />
          <path
            d="M4.5 10H10.25l1.75 6 1.75-6H19.5"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    ),
    size,
  );
}
