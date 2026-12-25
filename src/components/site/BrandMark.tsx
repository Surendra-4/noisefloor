/**
 * The brand mark: a record line with one dip on a dark rounded square, the favicon drawing
 * (src/app/icon.svg) at UI size. Decorative: the site name always sits beside it.
 */
export function BrandMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="24" height="24" rx="6" style={{ fill: 'var(--color-text)' }} />
      <path
        d="M4.5 10H10.25l1.75 6 1.75-6H19.5"
        fill="none"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ stroke: 'var(--color-text-inverse)' }}
      />
    </svg>
  );
}
