export function Logo({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <rect width="24" height="24" rx="6" className="fill-brand" />
      <path d="M6 9.5 12 6l6 3.5-6 3.5-6-3.5Z" fill="white" opacity=".95" />
      <path d="m6 13 6 3.5 6-3.5" stroke="white" strokeWidth="1.6" fill="none" strokeLinejoin="round" opacity=".75" />
    </svg>
  );
}
