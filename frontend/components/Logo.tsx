export function Logo({ size = 28 }: { size?: number }) {
  // A cut stone seen from above: table facet + crown facets, drawn with the brand gold.
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
      <path d="M16 2.5 28 12 16 29.5 4 12 16 2.5Z" stroke="#c9a24b" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M4 12h24M16 2.5 11 12l5 17.5L21 12l-5-9.5Z" stroke="#c9a24b" strokeOpacity=".65" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M11 12 16 2.5 21 12" fill="#c9a24b" fillOpacity=".22" />
    </svg>
  );
}
