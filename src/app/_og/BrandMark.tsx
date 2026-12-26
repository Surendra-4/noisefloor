/**
 * The brand mark (src/app/icon.svg) for generated images: a record line with one dip on a dark rounded
 * square. The renderer reads no CSS variables, so its colours are the token hex values.
 */
export function BrandMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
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
  );
}
