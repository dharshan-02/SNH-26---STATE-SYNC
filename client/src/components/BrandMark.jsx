export default function BrandMark({ size = 32, className = "" }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      role="img"
      aria-label="ContinuityOS"
    >
      <defs>
        <linearGradient
          id="continuity-mark"
          x1="4"
          y1="3"
          x2="37"
          y2="39"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#4F8CFF" />
          <stop offset="1" stopColor="#2458D8" />
        </linearGradient>
        <linearGradient
          id="continuity-trail"
          x1="9"
          y1="10"
          x2="31"
          y2="30"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="white" />
          <stop offset="1" stopColor="#CFE2FF" />
        </linearGradient>
      </defs>
      <rect
        x="1"
        y="1"
        width="38"
        height="38"
        rx="12"
        fill="url(#continuity-mark)"
      />
      <path
        d="M27.5 14.5A9 9 0 1 0 27.5 25.5"
        stroke="url(#continuity-trail)"
        strokeWidth="3.4"
        strokeLinecap="round"
      />
      <path
        d="M18 20h12"
        stroke="white"
        strokeWidth="3.4"
        strokeLinecap="round"
      />
      <circle cx="29.5" cy="20" r="2.2" fill="#9BE7FF" />
      <circle cx="10.5" cy="20" r="1.5" fill="white" fillOpacity=".75" />
    </svg>
  );
}
