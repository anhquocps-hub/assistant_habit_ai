/** App logo: three lines and a check, drawn in on page load (docs/02 §7). */
export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 48 48" aria-hidden="true">
      <rect width="48" height="48" rx="16" />
      <path className="l1" pathLength={1} d="M11 17h11" />
      <path className="l2" pathLength={1} d="M11 24h19" />
      <path className="l3" pathLength={1} d="M11 31h14" />
      <path className="chk" pathLength={1} d="M28 16.5l3.5 3.5 7-8" />
    </svg>
  );
}
