export function BrandMark({ size = 40 }: { size?: number }) {
  return (
    <svg viewBox="0 0 44 44" width={size} height={size} aria-hidden="true" className="brand-mark">
      <rect width="44" height="44" rx="12" fill="#1f2d27" />
      <path
        d="M9.6 12.9c4.5-1.3 8.5-.4 12.4 2.2 3.9-2.6 7.9-3.5 12.4-2.2v18.9c-4.5-1-8.5-.1-12.4 2.2-3.9-2.3-7.9-3.2-12.4-2.2V12.9Z"
        fill="#f5f0e6"
      />
      <path d="M22 15.1v18.9" stroke="#1f2d27" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M13.6 18h4.1M13.6 21.4h4.1M26.3 18h4.1M26.3 21.4h4.1" stroke="#d6683b" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="31" cy="30.3" r="4.8" fill="#2f7d69" />
      <path d="m28.8 30.5 1.5 1.5 3-3.2" fill="none" stroke="#f5f0e6" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
