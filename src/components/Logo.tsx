// Settl's soft interlocking mark, drawn on its 88px construction grid.
// It takes the theme's primary colour, so it stays readable in light and dark.
const A = "M28 28H344A36 36 0 0 1 380 64V256A36 36 0 0 1 344 292H152A36 36 0 0 1 116 256V240A36 36 0 0 1 152 204H204";
const B = "M380 380H64A36 36 0 0 1 28 344V152A36 36 0 0 1 64 116H256A36 36 0 0 1 292 152V204";

export function Logo({ width = 30 }: { width?: number }) {
  return (
    <svg width={width} viewBox="0 0 472 408" fill="none" aria-hidden="true" style={{ color: "var(--primary)", flex: "none" }}>
      <path d={A} stroke="currentColor" strokeWidth={56} strokeLinecap="round" strokeLinejoin="round" />
      <path d={B} stroke="currentColor" strokeWidth={56} strokeLinecap="round" strokeLinejoin="round" />
      <rect x={440} y={376} width={32} height={32} rx={10} fill="currentColor" />
    </svg>
  );
}
