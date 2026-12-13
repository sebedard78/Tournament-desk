/**
 * The desk's mark: a crest in the shape of NHPA's shield, with a shoe around
 * the stake. Blue instead of the association's navy, flat instead of beveled,
 * and no lettering, so it reads as this desk and not as the association badge.
 *
 * `public/logo.svg` holds the same drawing for the browser tab, so this keeps
 * one shape in one place by hand.
 */
export function DeskMark({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 96 96"
      className={className}
      role="img"
      aria-label="Tournament desk"
      focusable="false"
    >
      <defs>
        <linearGradient id="desk-mark-crest" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2563eb" />
          <stop offset="1" stopColor="#1e3a8a" />
        </linearGradient>
      </defs>
      <path
        d="M22 10h52a8 8 0 0 1 8 8v32c0 18-16 30-34 38-18-8-34-20-34-38V18a8 8 0 0 1 8-8z"
        fill="#fff"
      />
      <path
        d="M24 15h48a5 5 0 0 1 5 5v30c0 15-14 26-29 33-15-7-29-18-29-33V20a5 5 0 0 1 5-5z"
        fill="url(#desk-mark-crest)"
      />
      <rect x="46" y="23" width="4" height="50" rx="2" fill="#e2e8f0" />
      <path
        d="M60.7 55.7A18 18 0 1 0 35.3 55.7"
        fill="none"
        stroke="#dc2626"
        strokeWidth="8"
        strokeLinecap="round"
      />
    </svg>
  );
}
