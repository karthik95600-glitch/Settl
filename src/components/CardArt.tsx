// Flat 2D card illustrations for the Connected accounts stack, loosely based on each bank's
// current debit card (big shapes only). No bank logos or card-network marks are drawn: the
// bank's name is plain text on the card, so nothing copies a trademark.

export type BankKey = "hdfc" | "icici" | "sbi";

export function bankKey(name: string): BankKey | undefined {
  const w = name.trim().split(/\s+/)[0]?.toLowerCase();
  return w === "hdfc" || w === "icici" || w === "sbi" ? w : undefined;
}

// SBI: simple outline flowers (petals as rotated ellipses) for the floral corner.
function Flower({ cx, cy, r, petals }: { cx: number; cy: number; r: number; petals: number }) {
  return (
    <g transform={`translate(${cx} ${cy})`}>
      {Array.from({ length: petals }, (_, i) => (
        <ellipse key={i} cx={0} cy={-r * 0.55} rx={r * 0.26} ry={r * 0.5} transform={`rotate(${(360 / petals) * i})`} fill="#7d8085" fillOpacity={0.22} stroke="#5d6065" strokeWidth={1.1} />
      ))}
      <circle r={r * 0.22} fill="#5d6065" fillOpacity={0.55} />
      <circle r={r * 0.1} fill="#e4e5e7" />
    </g>
  );
}

export function CardArt({ bank }: { bank: BankKey }) {
  return (
    <svg className="acc-art" viewBox="0 0 324 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {bank === "hdfc" && (
        <>
          <defs>
            <linearGradient id="art-hd" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#262626" />
              <stop offset="1" stopColor="#060606" />
            </linearGradient>
          </defs>
          <rect width="324" height="200" fill="url(#art-hd)" />
          {/* Big curved sweep across the card */}
          <path d="M-20 205 C 70 120 180 45 340 28 L 340 70 C 220 82 120 150 70 215 Z" fill="#000" />
          <path d="M-20 205 C 70 120 180 45 340 28" fill="none" stroke="#ffffff" strokeOpacity={0.28} strokeWidth={1.4} />
          <path d="M110 215 C 165 128 240 84 340 70" fill="none" stroke="#ffffff" strokeOpacity={0.16} strokeWidth={1.2} />
          <path d="M160 -10 C 210 40 250 120 270 215" fill="none" stroke="#ffffff" strokeOpacity={0.08} strokeWidth={22} />
        </>
      )}
      {bank === "icici" && (
        <>
          <rect width="324" height="200" fill="#2d2d30" />
          {/* Large pale circle on the left */}
          <circle cx="80" cy="78" r="158" fill="#3a3a3d" />
          <circle cx="52" cy="78" r="124" fill="#48484c" />
          <circle cx="30" cy="70" r="80" fill="#525256" />
          {/* Red vertical blocks, bottom right */}
          <rect x="226" y="118" width="22" height="82" fill="#d8513c" />
          <rect x="226" y="92" width="22" height="18" fill="#d8513c" />
        </>
      )}
      {bank === "sbi" && (
        <>
          <defs>
            <linearGradient id="art-sb" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#e2e3e5" />
              <stop offset="0.55" stopColor="#c3c5c8" />
              <stop offset="1" stopColor="#a4a7ab" />
            </linearGradient>
          </defs>
          <rect width="324" height="200" fill="url(#art-sb)" />
          {/* Floral cluster in the top-left corner */}
          {/* Kept to the top-left corner and faint, so the chip and number stay clear. */}
          <g opacity={0.7}>
            <path d="M-5 70 C 25 55 45 40 52 12 M20 -5 C 40 22 80 36 132 30" fill="none" stroke="#5d6065" strokeOpacity={0.45} strokeWidth={1.2} />
            <Flower cx={28} cy={26} r={26} petals={8} />
            <Flower cx={86} cy={16} r={17} petals={6} />
            <Flower cx={8} cy={70} r={16} petals={6} />
            <Flower cx={66} cy={52} r={12} petals={6} />
            <Flower cx={128} cy={30} r={10} petals={5} />
          </g>
        </>
      )}
    </svg>
  );
}

// Generic EMV-style chip (not tied to any brand).
export function Chip() {
  return (
    <svg className="acc-chip" viewBox="0 0 40 30" aria-hidden="true">
      <defs>
        <linearGradient id="chip-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f3d27a" />
          <stop offset="1" stopColor="#c8962c" />
        </linearGradient>
      </defs>
      <rect x="0.5" y="0.5" width="39" height="29" rx="6" fill="url(#chip-g)" stroke="#a87b1e" strokeWidth="0.8" />
      <path d="M0.5 10h11M0.5 20h11M28.5 10h11M28.5 20h11M11.5 0.5v29M28.5 0.5v29M11.5 15h17" fill="none" stroke="#a87b1e" strokeWidth="0.9" />
    </svg>
  );
}

// Contactless symbol (generic waves).
export function Contactless() {
  return (
    <svg className="acc-nfc" viewBox="0 0 20 24" aria-hidden="true">
      <path d="M4 7c2.5 3 2.5 7 0 10M9 4.5c4 4.5 4 10.5 0 15M14 2c5.5 6 5.5 14 0 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
