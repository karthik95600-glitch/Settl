// Money and date formatting for Indian users: ₹1,24,380 grouping, "2 Oct" dates.

const fmt0 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 0 });
const fmt2 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** ₹1,24,380 (or −₹1,24,380). Pass decimals = 2 for table amounts. */
export function inr(n: number, decimals: 0 | 2 = 0): string {
  const s = (decimals === 2 ? fmt2 : fmt0).format(Math.abs(n));
  return n < 0 ? "−" + s : s;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-10-02" -> "2 Oct" */
export function shortDate(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
}

export function addDays(iso: string, n: number): string {
  const d = new Date(Date.parse(iso) + n * 86400000);
  return d.toISOString().slice(0, 10);
}
