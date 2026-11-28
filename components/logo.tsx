import { useId } from "react";

/** Same artwork as app/icon.svg (the favicon). */
export function Logo({ className = "size-6" }: { className?: string }) {
  const bg = useId(); // unique gradient id: the sidebar copy may be display:none, which breaks shared ids
  return (
    <svg viewBox="0 0 128 128" className={className} aria-hidden>
      <defs>
        <linearGradient id={bg} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#191919" />
          <stop offset="1" stopColor="#080808" />
        </linearGradient>
      </defs>
      <rect width="128" height="128" rx="28" fill={`url(#${bg})`} />
      <rect x="0.5" y="0.5" width="127" height="127" rx="27.5" fill="none" stroke="#fff" strokeOpacity="0.12" />
      <g transform="translate(13.6 13.6) scale(4.2)" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 4.5 19 8.5 12 12.5 5 8.5Z" fill="#fff" />
        <path d="m5 12 7 4 7-4" strokeOpacity=".7" />
        <path d="m5 15.5 7 4 7-4" strokeOpacity=".45" />
      </g>
    </svg>
  );
}
